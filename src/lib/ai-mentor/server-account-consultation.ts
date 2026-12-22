import 'server-only';
import { prepareConsultation } from './consultation-advice';
import type { ProfileSnapshot } from './consultation-profile';
import { AI_POLICY, contentHash, digest, fail, id, revisionNumber } from './server-input';

// Pure precondition for the isolated account experiment. Callers MUST load and
// verify ownership, the current receipt, consent and copy in the same transaction.
// This function itself neither authorizes access nor saves or dispatches anything.
type CurrentConsultation = {
  ownerUid: string; consultationId: string; manifestId: string; manifestDigest: string;
  receiptId: string; consentRevision: number; policyHash: string;
  request: string; serviceId: string; purpose: string;
};
type TransferChoice = {
  storageAccepted: boolean; includedSequence: number | null; transferAccepted: boolean;
  recipient: string; purpose: string; notice: string;
};

function bindConsultation(current: CurrentConsultation, selected: ProfileSnapshot | undefined,
  choice: TransferChoice, approvedInputs: readonly string[] | null) {
  const { ownerUid, consultationId, manifestId, receiptId, manifestDigest, consentRevision } = current;
  [ownerUid, consultationId, manifestId, receiptId].forEach(id);
  revisionNumber(consentRevision);
  if (!choice || Object.keys(choice).length !== 6 ||
      Object.keys(choice).some(key => !['storageAccepted','includedSequence','transferAccepted','recipient','purpose','notice'].includes(key)) ||
      consentRevision < 1 || current.policyHash !== AI_POLICY.hash ||
      choice.storageAccepted !== true || choice.transferAccepted !== true ||
      choice.includedSequence !== (selected?.sequence ?? null) ||
      choice.recipient !== 'OpenAI' || choice.purpose !== 'consultation' ||
      choice.notice !== 'bd-account-consultation-transfer-v1' ||
      !/^[a-f0-9]{64}$/.test(manifestDigest) ||
      (selected && (!Number.isSafeInteger(selected.sequence) || selected.sequence < 1 || selected.metrics !== undefined)))
    return fail('POLICY_REQUIRED', 403);
  const input = prepareConsultation(current.request, selected, current.serviceId, current.purpose);
  // Never silently narrow or substitute the actual submitted consultation.
  if (!input || input.request !== current.request) return fail('INPUT_NOT_READY', 422);
  const inputHash = contentHash(JSON.stringify(input));
  if (approvedInputs !== null && !approvedInputs.includes(inputHash)) return fail('EXECUTION_DISABLED', 403);
  const copyHash = selected ? digest({ sequence: selected.sequence, facts: selected.facts }) : null;
  const binding = digest(['account-consultation-v1', ownerUid, consultationId, manifestId,
    manifestDigest, receiptId, consentRevision, AI_POLICY.hash, copyHash, inputHash, choice]);
  return { input, inputHash, copyHash, binding } as const;
}

export function accountConsultationBinding(current: CurrentConsultation, selected: ProfileSnapshot | undefined,
  approvedInputs: readonly string[], choice: TransferChoice) {
  return bindConsultation(current, selected, choice, approvedInputs);
}

// This primitive is not authorization or a sender. The caller must verify the
// owner, current input, receipt and consent in the same transaction.
export function productionConsultationBinding(current: CurrentConsultation, selected: ProfileSnapshot | undefined,
  choice: TransferChoice) {
  return bindConsultation(current, selected, choice, null);
}

// Usage is only an estimate; absent or inconsistent provider usage must remain
// unsettled. The reserved maximum is not proof of the final invoice.
export function accountUsageEstimate(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('DATA_UNAVAILABLE', 503);
  const usage = raw as Record<string, unknown>;
  const details = usage.input_tokens_details;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return fail('DATA_UNAVAILABLE', 503);
  const input = usage.input_tokens, output = usage.output_tokens, total = usage.total_tokens;
  const cached = (details as Record<string, unknown>).cached_tokens;
  if (![input, output, total, cached].every(value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0))
    return fail('DATA_UNAVAILABLE', 503);
  const a = input as number, b = output as number, c = cached as number;
  if (a < 1 || b < 1 || a > 32000 || b > 6000 || c > a || total !== a + b) return fail('DATA_UNAVAILABLE', 503);
  const estimateMicroUsd = Math.ceil((a - c) * 2 + c / 10 + b * 10);
  if (estimateMicroUsd > 355000) return fail('DATA_UNAVAILABLE', 503);
  return { inputTokens: a, outputTokens: b, cachedInputTokens: c, estimateMicroUsd, actualChargeConfirmed: false } as const;
}

// Usage does not establish whether uncached input incurred a cache-write fee.
// Reserve/settle conservatively at the published 12-hour write rate as well as
// the standard input rate. This is a budget estimate, not the actual charge.
export function productionUsageEstimate(raw: unknown) {
  const usage = accountUsageEstimate(raw);
  const estimateMicroUsd = Math.ceil((usage.inputTokens - usage.cachedInputTokens) * 7 +
    usage.cachedInputTokens / 10 + usage.outputTokens * 10);
  if (estimateMicroUsd > 355000) return fail('DATA_UNAVAILABLE', 503);
  return { ...usage, estimateMicroUsd } as const;
}
