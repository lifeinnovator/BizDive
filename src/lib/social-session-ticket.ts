import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { SocialProvider } from './social-types';

type Dependencies = {
  db: FirebaseFirestore.Firestore;
  eligible: (uid:string)=>Promise<boolean>;
  mint: (uid:string)=>Promise<string>;
  now?: ()=>number;
};
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const isTicket=(value:string)=>/^[A-Za-z0-9_-]{43}$/.test(value);

// Server-only primitive. HTTP callers must separately verify host, Origin,
// HttpOnly browser-binding cookie and no-store response headers.
export function socialSessionTicket(d:Dependencies) {
  const now=d.now??Date.now;
  const ref=(ticket:string)=>d.db.collection('bd_social_session_tickets').doc(digest(ticket));
  return {
    async issue(uid:string,provider:SocialProvider,binding:string,intent:'login'|'signup'|'reauth-google') {
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!['google','kakao','naver'].includes(provider)||!['login','signup','reauth-google'].includes(intent)||(intent==='reauth-google'&&provider!=='google')||!isTicket(binding)||!await d.eligible(uid))throw Error('DENIED');
      const ticket=randomBytes(32).toString('base64url');
      await d.db.runTransaction(async tx=>{
        const target=ref(ticket),old=await tx.get(target);if(old.exists)throw Error('CONFLICT');
        const expiresAt=now()+60000;
        tx.create(target,{uid,provider,intent,bindingHash:digest(binding),expiresAt,ttlAt:new Date(expiresAt),used:false});
      });
      return ticket;
    },
    async consume(ticket:string,binding:string) {
      if(!isTicket(ticket)||!isTicket(binding))throw Error('DENIED');
      const stamp=now();
      const row=await d.db.runTransaction(async tx=>{
        const target=ref(ticket),snap=await tx.get(target),value=snap.data();
        if(!value||value.used!==false||value.bindingHash!==digest(binding)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=stamp||
          !['google','kakao','naver'].includes(value.provider)||!['login','signup','reauth-google'].includes(value.intent)||(value.intent==='reauth-google'&&value.provider!=='google')||typeof value.uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(value.uid))throw Error('DENIED');
        tx.update(target,{used:true,uid:null,bindingHash:null});return {uid:value.uid,provider:value.provider as SocialProvider,intent:value.intent as 'login'|'signup'|'reauth-google'};
      });
      // A revoked/deleted user or uncertain mint consumes the ticket. The user
      // must explicitly restart provider login; no automatic replay is allowed.
      if(!await d.eligible(row.uid))throw Error('DENIED');
      return {provider:row.provider,intent:row.intent,token:await d.mint(row.uid)};
    },
  };
}
