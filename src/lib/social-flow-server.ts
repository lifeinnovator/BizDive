import 'server-only';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import type { App } from 'firebase-admin/app';
import { exchangeProductionProviderSubject, productionProviderAuthorization } from './social-provider-server';
import { socialTarget } from './social-target';
import { verifySocialMappingKey } from './social-mapping-key';
import type { SocialIntent, SocialProvider } from './social-types';

type Config = { clientId:string; clientSecret:string; redirectUri:string };
type Identity = { uid:string; authTime:number; sessionBinding:string };
type Transport = Parameters<typeof exchangeProductionProviderSubject>[1];
type Dependencies = { db:FirebaseFirestore.Firestore; env:Record<string,string|undefined>; host:string;
  config:Partial<Record<SocialProvider,Config>>; transport:Transport; mint:(uid:string)=>Promise<string>;
  eligible:(uid:string)=>Promise<boolean>; freshUid:()=>Promise<string>; createFreshUser:(uid:string)=>Promise<void>;
  findGoogleUid?:(subject:string)=>Promise<string>; nativeGoogleOwner?:(subject:string)=>Promise<string|null>; now?:()=>number };
const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const recent=(identity:Identity|null,now:number)=>!!identity && /^[A-Za-z0-9_-]{1,128}$/.test(identity.uid) && Number.isSafeInteger(identity.authTime) && identity.authTime<=now && now-identity.authTime<=300000 && /^[a-f0-9]{64}$/.test(identity.sessionBinding);

// The caller must obtain identity from a verified server session, never the browser.
function createFlow(d:Dependencies, runtime:{projectId:string;secret:string;production:boolean}) {
  const now=d.now ?? Date.now;
  const stateRef=(value:string)=>d.db.collection('bd_social_attempts').doc(sha(value));
  const configFor=(provider:SocialProvider)=>{
    const config=d.config[provider];if(!config)throw Error('DISABLED');
    const expected=`${runtime.production?'https':'http'}://${d.host}/api/auth/social/callback/${provider}`;
    if(config.redirectUri!==expected)throw Error('DISABLED');return config;
  };
  const mappingRef=(provider:SocialProvider,clientId:string,subject:string)=>d.db.collection('bd_social_identities').doc(createHmac('sha256',runtime.secret).update(JSON.stringify([runtime.projectId,provider,clientId,subject])).digest('hex'));
  const schema=runtime.production?'bd-social-v1':'bd-social-local-v1';
  const authorize=productionProviderAuthorization;
  const exchange=exchangeProductionProviderSubject;
  return {
    async start(provider:SocialProvider,intent:SocialIntent,identity:Identity|null,agreed:boolean) {
      const config=configFor(provider),stamp=now();
      if(!['login','signup','link'].includes(intent) || (intent==='link' && (!recent(identity,stamp)||!agreed)) || (intent==='signup' && (!!identity||!agreed)) || (intent==='login' && !!identity))throw Error('DENIED');
      if(runtime.production && intent==='link' && !await d.eligible(identity!.uid))throw Error('DENIED');
      const state=token(),binding=token(),verifier=token(),ref=stateRef(state);
      const authorization=authorize(provider,config,state,verifier);
      // Firestore create is conditional on absence, without a preceding round trip.
      await ref.create({provider,intent,clientHash:sha(config.clientId),redirectUri:config.redirectUri,bindingHash:sha(binding),verifier,expiresAt:stamp+300000,ttlAt:new Date(stamp+300000),used:false,agreed,uid:intent==='link'?identity!.uid:null,sessionBinding:intent==='link'?identity!.sessionBinding:null});
      return { state,binding,authorization };
    },
    async startGoogleReauth(continuation:string,binding:string) {
      if(!runtime.production||!d.findGoogleUid||!/^[A-Za-z0-9_-]{43}$/.test(continuation)||!/^[A-Za-z0-9_-]{43}$/.test(binding))throw Error('DENIED');
      const config=configFor('google'),stamp=now(),state=token(),reauthBinding=token(),verifier=token(),attempt=stateRef(state);
      const pending=d.db.collection('bd_social_continuations').doc(sha(continuation));
      const authorization=authorize('google',config,state,verifier);
      await d.db.runTransaction(async tx=>{
        const [original,previous]=await Promise.all([tx.get(pending),tx.get(attempt)]),row=original.data();
        if(previous.exists||!row||row.used!==false||row.bindingHash!==sha(binding)||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<=stamp)throw Error('DENIED');
        const expiresAt=Math.min(stamp+300000,row.expiresAt);
        tx.create(attempt,{provider:'google',intent:'google-reauth',clientHash:sha(config.clientId),redirectUri:config.redirectUri,bindingHash:sha(reauthBinding),continuationHash:sha(continuation),originalBindingHash:sha(binding),verifier,expiresAt,ttlAt:new Date(expiresAt),used:false});
      });
      return {state,binding:reauthBinding,authorization};
    },
    async completeGoogleReauth(state:string,reauthBinding:string,continuation:string,binding:string,code:string) {
      if(!runtime.production||!d.findGoogleUid||![state,reauthBinding,continuation,binding].every(value=>/^[A-Za-z0-9_-]{43}$/.test(value))||!code||code.length>2048)throw Error('DENIED');
      const config=configFor('google'),stamp=now(),attempt=stateRef(state),pending=d.db.collection('bd_social_continuations').doc(sha(continuation));
      const saved=await d.db.runTransaction(async tx=>{
        const [attemptSnap,pendingSnap]=await Promise.all([tx.get(attempt),tx.get(pending)]),value=attemptSnap.data(),original=pendingSnap.data();
        if(!value||value.used!==false||value.intent!=='google-reauth'||value.provider!=='google'||value.clientHash!==sha(config.clientId)||value.redirectUri!==config.redirectUri||value.bindingHash!==sha(reauthBinding)||value.continuationHash!==sha(continuation)||value.originalBindingHash!==sha(binding)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=stamp||!original||original.used!==false||original.bindingHash!==sha(binding)||!Number.isSafeInteger(original.expiresAt)||original.expiresAt<=stamp)throw Error('DENIED');
        tx.update(attempt,{used:true,verifier:null,bindingHash:null,continuationHash:null,originalBindingHash:null});return value;
      });
      const subject=await exchange({provider:'google',config,code,state,verifier:saved.verifier},d.transport);
      const uid=await d.findGoogleUid(subject);
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!await d.eligible(uid))throw Error('DENIED');
      return {kind:'identity' as const,uid,intent:'reauth-google' as const};
    },
    async cancel(provider:SocialProvider,state:string,binding:string,identity:Identity|null) {
      const config=configFor(provider),stamp=now();
      if(!/^[A-Za-z0-9_-]{43}$/.test(state)||!/^[A-Za-z0-9_-]{43}$/.test(binding))throw Error('DENIED');
      await d.db.runTransaction(async tx=>{const ref=stateRef(state),snap=await tx.get(ref),value=snap.data();
        if(!value||value.used!==false||value.provider!==provider||value.clientHash!==sha(config.clientId)||value.redirectUri!==config.redirectUri||value.bindingHash!==sha(binding)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<stamp)throw Error('DENIED');
        if(value.intent==='link'&&(!recent(identity,stamp)||identity!.uid!==value.uid||identity!.sessionBinding!==value.sessionBinding))throw Error('DENIED');
        if(value.intent!=='link'&&identity)throw Error('DENIED');tx.update(ref,{used:true,verifier:null,bindingHash:null,sessionBinding:null,uid:null,continuationHash:null,originalBindingHash:null});});
    },
    async complete(provider:SocialProvider,state:string,binding:string,code:string,identity:Identity|null) {
      const config=configFor(provider),stamp=now();
      if(!/^[A-Za-z0-9_-]{43}$/.test(state)||!/^[A-Za-z0-9_-]{43}$/.test(binding)||!code||code.length>2048)throw Error('DENIED');
      const attempt=await d.db.runTransaction(async tx=>{
        const ref=stateRef(state),snap=await tx.get(ref),value=snap.data();
        if(!snap.exists||!value||value.used!==false||value.provider!==provider||value.clientHash!==sha(config.clientId)||value.redirectUri!==config.redirectUri||value.bindingHash!==sha(binding)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<stamp)throw Error('DENIED');
        if(value.intent==='link' && (!recent(identity,stamp)||identity!.uid!==value.uid||identity!.sessionBinding!==value.sessionBinding))throw Error('DENIED');
        if(value.intent!=='link' && identity)throw Error('DENIED');
        tx.update(ref,{used:true,verifier:null,bindingHash:null,sessionBinding:null,uid:null});return value;
      });
      const subject=await exchange({provider,config,code,state,verifier:attempt.verifier},d.transport);
      const target=mappingRef(provider,config.clientId,subject);
      const nativeOwner=provider==='google' ? await (d.nativeGoogleOwner ?? (()=>{throw Error('DENIED')}))(subject) : null;
      if(attempt.intent==='link'){
        if(nativeOwner && nativeOwner!==identity!.uid)throw Error('CONFLICT');
        if(runtime.production && !await d.eligible(identity!.uid))throw Error('DENIED');
        await d.db.runTransaction(async tx=>{const snap=await tx.get(target),row=snap.data();if(snap.exists && (!row||row.uid!==identity!.uid||row.status!=='active'||(runtime.production&&(row.schema!==schema||row.provider!==provider))))throw Error('CONFLICT');if(!snap.exists)tx.create(target,{schema,uid:identity!.uid,provider,status:'active'})});
        return {kind:'linked' as const};
      }
      if(attempt.intent==='login'){
        const row=(await target.get()).data();
        if(!row && runtime.production){
          const continuation=token(),ref=d.db.collection('bd_social_continuations').doc(sha(continuation));
          await d.db.runTransaction(async tx=>{const [saved,mapping]=await Promise.all([tx.get(ref),tx.get(target)]);if(saved.exists||mapping.exists)throw Error('CONFLICT');const expiresAt=now()+300000;tx.create(ref,{provider,mappingId:target.id,nativeGoogleUid:nativeOwner,clientHash:sha(config.clientId),bindingHash:sha(binding),expiresAt,ttlAt:new Date(expiresAt),used:false})});
          return {kind:'unlinked' as const,continuation};
        }
        if(!row||row.schema!==schema||row.provider!==provider||row.status!=='active'||typeof row.uid!=='string'||(nativeOwner && nativeOwner!==row.uid)||!await d.eligible(row.uid))throw Error('DENIED');
        return runtime.production ? {kind:'identity' as const,uid:row.uid,intent:'login' as const} : {kind:'token' as const,token:await d.mint(row.uid)};
      }
      if(attempt.intent!=='signup'||attempt.agreed!==true)throw Error('DENIED');
      // A native Firebase Google identity must be connected, never duplicated.
      if(nativeOwner)throw Error('DENIED');
      const uid=await d.freshUid();if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error('DENIED');
      await d.db.runTransaction(async tx=>{const [mapping,profile]=await Promise.all([tx.get(target),tx.get(d.db.collection('profiles').doc(uid))]);if(mapping.exists||profile.exists)throw Error('CONFLICT');tx.create(target,{schema,uid,provider,status:'pending'})});
      // A failed or uncertain Auth create leaves the mapping pending and unusable.
      // It is never recreated automatically because an existing/deleted account is ambiguous.
      await d.createFreshUser(uid);
      await d.db.runTransaction(async tx=>{const snap=await tx.get(target),row=snap.data();if(!row||row.uid!==uid||row.provider!==provider||row.status!=='pending')throw Error('CONFLICT');tx.update(target,{status:'active'})});
      return runtime.production ? {kind:'identity' as const,uid,intent:'signup' as const} : {kind:'token' as const,token:await d.mint(uid)};
    },
    async linkContinuation(continuation:string,binding:string,identity:Identity|null,agreed:boolean) {
      const stamp=now();
      if(!runtime.production||!agreed||!recent(identity,stamp)||!/^[A-Za-z0-9_-]{43}$/.test(continuation)||!/^[A-Za-z0-9_-]{43}$/.test(binding)||!await d.eligible(identity!.uid))throw Error('DENIED');
      const ref=d.db.collection('bd_social_continuations').doc(sha(continuation));
      await d.db.runTransaction(async tx=>{
        const snap=await tx.get(ref),row=snap.data();
        if(!row||row.used!==false||!['google','kakao','naver'].includes(row.provider)||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<stamp||row.bindingHash!==sha(binding)||!/^[a-f0-9]{64}$/.test(row.mappingId))throw Error('DENIED');
        if(row.nativeGoogleUid && row.nativeGoogleUid!==identity!.uid)throw Error('CONFLICT');
        const config=configFor(row.provider as SocialProvider);if(row.clientHash!==sha(config.clientId))throw Error('DENIED');
        const target=d.db.collection('bd_social_identities').doc(row.mappingId),mapping=await tx.get(target),existing=mapping.data();
        if(mapping.exists&&(!existing||existing.schema!==schema||existing.provider!==row.provider||existing.status!=='active'||existing.uid!==identity!.uid))throw Error('CONFLICT');
        if(!mapping.exists)tx.create(target,{schema,uid:identity!.uid,provider:row.provider,status:'active'});
        tx.update(ref,{used:true,mappingId:null,nativeGoogleUid:null,bindingHash:null,clientHash:null});
      });
      return {kind:'linked' as const};
    },
  };
}

// The route caller must still enforce the production target and mapping-key guard.
export function productionSocialFlow(d:Dependencies, runtime:{app:App;mappingKey:string}) {
  const target=socialTarget(d.env,d.host);
  if(!target||runtime.app.options.projectId!==target.projectId||getFirestore(runtime.app)!==d.db||
     !/^[A-Za-z0-9_-]{43,128}$/.test(runtime.mappingKey))throw Error('DISABLED');
  const flow=createFlow(d,{projectId:target.projectId,secret:runtime.mappingKey,production:true});
  const guard=()=>verifySocialMappingKey(d.db,target.projectId,runtime.mappingKey);
  return {
    needsReauthentication:(identity:Identity|null)=>!recent(identity,(d.now??Date.now)()),
    start:async(...args:Parameters<typeof flow.start>)=>{await guard();return flow.start(...args)},
    cancel:async(...args:Parameters<typeof flow.cancel>)=>{await guard();return flow.cancel(...args)},
    complete:async(...args:Parameters<typeof flow.complete>)=>{await guard();return flow.complete(...args)},
    startGoogleReauth:async(...args:Parameters<typeof flow.startGoogleReauth>)=>{await guard();return flow.startGoogleReauth(...args)},
    completeGoogleReauth:async(...args:Parameters<typeof flow.completeGoogleReauth>)=>{await guard();return flow.completeGoogleReauth(...args)},
    linkContinuation:async(...args:Parameters<typeof flow.linkContinuation>)=>{await guard();return flow.linkContinuation(...args)},
  };
}
