import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { productionSocialFlow } from './social-flow-server';
import { socialSessionTicket } from './social-session-ticket';
import { existingGoogleUid } from './social-google-existing';
import { socialTarget } from './social-target';
import type { SocialProvider } from './social-types';

// Production routes remain disabled unless the host, project and settings match.
export async function socialProductionRuntime(host:string,session:string|undefined) {
  const target=socialTarget(process.env,host);if(!target)return null;
  const {projectId}=target;
  const {adminAuth}=await import('./firebase-server');
  if(!adminAuth)return null;
  const base=getApp(),credential=base.options.credential;if(!credential)return null;
  if(base.options.projectId && base.options.projectId!==projectId)return null;
  const credentialProject=(credential as {projectId?:unknown}).projectId;
  if(credentialProject && credentialProject!==projectId)return null;
  if(base.options.projectId!==projectId && credentialProject!==projectId)return null;
  const name=`bizdive-social-${target.mode}`,app=getApps().find(value=>value.name===name)??initializeApp({projectId,credential,...(base.options.serviceAccountId?{serviceAccountId:base.options.serviceAccountId}:{})},name);
  if(app.options.projectId!==projectId)return null;
  const auth=getAuth(app),db=getFirestore(app),mappingKey=process.env.BIZDIVE_SOCIAL_MAPPING_KEY??'';
  let identity:null|{uid:string;authTime:number;sessionBinding:string}=null;
  if(session){
    const user=await auth.verifySessionCookie(session,true);
    identity={uid:user.uid,authTime:user.auth_time*1000,sessionBinding:createHash('sha256').update(session).digest('hex')};
  }
  const config:Partial<Record<SocialProvider,{clientId:string;clientSecret:string;redirectUri:string}>>={};
  for(const provider of ['google','kakao','naver'] as const){
    const key=provider.toUpperCase(),clientId=process.env[`BIZDIVE_SOCIAL_${key}_CLIENT_ID`],clientSecret=process.env[`BIZDIVE_SOCIAL_${key}_CLIENT_SECRET`];
    if(clientId&&clientSecret)config[provider]={clientId,clientSecret,redirectUri:`${target.origin}/api/auth/social/callback/${provider}`};
  }
  const eligible=async(uid:string)=>{try{return !(await auth.getUser(uid)).disabled}catch{return false}};
  const tickets=socialSessionTicket({db,eligible,mint:uid=>auth.createCustomToken(uid)});
  const flow=productionSocialFlow({db,env:process.env,host,config,eligible,
    transport:(url,init)=>fetch(url,init),mint:async()=>{throw Error('DISABLED')},
    findGoogleUid:subject=>existingGoogleUid(subject,(provider,uid)=>auth.getUserByProviderUid(provider,uid)),
    nativeGoogleOwner:async subject=>{try{const user=await auth.getUserByProviderUid('google.com',subject);if(user.disabled)throw Error('DENIED');return user.uid}catch(error){
      if(error && typeof error==='object' && 'code' in error && error.code==='auth/user-not-found')return null;throw Error('DENIED');
    }},
    freshUid:async()=>'social_'+randomBytes(24).toString('base64url'),
    createFreshUser:async uid=>{await auth.createUser({uid})}}, {app,mappingKey});
  return {flow,tickets,identity};
}
