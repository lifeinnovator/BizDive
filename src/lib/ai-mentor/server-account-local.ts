import 'server-only';
import { createHash } from 'node:crypto';
import { accountConsultationBinding } from './server-account-consultation';
import { accountProviderReview } from './server-account-provider';
import { prepareConsultation } from './consultation-advice';
import { localAccountExperiment21 } from './server-account-v21-local';

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const cases = [
  { hash:'46879dcd995a7e043ccabfdce11de8f11c922def28592cf5aba66f77bf5453d0', consent:'2c59894112b4d3a5430f911a9c5002ad0d1fae954b2a84fab89bb6b77d7f1a27' },
  { hash:'8e18e5e99f913ce55751a34c29b9f8bbfe396ac71e86608c5a775f6c8aa4530f', consent:'a96d7ef72ebfb51333f5e02bff2387c195ff33af6a442a61c3b31e2973c49396' },
];

// Called only after developmentConfig has verified both demo emulators. The
// separate loopback broker owns the one-shot approval, key and real cost cap.
export function localAccountExperiment(env: NodeJS.ProcessEnv) {
  if (env.BIZDIVE_ACCOUNT_EXPERIMENT==='21') return localAccountExperiment21(env);
  const mode=env.BIZDIVE_ACCOUNT_MODE, token=env.BIZDIVE_ACCOUNT_TOKEN, port=env.BIZDIVE_ACCOUNT_PORT;
  if (env.NODE_ENV!=='development' || env.BIZDIVE_ACCOUNT_EXPERIMENT!=='1' ||
      env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL || env.OPENAI_API_KEY ||
      (mode!=='simulation' && mode!=='provider') || !token || !/^[a-f0-9]{64}$/.test(token) ||
      !port || !/^\d{4,5}$/.test(port) || Number(port)>65535) return null;
  return {
    mode: mode as 'simulation' | 'provider', approvedInputs: cases.map(item=>item.hash), bind: accountConsultationBinding, prepare: prepareConsultation,
    ack: async (inputHash: string) => {
      if (!cases.some(item=>item.hash===inputHash)) throw Error('Unapproved input');
      const response=await fetch('http://127.0.0.1:'+port+'/ack',{
        method:'POST',headers:{'content-type':'application/json','x-trial-token':token,'x-trial-mode':mode},
        body:JSON.stringify({inputHash}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000),
      });
      if (!response.ok) throw Error('Broker state unavailable');
    },
    execute: (request: string, snapshot: import('./consultation-profile').ProfileSnapshot | undefined, serviceId: string) =>
      accountProviderReview(request,snapshot,serviceId,async outbound=>{
        const body=await outbound.text(), payload=JSON.parse(body);
        const match=cases.find(item=>item.hash===sha(payload.input));
        if (!match) throw Error('Unapproved input');
        return fetch('http://127.0.0.1:'+port+'/consult',{
          method:'POST',headers:{'content-type':'application/json','x-trial-token':token,
            'x-consent-hash':match.consent,'x-trial-mode':mode},
          body,cache:'no-store',redirect:'error',signal:outbound.signal,
        });
      }),
  };
}
