import 'server-only';
import { prepareConsultation } from './consultation-advice';
import { accountConsultationBinding, productionConsultationBinding } from './server-account-consultation';
import { productionAccountProviderReview } from './server-account-provider';
import { productionAccountTransport } from './server-production-transport';
import type { ProfileSnapshot } from './consultation-profile';

// The server must enable this independently of storage, and the workflow must
// verify consent and commit its reservation before calling execute. The sender
// is injected so the complete path can be tested without contacting a provider.
export function productionAccountReader() {
  return {
    mode:'provider' as const,
    generalInput:true,
    approvedInputs:[] as readonly string[],
    prepare:prepareConsultation,
    bind:(current: Parameters<typeof productionConsultationBinding>[0], selected:ProfileSnapshot | undefined,
      _approved:readonly string[], choice:Parameters<typeof productionConsultationBinding>[2]) =>
      productionConsultationBinding(current, selected, choice),
  };
}

export function productionAccountExperiment(apiKey: string, send: typeof fetch, approvedInputs?:readonly string[]) {
  const transport = productionAccountTransport(apiKey, send);
  return {
    ...productionAccountReader(),
    ...(approvedInputs ? {generalInput:false,approvedInputs,bind:(current:Parameters<typeof productionConsultationBinding>[0],
      selected:ProfileSnapshot|undefined, allowed:readonly string[], choice:Parameters<typeof productionConsultationBinding>[2]) =>
      accountConsultationBinding(current,selected,allowed,choice)} : {}),
    execute:async (request:string, selected:ProfileSnapshot | undefined, serviceId:string, boundInput?:unknown) => {
      const prepared = prepareConsultation(request, selected, serviceId, 'consult');
      if (!prepared || JSON.stringify(prepared) !== JSON.stringify(boundInput)) throw Error('INPUT_CHANGED');
      return productionAccountProviderReview(request, selected, serviceId, transport);
    },
  };
}
