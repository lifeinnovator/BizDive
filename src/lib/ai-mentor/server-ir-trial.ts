import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { AI_POLICY, digest, fail, object, type parseInput } from './server-input';
import { examples, trialTerms, type ExampleId, type SentenceReview } from './ir-examples';

export type Trial = {
  invited: (uid: string) => boolean;
  simulate: (example: ExampleId) => Promise<SentenceReview | null>;
};

export function transferProof(raw: unknown, trial: Trial | undefined, uid: string, cid: string,
  receiptId: string, manifestId: string, manifestDigest: string, consentRevision: number,
  input: ReturnType<typeof parseInput>) {
  if (!trial?.invited(uid)) return fail('EXECUTION_DISABLED', 403);
  const value = object(raw, ['accepted', 'example', 'terms', 'consentRevision', 'policyVersion']);
  const example = value.example;
  if (value.accepted !== true || value.policyVersion !== AI_POLICY.version ||
      value.consentRevision !== consentRevision || digest(value.terms ?? null) !== digest(trialTerms))
    return fail('POLICY_REQUIRED', 403);
  if ((example !== 'discussion' && example !== 'signed') || input.request !== examples[example] ||
      input.documents.length || input.criteria.length || input.discoveryContext.serviceId !== 'ir' ||
      input.discoveryContext.purpose !== 'plan' || input.discoveryContext.field !== 'mentoring')
    return fail('SCOPE_NOT_CONFIRMED', 422);
  return { example, binding: digest([uid, cid, receiptId, manifestId, manifestDigest, input,
    AI_POLICY.hash, value]) } as const;
}

// OI-03/04. Integer micro-USD. Reserve the maximum, including cache writes,
// and round up. No actual price lookup, provider usage or spend authorization.
export const reserveMicros = Math.ceil((32000 * (2 + 5) + 6000 * 10) * 125 / 100);
const monthlyLimit = 20_000_000;
export type TrialHold = { binding: string; month: string; micros: number; example: ExampleId };

export async function virtualBudget(db: Firestore, tx: Transaction, hold: TrialHold, action: 'reserve' | 'release' | 'settle') {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(hold.month) || hold.micros !== reserveMicros || reserveMicros > 500_000)
    return fail('DATA_UNAVAILABLE', 503);
  const ref = db.collection('ai_usage_buckets').doc(digest(['ir-mock-usd-v1', hold.month]));
  const snap = await tx.get(ref);
  const value = snap.exists ? snap.data() : { held: 0, settled: 0 };
  if (!value || !Number.isSafeInteger(value.held) || !Number.isSafeInteger(value.settled) ||
      value.held < 0 || value.settled < 0 || value.held + value.settled > monthlyLimit ||
      (action !== 'reserve' && value.held < reserveMicros)) return fail('DATA_UNAVAILABLE', 503);
  if (action === 'reserve' && value.held + value.settled + reserveMicros > monthlyLimit)
    return fail('LIMIT_REACHED', 429);
  tx.set(ref, {
    held: value.held + (action === 'reserve' ? reserveMicros : -reserveMicros),
    settled: value.settled + (action === 'settle' ? reserveMicros : 0),
  });
}
