import 'server-only';
import type { SocialIntent, SocialProvider } from './social-types';
import type { socialProductionRuntime } from './social-production-runtime';

type Runtime = NonNullable<Awaited<ReturnType<typeof socialProductionRuntime>>>;
type Dependencies = { runtime:(host:string,session:string|undefined)=>Promise<Runtime|null> };
function allowedOrigin(request:Request) {
  const host=request.headers.get('host');
  return host==='www.bizdive.kr'?`https://${host}`:null;
}
const bindingName='__Host-bd-social-binding', ticketName='__Host-bd-social-ticket', continuationName='__Host-bd-social-continuation';
const googleBindingName='__Host-bd-social-google-binding', googleTicketName='__Host-bd-social-google-ticket';
const headers=()=>new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
const cookie=(name:string,value:string,age:number)=>`${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
function getCookie(request:Request,name:string) {
  const entries=(request.headers.get('cookie')??'').split(';').map(value=>value.trim()).filter(value=>value.startsWith(name+'='));
  return entries.length===1?entries[0].slice(name.length+1):undefined;
}
function sameOrigin(request:Request) {const origin=allowedOrigin(request);return !!origin&&request.headers.get('origin')===origin;}
function result(body:object,status=200) {const h=headers();h.set('Content-Type','application/json');return new Response(JSON.stringify(body),{status,headers:h});}
function redirect(request:Request,query:string,cookies:string[]=[]) {const h=headers();h.set('Location',`${allowedOrigin(request)}/login?social=${query}`);for(const value of cookies)h.append('Set-Cookie',value);return new Response(null,{status:303,headers:h});}
async function body(request:Request) {
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||!request.body)throw Error('DENIED');
  const reader=request.body.getReader();let size=0;const chunks:Uint8Array[]=[];
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>4096){await reader.cancel();throw Error('DENIED')}chunks.push(part.value)}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) as unknown;}
  finally{reader.releaseLock()}
}
async function runtime(request:Request,deps:Dependencies) {
  const host=request.headers.get('host');if(!host||!allowedOrigin(request))return null;
  return deps.runtime(host,getCookie(request,'bizdive-session'));
}
export function socialProductionHttp(deps:Dependencies) {
  return {
    async start(request:Request) {
      if(!sameOrigin(request))return result({error:'unavailable'},403);
      try{
        const raw=await body(request);
        if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='intent,linkAccepted,privacyAccepted,provider,termsAccepted')throw Error('DENIED');
        const {provider,intent,termsAccepted,privacyAccepted,linkAccepted}=raw as {provider:SocialProvider;intent:SocialIntent;termsAccepted:boolean;privacyAccepted:boolean;linkAccepted:boolean};
        if(!['google','kakao','naver'].includes(provider)||!['login','signup','link'].includes(intent)||![termsAccepted,privacyAccepted,linkAccepted].every(value=>typeof value==='boolean'))throw Error('DENIED');
        if((intent==='signup'&&(!termsAccepted||!privacyAccepted||linkAccepted))||(intent==='link'&&(!linkAccepted||termsAccepted||privacyAccepted))||(intent==='login'&&(termsAccepted||privacyAccepted||linkAccepted)))throw Error('DENIED');
        const current=await runtime(request,deps);if(!current)return result({error:'unavailable'},404);
        // Distinguish the caller's own verified session from an OAuth failure.
        const needsLogin=current.flow.needsReauthentication(current.identity);
        if(current.identity && (intent==='login'||intent==='signup')){
          return result({error:'already_signed_in',...(needsLogin?{reauthRequired:true}:{})},409);
        }
        if(intent==='link'&&needsLogin)return result({error:'reauth_required'},401);
        const started=await current.flow.start(provider,intent,current.identity,intent==='signup'?termsAccepted&&privacyAccepted:intent==='link'?linkAccepted:false);
        const response=result({authorization:started.authorization});
        response.headers.append('Set-Cookie',cookie(bindingName,started.binding,300));
        for(const name of [ticketName,continuationName,googleBindingName,googleTicketName])response.headers.append('Set-Cookie',cookie(name,'',0));
        return response;
      }catch{return result({error:'unavailable'},400)}
    },
    async callback(request:Request,provider:SocialProvider) {
      if(!allowedOrigin(request)||!['google','kakao','naver'].includes(provider))return result({error:'unavailable'},404);
      const googleBinding=provider==='google'?getCookie(request,googleBindingName):undefined;
      try{
        const url=new URL(request.url),binding=getCookie(request,bindingName)??'',session=getCookie(request,'bizdive-session');
        if(url.searchParams.getAll('state').length!==1)throw Error('DENIED');
        const state=url.searchParams.get('state')??'',current=await deps.runtime(request.headers.get('host')!,session);if(!current)throw Error('DENIED');
        if(googleBinding){
          if(current.identity)throw Error('DENIED');
          if(url.searchParams.getAll('error').length===1&&url.searchParams.getAll('code').length===0){await current.flow.cancel('google',state,googleBinding,null);return redirect(request,'connect-needed',[cookie(googleBindingName,'',0)])}
          if(url.searchParams.has('error')||url.searchParams.getAll('code').length!==1)throw Error('DENIED');
          const value=await current.flow.completeGoogleReauth(state,googleBinding,getCookie(request,continuationName)??'',binding,url.searchParams.get('code')??'');
          const ticket=await current.tickets.issue(value.uid,'google',googleBinding,'reauth-google');
          return redirect(request,'finish',[cookie(googleTicketName,ticket,60)]);
        }
        if(url.searchParams.getAll('error').length===1&&url.searchParams.getAll('code').length===0){await current.flow.cancel(provider,state,binding,current.identity);return redirect(request,'cancelled',[cookie(bindingName,'',0)])}
        if(url.searchParams.has('error')||url.searchParams.getAll('code').length!==1)throw Error('DENIED');
        const outcome=await current.flow.complete(provider,state,binding,url.searchParams.get('code')??'',current.identity);
        if(outcome.kind==='unlinked')return redirect(request,'connect-needed',[cookie(continuationName,outcome.continuation,300)]);
        if(outcome.kind==='identity'){
          const ticket=await current.tickets.issue(outcome.uid,provider,binding,outcome.intent);
          return redirect(request,'finish',[cookie(ticketName,ticket,60)]);
        }
        if(outcome.kind==='linked'){
          const h=headers();
          h.set('Location',allowedOrigin(request)+'/dashboard');
          h.append('Set-Cookie',cookie(bindingName,'',0));
          return new Response(null,{status:303,headers:h});
        }
        throw Error('DENIED');
      }catch{return googleBinding?redirect(request,'connect-needed',[cookie(googleBindingName,'',0),cookie(googleTicketName,'',0)]):redirect(request,'failed',[cookie(bindingName,'',0),cookie(ticketName,'',0),cookie(continuationName,'',0)])}
    },
    async googleReauth(request:Request) {
      if(!sameOrigin(request))return result({error:'unavailable'},403);
      try{
        const raw=await body(request);if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==0)throw Error('DENIED');
        const current=await runtime(request,deps);if(!current||current.identity)throw Error('DENIED');
        const started=await current.flow.startGoogleReauth(getCookie(request,continuationName)??'',getCookie(request,bindingName)??'');
        const response=result({authorization:started.authorization});response.headers.append('Set-Cookie',cookie(googleBindingName,started.binding,300));return response;
      }catch{return result({error:'unavailable'},400)}
    },
    async finish(request:Request) {
      if(!sameOrigin(request))return result({error:'unavailable'},403);
      try{
        const current=await runtime(request,deps);if(!current||current.identity)throw Error('DENIED');
        const googleTicket=getCookie(request,googleTicketName),ordinaryTicket=getCookie(request,ticketName);
        if(googleTicket&&ordinaryTicket)throw Error('DENIED');
        const value=await current.tickets.consume(googleTicket??ordinaryTicket??'',getCookie(request,googleTicket?googleBindingName:bindingName)??'');
        if(googleTicket&&value.intent!=='reauth-google'||!googleTicket&&value.intent==='reauth-google')throw Error('DENIED');
        const response=result(value);response.headers.append('Set-Cookie',cookie(googleTicket?googleTicketName:ticketName,'',0));response.headers.append('Set-Cookie',cookie(googleTicket?googleBindingName:bindingName,'',0));return response;
      }catch{return result({error:'unavailable'},400)}
    },
    async link(request:Request) {
      if(!sameOrigin(request))return result({error:'unavailable'},403);
      try{
        const raw=await body(request);if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).join(',')!=='agreed'||(raw as {agreed:unknown}).agreed!==true)throw Error('DENIED');
        const current=await runtime(request,deps);if(!current||!current.identity)throw Error('DENIED');
        await current.flow.linkContinuation(getCookie(request,continuationName)??'',getCookie(request,bindingName)??'',current.identity,true);
        const response=result({linked:true});response.headers.append('Set-Cookie',cookie(continuationName,'',0));response.headers.append('Set-Cookie',cookie(bindingName,'',0));return response;
      }catch{return result({error:'unavailable'},400)}
    },
  };
}
