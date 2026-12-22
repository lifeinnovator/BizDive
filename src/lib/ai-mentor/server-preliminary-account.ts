import 'server-only';
import { preparePreliminaryConsultation } from './consultation-preliminary';
import type { ProfileSnapshot } from './consultation-profile';
import { AI_POLICY, contentHash, digest, fail, id, revisionNumber } from './server-input';
import { preparePreliminaryFollowup } from './server-preliminary-advice';

// This is a binding primitive only: it neither authorizes a caller nor persists
// a copy. Ownership, current receipt, consent and the immutable selected copy
// must all be checked within the caller's transaction before using it.
export function preliminaryAccountBinding(current: {
  ownerUid: string; consultationId: string; manifestId: string; manifestDigest: string;
  receiptId: string; consentRevision: number; policyHash: string;
  request: string; serviceId: string; purpose: string;
}, profile: ProfileSnapshot | undefined, selected: unknown, approvedInputs: readonly string[], choice: {
  storageAccepted: boolean; transferAccepted: boolean; recipient: string; purpose: string;
  notice: string; includedSequence: number | null;
}) {
  [current.ownerUid,current.consultationId,current.manifestId,current.receiptId].forEach(id);
  revisionNumber(current.consentRevision);
  if (!choice || Object.keys(choice).length !== 6 ||
      Object.keys(choice).some(key => !['storageAccepted','transferAccepted','recipient','purpose','notice','includedSequence'].includes(key)) ||
      current.consentRevision < 1 || current.policyHash !== AI_POLICY.hash || !/^[a-f0-9]{64}$/.test(current.manifestDigest) ||
      choice.storageAccepted !== true || choice.transferAccepted !== true || choice.recipient !== 'OpenAI' ||
      choice.purpose !== 'consultation' || choice.notice !== 'bd-account-preliminary-v1' ||
      choice.includedSequence !== (profile?.sequence ?? null) ||
      (profile && (!Number.isSafeInteger(profile.sequence) || profile.sequence < 1 || profile.metrics !== undefined)))
    return fail('POLICY_REQUIRED',403);
  let input: ReturnType<typeof preparePreliminaryConsultation>;
  try { input=preparePreliminaryConsultation(current.request,profile,current.serviceId,current.purpose,selected); }
  catch { return fail('INPUT_NOT_READY',422); }
  const inputHash=contentHash(JSON.stringify(input));
  if (!approvedInputs.includes(inputHash)) return fail('EXECUTION_DISABLED',403);
  const copyHash=digest({ profile:profile ? { sequence:profile.sequence, facts:profile.facts } : null, preliminary:input.preliminary });
  const binding=digest(['account-preliminary-v1',current.ownerUid,current.consultationId,current.manifestId,
    current.manifestDigest,current.receiptId,current.consentRevision,AI_POLICY.hash,copyHash,inputHash,choice]);
  return {input,inputHash,copyHash,binding} as const;
}

// The workflow must authenticate the previous run, immutable result and
// original input inside its transaction before passing them here.
export function preliminaryFollowupBinding(base: {input:import('./consultation-advice').Input;inputHash:string;copyHash:string|null;binding:string},
  previous: { runId:string; resultDigest:string; proposal:unknown }, answer:string, approvedInputs:readonly string[]) {
  id(previous.runId);
  if (!/^[a-f0-9]{64}$/.test(previous.resultDigest)) return fail('RESOURCE_UNAVAILABLE',404);
  const original=base.input as ReturnType<typeof preparePreliminaryConsultation>;
  if(!Array.isArray(original.preliminary))return fail('RESOURCE_UNAVAILABLE',404);
  const input=preparePreliminaryFollowup(original,previous.proposal,answer);
  if (!input) return fail('INPUT_NOT_READY',422);
  const inputHash=contentHash(JSON.stringify(input));
  if (!approvedInputs.includes(inputHash)) return fail('EXECUTION_DISABLED',403);
  return {input,inputHash,copyHash:base.copyHash,
    binding:digest(['account-preliminary-followup-v1',base.binding,previous.runId,previous.resultDigest,inputHash])};
}
