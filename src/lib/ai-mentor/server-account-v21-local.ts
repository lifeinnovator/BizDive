import 'server-only';
import { createHash } from 'node:crypto';
import { accountUsageEstimate } from './server-account-consultation';
import { preliminaryAccountBinding, preliminaryFollowupBinding } from './server-preliminary-account';
import { preparePreliminaryConsultation } from './consultation-preliminary';
import { reviewPreliminary } from './server-preliminary-advice';
import type { ProfileSnapshot } from './consultation-profile';

// A loopback broker holds the one-shot approval and credentials; the app never does.
export function localAccountExperiment21(env: NodeJS.ProcessEnv) {
  const mode=env.BIZDIVE_ACCOUNT_MODE, token=env.BIZDIVE_ACCOUNT_TOKEN, port=env.BIZDIVE_ACCOUNT_PORT;
  if(env.NODE_ENV!=='development'||env.BIZDIVE_ACCOUNT_EXPERIMENT!=='21'||env.VERCEL||env.VERCEL_ENV||env.VERCEL_URL||env.OPENAI_API_KEY||
    (mode!=='simulation'&&!(mode==='provider'&&env.BIZDIVE_ACCOUNT_ALLOW_PROVIDER_21==='1'))||!token||!/^[a-f0-9]{64}$/.test(token)||!port||!/^[0-9]{4,5}$/.test(port)||Number(port)>65535)return null;
  let cases: {hash:string;consent:string}[];
  try {
    const parsed:unknown=JSON.parse(env.BIZDIVE_ACCOUNT_PLAN21 ?? '');
    if(!Array.isArray(parsed)||parsed.length<2||parsed.length>3) return null;
    cases=parsed.map(item=>{
      if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).sort().join(',')!=='consent,hash'||
        !/^[a-f0-9]{64}$/.test(item.hash)||!/^[a-f0-9]{64}$/.test(item.consent))throw Error();
      return {hash:item.hash as string,consent:item.consent as string};
    });
    if(new Set(cases.map(item=>item.hash)).size!==cases.length)return null;
  } catch { return null; }
  const empty={version:'bd-preliminary-v1',items:[]};
  const prepare=(request:string, snapshot?:ProfileSnapshot, serviceId:string|null=null, purpose='consult') =>
    preparePreliminaryConsultation(request,snapshot,serviceId,purpose,snapshot?.preliminary ?? empty);
  return {
    version:'21' as const,mode:mode as 'simulation'|'provider',approvedInputs:cases.map(item=>item.hash),prepare,followupBind:preliminaryFollowupBinding,
    bind: (current:Parameters<typeof preliminaryAccountBinding>[0], snapshot:ProfileSnapshot|undefined,
      allowed:readonly string[], choice:Parameters<typeof preliminaryAccountBinding>[4]) =>
      preliminaryAccountBinding(current,snapshot,snapshot?.preliminary ?? empty,allowed,choice),
    ack:async (inputHash:string)=>{
      if(!cases.some(item=>item.hash===inputHash))throw Error('Unapproved input');
      const response=await fetch('http://127.0.0.1:'+port+'/ack',{method:'POST',headers:{'content-type':'application/json',
        'x-trial-token':token,'x-trial-mode':mode},body:JSON.stringify({inputHash}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw Error('Broker state unavailable');
    },
    execute:async (request:string,snapshot:ProfileSnapshot|undefined,serviceId:string,boundInput?:unknown)=>{
      const initial=prepare(request,snapshot,serviceId,'consult');
      const input=(boundInput ?? initial) as Parameters<typeof reviewPreliminary>[0];
      const {followup:ignored,...base}=input; void ignored;
      if(JSON.stringify(base)!==JSON.stringify(initial))throw Error('Input mismatch');
      let provider:Record<string,unknown>|null=null;
      const reviewed=await reviewPreliminary(input,async outbound=>{
        const body=await outbound.text(), payload=JSON.parse(body);
        const hash=createHash('sha256').update(payload.input).digest('hex'), match=cases.find(item=>item.hash===hash);
        if(!match)throw Error('Unapproved input');
        const response=await fetch('http://127.0.0.1:'+port+'/consult',{method:'POST',headers:{'content-type':'application/json',
          'x-trial-token':token,'x-consent-hash':match.consent,'x-trial-mode':mode},body,cache:'no-store',redirect:'error',signal:outbound.signal});
        if(response.status===200&&!response.redirected){const raw=await response.clone().text();if(Buffer.byteLength(raw)<=65536)provider=JSON.parse(raw);}
        return response;
      });
      if(!reviewed||!provider)return null;
      const received=provider as Record<string,unknown>;
      if(received.model!=='gpt-6.2-sol'||received.service_tier!=='default')return null;
      try{return {...reviewed,usage:accountUsageEstimate(received.usage)}}catch{return null}
    },
  };
}
