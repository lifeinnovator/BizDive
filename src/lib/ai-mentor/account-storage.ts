import { SERVICES, type Draft } from './draft';
import type { mentorWorkflow } from './server-workflow';
import type { ProfileSnapshot } from './consultation-profile';

export type SavedReview = Extract<Awaited<ReturnType<ReturnType<typeof mentorWorkflow>['readInput']>>, { manifestId: string }>;

export function matchingDraft(saved: SavedReview, draft: Draft): Draft | null {
  const { input, sourceVersionIds } = saved;
  const same = (a: string, b: string) => a.replace(/\r\n?/g, '\n').normalize('NFC') === b;
  const criteria = input.criteria[0] ?? null;
  if (saved.normalization !== 'nfc-lf-v1' || draft.serviceId !== input.discoveryContext.serviceId ||
      draft.purpose !== input.discoveryContext.purpose || !same(draft.request, input.request) ||
      sourceVersionIds.length !== input.documents.length + input.criteria.length ||
      draft.materials.length !== input.documents.length || draft.materials.some((doc, i) =>
        !same(doc.title, input.documents[i].title) || !same(doc.text, input.documents[i].text)) ||
      Boolean(draft.criteria) !== Boolean(criteria) || (draft.criteria && criteria &&
        (!same(draft.criteria.title, criteria.title) || !same(draft.criteria.text, criteria.text) || !same(draft.criteria.source, criteria.source)))) return null;
  // Stable tab IDs track edits. Immutable source IDs are recorded separately for each version.
  return { request: input.request, purpose: draft.purpose, serviceId: draft.serviceId, criteria,
    materials: input.documents.map((doc, i) => ({ ...doc, id: draft.materials[i].id })) };
}

export function reviewAttempt(saved: SavedReview, action: 'receipt' | 'run' | 'cancel' | 'check', acknowledged: boolean, knowledgeVersionId?: string) {
  const { consultationId, revision: expectedRevision, manifestDigest, manifestId, requestedScope, receiptId, run } = saved;
  const body = action === 'receipt' ? { expectedRevision, manifestId, manifestDigest, requestedScope, acknowledgedMissingEvidence: acknowledged }
    : { expectedRevision, manifestDigest, receiptId, ...(action === 'check' ? { check: 'source-check-v1', ...(knowledgeVersionId ? { knowledgeVersionId } : {}) } : {}) };
  let key: string | undefined;
  return async (post: Post) => {
    if (action === 'cancel' && run) return post(`/api/ai/runs/${run.runId}/cancel`, { expectedRevision: run.revision });
    const operation = action === 'check' ? 'run' : action;
    if (action === 'cancel' || (operation === 'run' && (!receiptId || !saved.mockAvailable))) throw Error('검토 범위를 먼저 확인해 주세요.');
    key ??= String((await post('/api/ai/request-keys', { operation, consultationId })).key);
    return post(`/api/ai/consultations/${consultationId}/${operation}s`, body, key);
  };
}

export type StorageSession = {
  environment?: 'beta'|'production';
  mockAvailable: boolean;
  accountAvailable?: boolean;
  accountReadAvailable?: boolean;
  deletionAvailable?: boolean;
  accountMode?: 'simulation' | 'provider';
  accountVersion?: '21';
  csrfToken: string; policyVersion: string; notice: { version: string; text: string };
  consent: { revision: number; active: boolean };
  consultationId: string | null; revision: number;
};
export type Post = (path: string, body: unknown, key?: string) => Promise<Record<string, unknown>>;
export function inputBody(draft: Draft, revision: number) {
  const service = SERVICES.find(value => value.id === draft.serviceId);
  return { expectedRevision: revision, discoveryContext: { field: service?.field ?? null, serviceId: draft.serviceId, purpose: draft.purpose },
    request: draft.request, documents: draft.materials.map(({ title, text }) => ({ title, text })), criteria: draft.criteria ? [{ ...draft.criteria }] : [] };
}
// Keep the exact body and issued key until an uncertain response is resolved.
// Changes in the editor are never substituted into an earlier attempt.
export function accountProfileSelection(linked?: ProfileSnapshot, preliminary?: import('./preliminary-selection').PreliminaryContext) {
  const facts=linked?.facts;
  if (!linked || linked.metrics || facts?.scope !== '주력사업') return undefined;
  return { sequence:linked.sequence, facts:Object.fromEntries(['scope','topic','phase','buyer','revenue','sector']
    .filter(key=>facts[key as keyof typeof facts]).map(key=>[key,facts[key as keyof typeof facts]])), ...(preliminary ? {preliminary} : {}) };
}
export function saveAttempt(draft: Draft, session: Pick<StorageSession, 'consultationId' | 'revision'>,
  profile?: ReturnType<typeof accountProfileSelection>) {
  const body = { ...inputBody(draft, session.revision), ...(profile ? {
    accountSelection: { snapshot:profile, storageAccepted:true, notice:profile.preliminary ? 'bd-account-preliminary-storage-v1' : 'bd-account-profile-storage-v1' },
  } : {}) };
  let cid = session.consultationId, createKey: string | undefined, inputKey: string | undefined;
  return async (post: Post) => {
    if (!cid) {
      createKey ??= String((await post('/api/ai/request-keys', { operation: 'create' })).key);
      const created = await post('/api/ai/consultations', { discoveryContext: body.discoveryContext }, createKey);
      cid = String(created.consultationId);
    }
    inputKey ??= String((await post('/api/ai/request-keys', { operation: 'input', consultationId: cid })).key);
    const saved = await post(`/api/ai/consultations/${cid}/inputs`, body, inputKey);
    // Never advance the editor to an unseen newer revision after an old replay.
    return { consultationId: cid, revision: Number(saved.revision), isCurrent: saved.isCurrent !== false };
  };
}
