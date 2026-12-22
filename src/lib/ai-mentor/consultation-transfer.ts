import type { Input } from './consultation-advice';

export type TrialMode = 'simulation' | 'provider'|'recovery';
export const notice = 'bd-consult-18-v1';
export const reserveMicroUsd = 355_000;

// Pinned synthetic inputs only. Approval is separate and never inferred from a match.
export const allowedInputs = [
  "58504a153adc85c6d4bf44d55bbc74721d5e1f8b811ec30f259cc81dfc279053",
  "0524fdfc17bdfe4262d45ce8d078519f312e2736b989684d9eb82d150b6a3e5f",
  "610beac64dbf350c436c41cb953aecc9d5296662086b00f306db946250415df1",
  "7146ac8249f3b9e0f1071975aa96025f41f2cd390c70517619d8471772cbb189"
] as const;
export function consentBody(input:Input, mode:TrialMode) {
  return {notice,mode,recipient:mode==='provider'?'OpenAI':'local',model:'gpt-6.2-sol',
    purpose:'consultation',reserve:mode==='provider'?reserveMicroUsd:0,input,accepted:true};
}
