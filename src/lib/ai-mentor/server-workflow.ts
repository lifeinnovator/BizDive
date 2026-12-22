import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { transferProof, reserveMicros, virtualBudget, type Trial, type TrialHold } from './server-ir-trial';
import type { SentenceReview } from './ir-examples';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { knowledgeDesk, KnowledgeUnavailable } from './knowledge';
import { checkDifferences, checkSources, irDisclosure, measureSources, methodVersion } from './source-check';
import type { CheckedReport, ReviewPair, ReviewVersion } from './review-format';
import { AI_POLICY, MentorError, contentHash, digest, fail, id, object, operationKeys, ownerQuotaPeriods, parseCreate, parseInput, revisionNumber, scopeFor } from './server-input';

type Context = { field: 'consulting' | 'mentoring' | null; serviceId: string | null; purpose: 'consult' | 'plan' | 'viability' };
type Base = { schemaVersion: 'bd-ai-record-v1'; ownerUid: string };
type Consultation = Base & { revision: number; lifecycle: string; deletionGeneration?: number; deletionRequestId?: string; currentManifestId: string | null; currentReceiptId?: string | null; lastMockRunId?: string; lastAccountRunId?: string; discoveryContext: Context; lastOwnerActionAt: number; policyHash: string; lastCheck?: { resultId: string; manifestId: string; receiptId: string; consentRevision: number } };
type Manifest = Base & { consultationId: string; input: ReturnType<typeof parseInput>; sourceVersionIds: string[]; inputDigest: string; policyHash: string };
type Source = Base & { consultationId: string; manifestId: string; text: string; contentHash: string };
type Consent = Base & { revision: number; policyHash: string; noticeVersion: string; noticeHash: string; history: boolean; processing: boolean; ownOrPermissionedInputs: boolean; revoked: boolean };
type Receipt = Base & { transferHash?: string; transfer?: unknown; consultationId: string; manifestId: string; manifestDigest: string; consentRevision: number; policyHash: string; requestedScope: string; acknowledgedMissingEvidence: boolean };
type Run = Base & { trial?: TrialHold; review?: SentenceReview; policyHash?: string; consultationId: string; receiptId: string; manifestId: string; status: 'accepted' | 'cancelled' | 'reconciling' | 'succeeded'; mode: 'mock'; settlement: 'not_billable'; dispatch: string; providerEnabled: boolean; revision: number; bucketIds: string[]; reservationDay: string; reservationMonth: string; activeReservation: boolean };
type Result = Base & { consultationId: string; runId: string; manifestId: string; previousId: string | null; policyHash: string; validationState: string; accessDependencies: string[]; report: CheckedReport };
type CheckRun = Run & { resultId: string; policyHash: string; method: string; resultDigest: string; knowledgeHash?: string };
type Key = Base & { requestDigest: string; result: Record<string, unknown>; expiresAt: number };
type Bucket = { count: number; active: number };
type Settings = { persistenceAuthorized: boolean; mockReservationAuthorized: boolean; historicalCheckReadAuthorized?: boolean; accountAuthorized?: boolean; deletionAuthorized?:boolean; accountBudgetMicros?:number; accountAttemptLimit?:{name:string;max:number}; signingSecret: string; retentionDays?: number | null; preserveResultsAfterReconsent?: boolean; periods?: (now: number) => { day: string; month: string }; now?: () => number; consentNotice?: { version: string; hash: string }; accountExperiment?: {
  version?: '21';
  generalInput?: boolean;
  approvedInputs: readonly string[];
  mode?: 'simulation' | 'provider';
  followupBind?: typeof import('./server-preliminary-account').preliminaryFollowupBinding;
  bind: typeof import('./server-account-consultation').accountConsultationBinding;
  prepare: typeof import('./consultation-advice').prepareConsultation;
  execute?: (request: string, snapshot: import('./consultation-profile').ProfileSnapshot | undefined, serviceId: string, boundInput?: unknown) => ReturnType<typeof import('./server-account-provider').accountProviderReview>;
  ack?: (inputHash: string) => Promise<void>;
} };

// Cursor contents can include a hidden record's boundary. Authenticate AND encrypt it.
function listCursor(secret: string, uid: string, limit: number, stamp: number) {
  const key = createHmac('sha256', secret).update('bd-ai-list-v1').digest();
  const scope = Buffer.from(JSON.stringify([uid, 'active', 'lastOwnerActionAt:desc,id:desc', limit, AI_POLICY.hash]));
  return {
    encode(time: number, cid: string) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(scope);
      const payload = cipher.update(JSON.stringify([time, cid, stamp]), 'utf8');
      return Buffer.concat([iv, payload, cipher.final(), cipher.getAuthTag()]).toString('base64url');
    },
    decode(token: string) {
      try {
        if (!/^[\w-]{40,12288}$/.test(token)) throw Error();
        const bytes = Buffer.from(token, 'base64url');
        if (bytes.toString('base64url') !== token) throw Error();
        const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
        cipher.setAAD(scope);
        cipher.setAuthTag(bytes.subarray(-16));
        const [time, cid, issued] = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString());
        // The last scanned document may be excluded (fractional time or a non-app ID).
        // Preserve its exact Firestore position without making it an eligible consultation.
        if (!Number.isFinite(time) || typeof cid !== 'string' || !cid || cid.includes('/') ||
            Buffer.byteLength(cid) > 1500 || !Number.isSafeInteger(issued) || time > issued ||
            issued > stamp || stamp - issued >= 15 * 60000) throw Error();
        return [time as number, cid] as const;
      } catch { return fail('INVALID_CURSOR'); }
    },
  };
}

// Real Firestore transaction API; never instantiated by the disabled HTTP routes.
// Tests inject an in-memory transaction fixture, not an alternative production DB.
export function mentorWorkflow(db: Firestore, settings: Settings) {
  const keys = operationKeys(settings.signingSecret), now = settings.now ?? Date.now;
  const knowledge = knowledgeDesk(db, keys, now, settings.persistenceAuthorized && settings.mockReservationAuthorized);
  const base = (ownerUid: string): Base => ({ schemaVersion: 'bd-ai-record-v1', ownerUid });
  const ref = (collection: string, key: string) => db.collection(collection).doc(key);
  async function owned<T extends Base>(tx: Transaction, collection: string, key: string, uid: string): Promise<T> {
    const data = (await tx.get(ref(collection, key))).data();
    if (!data || data.schemaVersion !== 'bd-ai-record-v1' || data.ownerUid !== uid) return fail('RESOURCE_UNAVAILABLE', 404);
    return data as T;
  }
  async function consent(tx: Transaction, uid: string) {
    const value = await owned<Consent>(tx, 'ai_consents', digest(['owner', uid]), uid);
    if (!settings.consentNotice || value.noticeHash !== settings.consentNotice.hash || value.noticeVersion !== settings.consentNotice.version || value.policyHash !== AI_POLICY.hash || value.history !== true || value.processing !== true || value.ownOrPermissionedInputs !== true || value.revoked !== false || !Number.isSafeInteger(value.revision)) return fail('POLICY_REQUIRED', 403);
    return value;
  }
  const deletionRef = (cid: string) => ref('ai_deletion_requests', digest(['delete', id(cid)]));
  const unmarked = (value: Consultation) => value.lifecycle === 'active' &&
    !Object.hasOwn(value, 'deletionGeneration') && !Object.hasOwn(value, 'deletionRequestId');
  async function active(tx: Transaction, uid: string, cid: string) {
    const value = await owned<Consultation>(tx, 'ai_consultations', cid, uid);
    if (!unmarked(value)) return fail('RESOURCE_UNAVAILABLE', 404);
    // A restored parent can predate deletion. Read the stable marker in this transaction;
    // even an unreadable or unknown marker version must never authorize a return or replay.
    const deletion = await tx.get(deletionRef(cid));
    if (deletion.exists !== false) return fail('RESOURCE_UNAVAILABLE', 404);
    if (value.policyHash !== AI_POLICY.hash) return fail('POLICY_REQUIRED', 403);
    if (!Number.isSafeInteger(value.revision)) return fail('DATA_UNAVAILABLE', 503);
    if (!Number.isFinite(value.lastOwnerActionAt) || value.lastOwnerActionAt > now()) return fail('DATA_UNAVAILABLE', 503);
    if (settings.retentionDays !== null && now() - value.lastOwnerActionAt >= (settings.retentionDays ?? 180) * 86400000) return fail('RESOURCE_UNAVAILABLE', 404);
    return value;
  }
  const manifestHash = (value: Pick<Manifest, 'input' | 'sourceVersionIds' | 'policyHash'>) => digest({ input: { ...value.input, expectedRevision: null }, sourceVersionIds: value.sourceVersionIds, policyHash: value.policyHash, normalization: 'nfc-lf-v1' });
  async function manifestSources(tx: Transaction, uid: string, cid: string, mid: string, manifest: Manifest) {
    if (manifest.consultationId !== cid || manifest.policyHash !== AI_POLICY.hash || manifest.inputDigest !== manifestHash(manifest)) return fail('RESOURCE_UNAVAILABLE', 404);
    const texts = [...manifest.input.documents, ...manifest.input.criteria];
    if (manifest.sourceVersionIds.length !== texts.length) return fail('RESOURCE_UNAVAILABLE', 404);
    await Promise.all(manifest.sourceVersionIds.map(async (vid, index) => {
      const source = await owned<Source>(tx, 'ai_input_versions', id(vid), uid);
      if (source.consultationId !== cid || source.manifestId !== mid || source.text !== texts[index].text || source.contentHash !== contentHash(source.text)) return fail('RESOURCE_UNAVAILABLE', 404);
    }));
  }
  async function verifiedInput(tx: Transaction, uid: string, cid: string, parent: Consultation, history = true) {
    const mid = id(parent.currentManifestId);
    const manifest = await owned<Manifest>(tx, 'ai_input_manifests', mid, uid);
    if (history) {
      const parsed = parseInput(manifest.input);
      // A manifest can have multiple confirmations without an intervening edit.
      const savedRevision = parsed.expectedRevision + 1;
      if (!Array.isArray(manifest.sourceVersionIds) || digest(parsed) !== digest(manifest.input) ||
          typeof parsed.discoveryContext.purpose !== 'string' || digest(parsed.discoveryContext) !== digest(parent.discoveryContext) ||
          (parent.currentReceiptId ? parent.revision <= savedRevision : parent.revision !== savedRevision))
        return fail('RESOURCE_UNAVAILABLE', 404);
    }
    await manifestSources(tx, uid, cid, mid, manifest);
    if (!parent.currentReceiptId) return { manifest, receipt: null };
    const receipt = await owned<Receipt>(tx, 'ai_confirmation_receipts', id(parent.currentReceiptId), uid);
    if (receipt.consultationId !== cid || receipt.manifestId !== mid || receipt.manifestDigest !== manifest.inputDigest ||
        receipt.policyHash !== AI_POLICY.hash || receipt.requestedScope !== scopeFor(manifest.input.discoveryContext.purpose) ||
        !Number.isSafeInteger(receipt.consentRevision) || receipt.consentRevision < 1)
      return fail('RESOURCE_UNAVAILABLE', 404);
    return { manifest, receipt };
  }
  async function replay(tx: Transaction, uid: string, action: string, cid: string, key: string, body: unknown) {
    const stamp = now();
    const expiresAt = keys.verify(key, uid, action, cid, stamp);
    const keyRef = ref('ai_request_keys', digest([uid, action, cid, key]));
    const saved = (await tx.get(keyRef)).data() as Key | undefined;
    const requestDigest = digest(body);
    if (saved && (saved.ownerUid !== uid || saved.expiresAt <= stamp || saved.requestDigest !== requestDigest)) return fail('REQUEST_KEY_CONFLICT', 409);
    return { saved, keyRef, record: { ...base(uid), consultationId: cid || null, requestDigest, expiresAt } };
  }
  function expected(current: Consultation, value: number) { if (current.revision !== value) return fail('VERSION_CONFLICT', 409); }
  function configured() { if (!settings.persistenceAuthorized) return fail('EXECUTION_DISABLED', 403); }
  function accountEnabled() { return settings.accountAuthorized === true || settings.mockReservationAuthorized; }
  function accountSnapshot(raw: unknown): import('./consultation-profile').ProfileSnapshot {
    const version21 = settings.accountExperiment?.version === '21';
    const value = object(raw, version21 ? ['sequence','facts','preliminary'] : ['sequence','facts']), sequence = revisionNumber(value.sequence);
    const facts = object(value.facts, ['scope','topic','phase','buyer','revenue','sector']);
    if (sequence < 1 || facts.scope !== '주력사업' ||
        Object.values(facts).some(item => typeof item !== 'string' || item.length > 80)) return fail('INVALID_REQUEST');
    if (version21 && value.preliminary === undefined) return fail('INVALID_REQUEST');
    return { sequence, facts: facts as import('./consultation-profile').ProfileSnapshot['facts'],
      ...(version21 ? { preliminary:value.preliminary as import('./preliminary-selection').PreliminaryContext } : {}) };
  }
  function profileRef(uid: string, cid: string, mid: string) {
    return ref('ai_account_profile_copies',digest(['account-profile-v1',uid,cid,mid]));
  }
  async function verifiedProfile(tx: Transaction, uid: string, cid: string, mid: string,
    snapshot: import('./consultation-profile').ProfileSnapshot | undefined, consentRevision: number) {
    const copy = (await tx.get(profileRef(uid,cid,mid))).data();
    if (!snapshot) {
      if (copy !== undefined) return fail('RESOURCE_UNAVAILABLE', 404);
      return;
    }
    if (!copy || copy.schemaVersion !== 'bd-ai-record-v1' || copy.ownerUid !== uid ||
        copy.consultationId !== cid || copy.manifestId !== mid || copy.consentRevision !== consentRevision ||
        copy.policyHash !== AI_POLICY.hash || copy.storageAccepted !== true || copy.revoked !== false ||
        copy.notice !== (settings.accountExperiment?.version === '21' ? 'bd-account-preliminary-storage-v1' : 'bd-account-profile-storage-v1') || copy.snapshotHash !== digest(snapshot) ||
        digest(copy.snapshot) !== copy.snapshotHash) return fail('RESOURCE_UNAVAILABLE', 404);
  }
  type AccountFollowup = { previousRunId:string; answer:string };
  function accountFollowup(raw:unknown):AccountFollowup|undefined {
    if(raw===undefined)return undefined;
    if(settings.accountExperiment?.version!=='21')return fail('INVALID_REQUEST');
    const value=object(raw,['previousRunId','answer']);
    const previousRunId=id(value.previousRunId);
    if(typeof value.answer!=='string'||!value.answer.trim()||value.answer.length>80)return fail('INVALID_REQUEST');
    return {previousRunId,answer:value.answer};
  }
  async function bindAccount(tx:Transaction, uid:string, cid:string, parent:Consultation, agreement:Consent,
    manifest:Manifest, receiptId:string, snapshot:import('./consultation-profile').ProfileSnapshot|undefined,
    choice:Parameters<typeof import('./server-account-consultation').accountConsultationBinding>[3], followup?:AccountFollowup) {
    const experiment=settings.accountExperiment;
    if(!experiment)return fail('EXECUTION_DISABLED',403);
    const current={ownerUid:uid,consultationId:cid,manifestId:id(parent.currentManifestId),manifestDigest:manifest.inputDigest,
      receiptId,consentRevision:agreement.revision,policyHash:AI_POLICY.hash,request:manifest.input.request,
      serviceId:manifest.input.discoveryContext.serviceId ?? '',purpose:manifest.input.discoveryContext.purpose};
    const baseBinding=experiment.bind(current,snapshot,experiment.approvedInputs,choice);
    if(!followup)return baseBinding;
    if(experiment.version!=='21'||!experiment.followupBind)return fail('EXECUTION_DISABLED',403);
    const prior=await owned<Base & {consultationId:string;manifestId:string;receiptId:string;selectionId:string;
      consentRevision:number;parentRevision:number;policyHash:string;status:string;dispatch:string;binding:string;inputHash:string;
      resultId:string;resultDigest:string}>(tx,'ai_account_runs',followup.previousRunId,uid);
    if(prior.consultationId!==cid||prior.manifestId!==parent.currentManifestId||prior.receiptId!==receiptId||
      prior.consentRevision!==agreement.revision||prior.parentRevision!==parent.revision||prior.policyHash!==AI_POLICY.hash||
      prior.status!=='succeeded'||prior.dispatch!=='started'||prior.binding!==baseBinding.binding||prior.inputHash!==baseBinding.inputHash||
      prior.resultId!==digest(['account-result-v1',followup.previousRunId]))return fail('RESOURCE_UNAVAILABLE',404);
    const previousSelection=await owned<Base & {followup?:AccountFollowup;binding:string;inputHash:string;copyHash:string|null;
      consultationId:string;manifestId:string;receiptId:string;consentRevision:number;policyHash:string;snapshot:unknown;choice:unknown}>(tx,'ai_account_selection_copies',id(prior.selectionId),uid);
    if(previousSelection.followup!==undefined||previousSelection.binding!==prior.binding||previousSelection.inputHash!==baseBinding.inputHash||
      previousSelection.copyHash!==baseBinding.copyHash||previousSelection.consultationId!==cid||previousSelection.manifestId!==prior.manifestId||
      previousSelection.receiptId!==receiptId||previousSelection.consentRevision!==agreement.revision||previousSelection.policyHash!==AI_POLICY.hash||
      digest(previousSelection.snapshot)!==digest(snapshot ?? null)||digest(previousSelection.choice)!==digest(choice))return fail('RESOURCE_UNAVAILABLE',404);
    const result=await owned<Base & {runId:string;consultationId:string;manifestId:string;receiptId:string;selectionId:string;
      binding:string;inputHash:string;resultDigest:string;proposal:unknown}>(tx,'ai_account_results',id(prior.resultId),uid);
    const {resultDigest,...content}=result;
    if(result.runId!==followup.previousRunId||result.consultationId!==cid||result.manifestId!==prior.manifestId||
      result.receiptId!==receiptId||result.selectionId!==prior.selectionId||result.binding!==prior.binding||
      result.inputHash!==prior.inputHash||resultDigest!==prior.resultDigest||digest(content)!==resultDigest)
      return fail('RESOURCE_UNAVAILABLE',404);
    return experiment.followupBind(baseBinding,{runId:followup.previousRunId,resultDigest,proposal:result.proposal},followup.answer,experiment.approvedInputs);
  }
  async function readCheck(tx: Transaction, uid: string, resultId: string) {
    const result = await owned<Result>(tx, 'ai_results', id(resultId), uid);
    const cid = id(result.consultationId);
    await active(tx, uid, cid);
    const agreement = await consent(tx, uid);
    const run = await owned<CheckRun>(tx, 'ai_runs', id(result.runId), uid);
    const receipt = await owned<Receipt>(tx, 'ai_confirmation_receipts', id(run.receiptId), uid);
    const manifest = await owned<Manifest>(tx, 'ai_input_manifests', id(result.manifestId), uid);
    if (result.validationState !== 'validated' || !Array.isArray(result.accessDependencies) || result.accessDependencies.length > 1 ||
        Boolean(result.accessDependencies.length) !== (run.knowledgeHash !== undefined) ||
        run.consultationId !== cid || run.resultId !== resultId || run.manifestId !== result.manifestId ||
        run.status !== 'succeeded' || run.method !== methodVersion || run.mode !== 'mock' || run.providerEnabled !== false ||
        run.dispatch !== 'not_started' || run.settlement !== 'not_billable' || run.activeReservation !== false ||
        receipt.consultationId !== cid || receipt.manifestId !== result.manifestId || receipt.manifestDigest !== manifest.inputDigest ||
        !Number.isSafeInteger(receipt.consentRevision) || receipt.consentRevision < 1 ||
        !(receipt.consentRevision === agreement.revision || (settings.historicalCheckReadAuthorized === true && receipt.consentRevision < agreement.revision)) ||
        receipt.requestedScope !== scopeFor(manifest.input.discoveryContext.purpose) ||
        (receipt.requestedScope === 'document_review' && !manifest.input.criteria.length && receipt.acknowledgedMissingEvidence !== true) ||
        [result, run, receipt].some(record => record.policyHash !== AI_POLICY.hash)) return fail('RESOURCE_UNAVAILABLE', 404);
    await manifestSources(tx, uid, cid, result.manifestId, manifest);
    const criterion = result.accessDependencies.length
      ? await knowledge.requireVersion(tx, uid, manifest.input.discoveryContext.serviceId, result.accessDependencies[0]) : null;
    if (criterion && criterion.hash !== run.knowledgeHash) return fail('RESOURCE_UNAVAILABLE', 404);
    const { report, counts } = measureSources(manifest.input, manifest.sourceVersionIds);
    if (digest(report) !== digest(result.report) || digest(result) !== run.resultDigest) return fail('EVIDENCE_INVALID', 502);
    const ir = irDisclosure(manifest.input, counts);
    const view: ReviewVersion = { resultId, report, counts, ...(criterion ? { criterion } : {}), ...(ir ? { ir } : {}),
      version: manifest.input.expectedRevision + 1, manifestId: result.manifestId, criteriaTitle: manifest.input.criteria[0]?.title ?? null };
    // Only label the verified version. Neither the draft nor a title can select the review.
    const { field, serviceId, purpose } = manifest.input.discoveryContext;
    if (field === 'mentoring' && purpose === 'plan' && (serviceId === 'plan' || serviceId === 'grant')) {
      view.documentReview = { serviceId, criteriaSource: manifest.input.criteria[0]?.source ?? null };
    }
    return { cid, manifest, view, previousId: result.previousId };
  }
  const quotaIds = (uid: string, day: string, month: string) => [digest(['mock', uid, day]), digest(['mock', uid, month]), digest(['mock', uid, 'active']), digest(['mock', 'global'])];
  async function stopRun(uid: string, runId: string, expectedRevision: number | null, refused = false) {
    return db.runTransaction(async tx => {
      const run = await owned<Run>(tx, 'ai_runs', runId, uid);
      if (expectedRevision !== null) await active(tx, uid, run.consultationId);
      else if (!run.trial || (!refused && run.dispatch === 'not_started')) return null;
      if (run.mode !== 'mock' || !Number.isSafeInteger(run.revision) || run.revision < 0) return fail('EXECUTION_DISABLED', 403);
      const summary = () => ({ runId, status: run.status, revision: run.revision, mode: run.mode, settlement: run.settlement });
      if (run.status === 'cancelled' || run.status === 'reconciling' || run.status === 'succeeded') return summary();
      if (run.status !== 'accepted') return fail('DATA_UNAVAILABLE', 503);
      if (expectedRevision !== null && run.revision !== expectedRevision) return fail('VERSION_CONFLICT', 409);
      if (run.dispatch !== 'not_started' || run.providerEnabled !== false) {
        tx.update(ref('ai_runs', runId), { status: 'reconciling', revision: run.revision + 1 });
        return { ...summary(), status: 'reconciling', revision: run.revision + 1 };
      }
      const slots = await reservedBuckets(tx, uid, run);
      if (run.trial) await virtualBudget(db, tx, run.trial, 'release');
      for (const slot of slots) tx.update(slot.reference, { count: slot.count - 1, active: slot.active - 1 });
      tx.update(ref('ai_runs', runId), { status: 'cancelled', revision: run.revision + 1, activeReservation: false });
      tx.create(ref('ai_usage_entries', digest(['mock-release', runId])), { ...base(uid), consultationId:run.consultationId, runId, mode: 'mock', action: 'release_before_dispatch', recordedAt: now() });
      return { ...summary(), status: 'cancelled', revision: run.revision + 1 };
    });
  }
  async function reservedBuckets(tx: Transaction, uid: string, run: Run) {
    if (!run.activeReservation || !Array.isArray(run.bucketIds) || run.bucketIds.length !== 4 || new Set(run.bucketIds).size !== 4 || !/^\d{4}-\d{2}-\d{2}$/.test(run.reservationDay) || !run.reservationDay.startsWith(run.reservationMonth)
      || run.bucketIds.some((key, index) => key !== quotaIds(uid, run.reservationDay, run.reservationMonth)[index])) return fail('DATA_UNAVAILABLE', 503);
    const bucketRefs = run.bucketIds.map(key => ref('ai_usage_buckets', key));
    const buckets = await Promise.all(bucketRefs.map(async reference => (await tx.get(reference)).data() as Bucket | undefined));
    if (buckets.some(bucket => !bucket || !Number.isSafeInteger(bucket.count) || !Number.isSafeInteger(bucket.active) || bucket.count < 1 || bucket.active < 1)) return fail('DATA_UNAVAILABLE', 503);
    return bucketRefs.map((reference, i) => ({ reference, count: buckets[i]!.count, active: buckets[i]!.active }));
  }

  // Check again after the reservation commits. Never run a transport inside
  // a retriable transaction. Only the original reservation may dispatch.
  async function runTrial(uid: string, cid: string, runId: string, revision: number,
    transfer: unknown, trial: Trial) {
    async function current(tx: Transaction) {
      const run = await owned<Run>(tx, 'ai_runs', runId, uid);
      const parent = await active(tx, uid, cid);
      expected(parent, revision);
      const agreement = await consent(tx, uid);
      const { receipt, manifest } = await verifiedInput(tx, uid, cid, parent);
      if (!receipt || run.consultationId !== cid || run.manifestId !== parent.currentManifestId ||
          run.receiptId !== parent.currentReceiptId || receipt.consentRevision !== agreement.revision ||
          !receipt.acknowledgedMissingEvidence || !run.trial || run.mode !== 'mock' ||
          run.providerEnabled !== false || run.policyHash !== AI_POLICY.hash)
        return fail('POLICY_REQUIRED', 403);
      const proof = transferProof(transfer, trial, uid, cid, run.receiptId, run.manifestId,
        manifest.inputDigest, agreement.revision, manifest.input);
      if (digest(receipt.transfer ?? null) !== digest(transfer) || proof.binding !== receipt.transferHash || proof.binding !== run.trial.binding ||
          proof.example !== run.trial.example) return fail('POLICY_REQUIRED', 403);
      return { run, hold: run.trial };
    }
    const summary = (run: Run) => ({ runId, status: run.status, revision: run.revision,
      mode: run.mode, settlement: run.settlement });
    const start = await db.runTransaction(async tx => {
      const { run, hold } = await current(tx);
      if (run.status !== 'accepted' || run.dispatch !== 'not_started') return { stop: summary(run) };
      const stamp = now();
      if (!run.activeReservation || run.revision !== 0 || (settings.periods ?? ownerQuotaPeriods)(stamp).day !== run.reservationDay ||
          new Date(stamp).toISOString().slice(0, 7) !== hold.month) return fail('VERSION_CONFLICT', 409);
      await reservedBuckets(tx, uid, run);
      tx.update(ref('ai_runs', runId), { dispatch: 'simulated', revision: 1 });
      return { example: hold.example };
    });
    if (start.stop) return start.stop;
    let review: SentenceReview | null = null;
    try {
      if (trial.invited(uid)) review = await trial.simulate(start.example);
    } catch { /* Dispatch is already marked. Never retry or assume zero usage. */ }
    return db.runTransaction(async tx => {
      const { run, hold } = await current(tx);
      if (run.status !== 'accepted') return summary(run);
      if (run.dispatch !== 'simulated' || run.revision !== 1) return fail('DATA_UNAVAILABLE', 503);
      if (!review) {
        tx.update(ref('ai_runs', runId), { status: 'reconciling', revision: 2 });
        return { ...summary(run), status: 'reconciling', revision: 2 };
      }
      const slots = await reservedBuckets(tx, uid, run);
      await virtualBudget(db, tx, hold, 'settle');
      for (const slot of slots) tx.update(slot.reference, { active: slot.active - 1 });
      tx.create(ref('ai_usage_entries', digest(['ir-settle', runId])), { ...base(uid), consultationId:cid, runId,
        action: 'mock_ceiling_settled', micros: hold.micros, month: hold.month, recordedAt: now() });
      tx.update(ref('ai_runs', runId), { status: 'succeeded', activeReservation: false, revision: 2, review });
      return { ...summary(run), status: 'succeeded', revision: 2, review };
    });
  }

  return {
    knowledge,
    async requestDeletion(uid: string, cid: string, raw: unknown) {
      configured(); id(cid);
      const revision = revisionNumber(object(raw, ['expectedRevision']).expectedRevision);
      if (revision === Number.MAX_SAFE_INTEGER) return fail('INVALID_REQUEST');
      const parentRef = ref('ai_consultations', cid), markerRef = deletionRef(cid);
      const marker = (requestId: string, generation: number) => ({
        schemaVersion: 'bd-ai-deletion-v1', consultationId: cid, owner: digest(['owner', uid, cid]),
        requestId, generation, phase: settings.deletionAuthorized ? 'accepted' : 'blocked_policy', policyHash: AI_POLICY.hash,
      });
      return db.runTransaction(async tx => {
        // Deletion and receipt recovery remain available after consent withdrawal.
        const parent = await owned<Consultation>(tx, 'ai_consultations', cid, uid);
        const snapshot = await tx.get(markerRef);
        if (!Number.isSafeInteger(parent.revision) || parent.revision < 0) return fail('RESOURCE_UNAVAILABLE', 404);
        if (snapshot.exists !== false) {
          const saved = snapshot.data(), receipt = parent.deletionRequestId;
          if (!snapshot.exists || !saved || parent.lifecycle !== 'deleting' || parent.revision < 1 ||
              parent.deletionGeneration !== parent.revision || typeof receipt !== 'string' ||
              !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(receipt))
            return fail('RESOURCE_UNAVAILABLE', 404);
          const phase: unknown = saved.phase;
          if (phase !== 'blocked_policy' && phase !== 'accepted' && phase !== 'cleaning' && phase !== 'primary_removed')
            return fail('RESOURCE_UNAVAILABLE', 404);
          const prior = { ...marker(receipt, parent.revision), phase };
          if (Object.keys(saved).length !== Object.keys(prior).length ||
              Object.entries(prior).some(([key, value]) => saved[key] !== value)) return fail('RESOURCE_UNAVAILABLE', 404);
          if (revision !== parent.revision - 1) return fail('VERSION_CONFLICT', 409);
          return { deletionRequestId: receipt, phase: prior.phase };
        }
        if (!unmarked(parent)) return fail('RESOURCE_UNAVAILABLE', 404);
        expected(parent, revision);
        if(settings.deletionAuthorized){
          for(const [collection,runId] of [['ai_account_runs',parent.lastAccountRunId],['ai_runs',parent.lastMockRunId]] as const){
            if(!runId)continue;
            const run=await owned<Base & {consultationId:string;status:string;activeReservation?:boolean}>(tx,collection,id(runId),uid);
            if(run.consultationId!==cid || !['succeeded','cancelled'].includes(run.status) || run.activeReservation!==false)
              return fail('DELETION_PENDING',409);
          }
        }
        const record = marker(randomUUID(), revision + 1);
        tx.create(markerRef, record);
        tx.update(parentRef, { lifecycle: 'deleting', revision: record.generation,
          deletionGeneration: record.generation, deletionRequestId: record.requestId });
        return { deletionRequestId: record.requestId, phase: record.phase };
      });
    },
    async resultSource(uid: string, resultId: string, versionId: string) {
      configured(); if (!settings.mockReservationAuthorized && !settings.historicalCheckReadAuthorized) return fail('EXECUTION_DISABLED', 403);
      return db.runTransaction(async tx => {
        const checked = await readCheck(tx, uid, resultId);
        const index = checked.manifest.sourceVersionIds.indexOf(id(versionId));
        const document = checked.manifest.input.documents[index];
        if (!document || !checked.view.report.evidence.some(item => item.sourceVersionId === versionId)) return fail('RESOURCE_UNAVAILABLE', 404);
        return { title: document.title, text: document.text, sourceVersionId: versionId, contentHash: contentHash(document.text) };
      });
    },
    async readResult(uid: string, resultId: string): Promise<ReviewPair> {
      configured(); if (!settings.mockReservationAuthorized && !settings.historicalCheckReadAuthorized) return fail('EXECUTION_DISABLED', 403);
      return db.runTransaction(async tx => {
        const latest = await readCheck(tx, uid, resultId);
        // A comparison is optional. A revoked prior must not hide an independent current result.
        let prior = null;
        if (latest.previousId) {
          try { prior = await readCheck(tx, uid, latest.previousId); }
          catch (error) { if (!(error instanceof KnowledgeUnavailable)) throw error; }
        }
        if (prior && (prior.cid !== latest.cid || prior.view.version >= latest.view.version)) return fail('RESOURCE_UNAVAILABLE', 404);
        const differences = prior ? checkDifferences(prior.view.report, latest.view.report, prior.manifest.input, latest.manifest.input) : [];
        if (prior && prior.view.criterion?.hash !== latest.view.criterion?.hash) differences.push('검수 기준 버전');
        return { current: latest.view, previous: prior?.view ?? null, differences,
          criteriaReissued: !!prior && !!latest.view.criteriaTitle && prior.manifest.sourceVersionIds.at(-1) !== latest.manifest.sourceVersionIds.at(-1) };
      });
    },
    async consentStatus(uid: string) {
      configured(); const value = (await ref('ai_consents', digest(['owner', uid])).get()).data();
      if (!value) return { revision: 0, active: false };
      if (value.ownerUid !== uid || value.schemaVersion !== 'bd-ai-record-v1' || !Number.isSafeInteger(value.revision)) return fail('DATA_UNAVAILABLE', 503);
      return { revision: value.revision, active: value.revoked === false && value.history === true && value.processing === true && value.ownOrPermissionedInputs === true && value.policyHash === AI_POLICY.hash && value.noticeHash === settings.consentNotice?.hash && value.noticeVersion === settings.consentNotice?.version };
    },
    async listConsultations(uid: string, options: { limit?: number; cursor?: string } = {}) {
      configured();
      const { limit = 20, cursor } = object(options, ['limit', 'cursor']);
      if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50) return fail('INVALID_REQUEST');
      if (cursor !== undefined && typeof cursor !== 'string') return fail('INVALID_CURSOR');
      return db.runTransaction(async tx => {
        const stamp = now(), codec = listCursor(settings.signingSecret, uid, limit, stamp);
        const boundary = cursor === undefined ? null : codec.decode(cursor);
        const items: { consultationId: string; serviceId: string | null; purpose: Context['purpose']; lastOwnerActionAt: number }[] = [];
        // One bounded scan, never offset paging. An all-hidden window can still have a continuation.
        const budget = Math.min(64, Math.max(20, 2 * limit));
        let query = db.collection('ai_consultations').where('ownerUid', '==', uid).where('lifecycle', '==', 'active');
        if (settings.retentionDays !== null) query = query.where('lastOwnerActionAt', '>', stamp - (settings.retentionDays ?? 180) * 86400000);
        query = query.where('lastOwnerActionAt', '<=', stamp).orderBy('lastOwnerActionAt', 'desc').orderBy('__name__', 'desc');
        if (boundary) query = query.startAfter(...boundary);
        const page = await tx.get(query.limit(budget + 1));
        if (!page.empty) await consent(tx, uid);
        let nextCursor: string | null = null;
        for (const [i, doc] of page.docs.entries()) {
          if (items.length === limit || i === budget) {
            const last = page.docs[i - 1];
            nextCursor = codec.encode(last.data().lastOwnerActionAt, last.id);
            break;
          }
          const parent = doc.data() as Consultation;
          if (!parent.currentManifestId || !Number.isSafeInteger(parent.lastOwnerActionAt) ||
              !Number.isSafeInteger(parent.revision) || parent.revision < 1) continue;
          try {
            const current = await active(tx, uid, id(doc.id));
            const { manifest } = await verifiedInput(tx, uid, doc.id, current);
            const { serviceId, purpose } = manifest.input.discoveryContext;
            items.push({ consultationId: doc.id, serviceId, purpose, lastOwnerActionAt: current.lastOwnerActionAt });
          } catch (error) {
            // Never convert a failed SDK read into a successful, empty response.
            if (!(error instanceof MentorError) || ![400, 403, 404, 413].includes(error.status)) throw error;
          }
        }
        return { items, nextCursor };
      });
    },
    async readInput(uid: string, cid: string, fromHistory = false) {
      configured(); id(cid);
      return db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid);
        if (!parent.currentManifestId) return { consultationId: cid, revision: parent.revision, input: null, sourceVersionIds: [] as string[] };
        if (fromHistory) await consent(tx, uid);
        const { manifest, receipt } = await verifiedInput(tx, uid, cid, parent, fromHistory);
        let receiptId: string | null = null;
        if (receipt) {
          const agreement = (await tx.get(ref('ai_consents', digest(['owner', uid])))).data();
          if (agreement?.revision === receipt.consentRevision && agreement.revoked === false && agreement.noticeHash === settings.consentNotice?.hash) {
            await consent(tx, uid);
            receiptId = parent.currentReceiptId ?? null;
          }
        }
        let run = null;
        if (settings.mockReservationAuthorized && parent.lastMockRunId) {
          const saved = await owned<Run>(tx, 'ai_runs', id(parent.lastMockRunId), uid);
          if (saved.consultationId !== cid || saved.mode !== 'mock' || saved.settlement !== 'not_billable' ||
              !Number.isSafeInteger(saved.revision) || saved.revision < 0 ||
              (saved.status !== 'accepted' && saved.status !== 'cancelled' && saved.status !== 'reconciling' && !(saved.status === 'succeeded' && saved.trial))) return fail('DATA_UNAVAILABLE', 503);
          run = { runId: parent.lastMockRunId, revision: saved.revision, status: saved.status, current: saved.receiptId === receiptId && saved.manifestId === parent.currentManifestId };
        }
        return { consultationId: cid, revision: parent.revision, input: manifest.input, sourceVersionIds: manifest.sourceVersionIds,
          manifestId: parent.currentManifestId, manifestDigest: manifest.inputDigest, normalization: 'nfc-lf-v1',
          requestedScope: scopeFor(manifest.input.discoveryContext.purpose), receiptId, mockAvailable: settings.mockReservationAuthorized, run,
          criterion: receiptId && manifest.input.discoveryContext.serviceId === 'ir' ? await knowledge.available(tx, uid) : null,
          checkId: (settings.mockReservationAuthorized || settings.historicalCheckReadAuthorized) && parent.currentReceiptId &&
            parent.lastCheck?.receiptId === parent.currentReceiptId && parent.lastCheck.manifestId === parent.currentManifestId &&
            (receiptId || settings.historicalCheckReadAuthorized) ? parent.lastCheck.resultId : null };
      });
    },
    async recordConsent(uid: string, raw: unknown) {
      configured();
      const body = object(raw, ['expectedRevision', 'policyVersion', 'noticeVersion', 'history', 'processing', 'ownOrPermissionedInputs']);
      const expectedRevision = revisionNumber(body.expectedRevision), notice = settings.consentNotice, eventId = randomUUID();
      if (!notice || !/^[a-f0-9]{64}$/.test(notice.hash) || body.policyVersion !== AI_POLICY.version || body.noticeVersion !== notice.version) return fail('POLICY_REQUIRED', 403);
      if (['history', 'processing', 'ownOrPermissionedInputs'].some(key => typeof body[key] !== 'boolean')) return fail('INVALID_REQUEST');
      return db.runTransaction(async tx => {
        const consentRef = ref('ai_consents', digest(['owner', uid])), old = (await tx.get(consentRef)).data();
        if (old && (old.ownerUid !== uid || old.schemaVersion !== 'bd-ai-record-v1' || !Number.isSafeInteger(old.revision))) return fail('RESOURCE_UNAVAILABLE', 404);
        const same = old && old.policyHash === AI_POLICY.hash && old.noticeHash === notice.hash && ['history', 'processing', 'ownOrPermissionedInputs'].every(key => old[key] === body[key]);
        if (same && (old.revision === expectedRevision || old.revision === expectedRevision + 1)) return { revision: old.revision, active: old.revoked === false };
        if ((old?.revision ?? 0) !== expectedRevision) return fail('VERSION_CONFLICT', 409);
        const value = { ...base(uid), revision: expectedRevision + 1, policyVersion: AI_POLICY.version, policyHash: AI_POLICY.hash, noticeVersion: notice.version, noticeHash: notice.hash,
          history: body.history, processing: body.processing, ownOrPermissionedInputs: body.ownOrPermissionedInputs, revoked: !(body.history && body.processing && body.ownOrPermissionedInputs), recordedAt: now() };
        tx.set(consentRef, value); tx.create(ref('ai_consent_events', eventId), value);
        return { revision: value.revision, active: !value.revoked };
      });
    },
    async issueKey(uid: string, raw: unknown) {
      configured(); const body = object(raw, ['operation', 'consultationId']);
      if (!['create', 'input', 'receipt', 'run'].includes(String(body.operation))) return fail('INVALID_REQUEST');
      const parent = body.operation === 'create' ? '' : id(body.consultationId);
      if (body.operation === 'create' && body.consultationId != null) return fail('INVALID_REQUEST');
      await db.runTransaction(async tx => { await consent(tx, uid); if (parent) await active(tx, uid, parent); });
      const key = keys.issue(uid, String(body.operation), parent, now());
      return { key, expiresAt: keys.verify(key, uid, String(body.operation), parent, now()) };
    },
    // Isolated opt-in preparation: no provider call and no usage reservation.
    // Recheck ownership, consent and the exact saved version inside this transaction.
    async prepareAccountSelection(uid: string, cid: string, key: string, raw: unknown) {
      configured();
      const experiment = settings.accountExperiment;
      if (!experiment || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
      id(cid);
      const body = object(raw, experiment.version==='21' ? ['expectedRevision', 'receiptId', 'snapshot', 'choice', 'followup'] : ['expectedRevision', 'receiptId', 'snapshot', 'choice']);
      const rev = revisionNumber(body.expectedRevision), receiptId = id(body.receiptId);
      const followup=accountFollowup(body.followup);
      let snapshot: import('./consultation-profile').ProfileSnapshot | undefined;
      if (body.snapshot !== null) {
        snapshot = accountSnapshot(body.snapshot);
      }
      const choice = body.choice as Parameters<typeof experiment.bind>[3];
      return db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid), agreement = await consent(tx, uid);
        const { manifest, receipt } = await verifiedInput(tx, uid, cid, parent);
        if (!receipt || parent.currentReceiptId !== receiptId || receipt.consentRevision !== agreement.revision ||
            manifest.input.documents.length || manifest.input.criteria.length ||
            manifest.input.discoveryContext.purpose !== 'consult')
          return fail('RESOURCE_UNAVAILABLE', 404);
        await verifiedProfile(tx,uid,cid,id(parent.currentManifestId),snapshot,agreement.revision);
        const replayed = await replay(tx, uid, 'run', cid, key, raw);
        if(followup && !replayed.saved && parent.lastAccountRunId!==followup.previousRunId)return fail('RESOURCE_UNAVAILABLE',404);
        const bound = await bindAccount(tx,uid,cid,parent,agreement,manifest,receiptId,snapshot,choice,followup);
        if (replayed.saved) {
          const existing = await owned<Base & { binding: string; consultationId: string; manifestId: string; receiptId: string; consentRevision: number; policyHash: string; snapshot: unknown; choice: unknown; followup?:AccountFollowup }>(tx, 'ai_account_selection_copies', String(replayed.saved.result.selectionId), uid);
          if (existing.consultationId !== cid || existing.manifestId !== parent.currentManifestId ||
              existing.receiptId !== receiptId || existing.consentRevision !== agreement.revision ||
              existing.policyHash !== AI_POLICY.hash || existing.binding !== bound.binding ||
              digest(existing.snapshot) !== digest(snapshot ?? null) || digest(existing.choice) !== digest(choice) || digest(existing.followup ?? null) !== digest(followup ?? null))
            return fail('RESOURCE_UNAVAILABLE', 404);
          return replayed.saved.result;
        }
        expected(parent, rev);
        const selectionId = digest(['account-selection-v1', uid, cid, bound.binding]);
        const existing = await tx.get(ref('ai_account_selection_copies', selectionId));
        if (existing.exists) return fail('VERSION_CONFLICT', 409);
        const result = { selectionId, inputHash: bound.inputHash, copyHash: bound.copyHash, binding: bound.binding };
        tx.create(ref('ai_account_selection_copies', selectionId), {
          ...base(uid), consultationId: cid, manifestId: parent.currentManifestId, receiptId,
          consentRevision: agreement.revision, policyHash: AI_POLICY.hash,
          snapshot: snapshot ?? null, choice, ...(followup ? {followup} : {}), ...result, createdAt: now(),
        });
        tx.create(replayed.keyRef, { ...replayed.record, result });
        return result;
      });
    },

    async reserveAccountRun(uid: string, cid: string, key: string, raw: unknown) {
      configured();
      const experiment = settings.accountExperiment;
      if (!experiment || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
      id(cid);
      const body = object(raw, ['expectedRevision', 'selectionId']);
      const rev = revisionNumber(body.expectedRevision), selectionId = id(body.selectionId), runId = randomUUID();
      return db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid), agreement = await consent(tx, uid);
        const { manifest, receipt } = await verifiedInput(tx, uid, cid, parent);
        const selection = await owned<Base & {
          consultationId: string; manifestId: string; receiptId: string; consentRevision: number;
          policyHash: string; snapshot: import('./consultation-profile').ProfileSnapshot | null;
          choice: Parameters<typeof experiment.bind>[3]; binding: string; inputHash: string; followup?:AccountFollowup;
        }>(tx, 'ai_account_selection_copies', selectionId, uid);
        if (!receipt || selection.consultationId !== cid || selection.manifestId !== parent.currentManifestId ||
            selection.receiptId !== parent.currentReceiptId || selection.consentRevision !== agreement.revision ||
            selection.policyHash !== AI_POLICY.hash || receipt.consentRevision !== agreement.revision)
          return fail('RESOURCE_UNAVAILABLE', 404);
        await verifiedProfile(tx,uid,cid,id(parent.currentManifestId),selection.snapshot ?? undefined,agreement.revision);
        const bound = await bindAccount(tx,uid,cid,parent,agreement,manifest,id(parent.currentReceiptId),selection.snapshot ?? undefined,selection.choice,selection.followup);
        if (bound.binding !== selection.binding || bound.inputHash !== selection.inputHash)
          return fail('RESOURCE_UNAVAILABLE', 404);
        const replayed = await replay(tx, uid, 'run', cid, key, raw);
        if (replayed.saved) {
          const previous = await owned<Base & { consultationId: string; selectionId: string; status: string; revision: number }>(tx, 'ai_account_runs', String(replayed.saved.result.runId), uid);
          if (previous.consultationId !== cid || previous.selectionId !== selectionId ||
              !['accepted','cancelled','reconciling','succeeded'].includes(previous.status) || !Number.isSafeInteger(previous.revision))
            return fail('RESOURCE_UNAVAILABLE', 404);
          return { ...replayed.saved.result, status: previous.status, revision: previous.revision };
        }
        expected(parent, rev);
        const stamp = now(), { day, month } = (settings.periods ?? ownerQuotaPeriods)(stamp);
        const utcMonth = new Date(stamp).toISOString().slice(0, 7);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}$/.test(month) || !day.startsWith(month)) return fail('POLICY_REQUIRED', 403);
        const bucketRefs = quotaIds(uid, day, month).map(value => ref('ai_usage_buckets', value));
        const buckets = await Promise.all(bucketRefs.map(async reference => (await tx.get(reference)).data() as Bucket | undefined));
        if (buckets.some(b => b && (!Number.isSafeInteger(b.count) || !Number.isSafeInteger(b.active) || b.count < 0 || b.active < 0)))
          return fail('DATA_UNAVAILABLE', 503);
        if ((buckets[0]?.count ?? 0) >= 5 || (buckets[1]?.count ?? 0) >= 50 ||
            (buckets[2]?.active ?? 0) >= 1 || (buckets[3]?.active ?? 0) >= 2) return fail('LIMIT_REACHED', 429);
        const budgetRef = ref('ai_usage_buckets', digest(['account-provider-usd-v1', utcMonth]));
        const budgetDoc = await tx.get(budgetRef);
        const budget = budgetDoc.exists ? budgetDoc.data() : { held: 0, settled: 0 };
        const budgetLimit=settings.accountBudgetMicros ?? 20_000_000;
        if (!Number.isSafeInteger(budgetLimit) || budgetLimit < reserveMicros || budgetLimit > 20_000_000) return fail('DATA_UNAVAILABLE',503);
        if (!budget || !Number.isSafeInteger(budget.held) || !Number.isSafeInteger(budget.settled) ||
            budget.held < 0 || budget.settled < 0 || budget.held + budget.settled > budgetLimit) return fail('DATA_UNAVAILABLE', 503);
        if (budget.held + budget.settled + reserveMicros > budgetLimit) return fail('LIMIT_REACHED', 429);
        const limit=settings.accountAttemptLimit;
        if (limit && (!/^[a-z0-9-]{1,80}$/.test(limit.name) || !Number.isSafeInteger(limit.max) || limit.max < 1 || limit.max > 50)) return fail('DATA_UNAVAILABLE',503);
        const attemptRef=limit ? ref('ai_usage_buckets',digest(['account-attempt-limit-v1',limit.name])) : null;
        const attempt=attemptRef ? (await tx.get(attemptRef)).data() : undefined;
        if (attempt && (!Number.isSafeInteger(attempt.count) || attempt.count < 0 || attempt.count > limit!.max)) return fail('DATA_UNAVAILABLE',503);
        if (limit && (attempt?.count ?? 0) >= limit.max) return fail('LIMIT_REACHED',429);
        const inputAttemptRef=limit ? ref('ai_usage_buckets',digest(['account-input-attempt-v1',limit.name,bound.inputHash])) : null;
        const inputAttempt=inputAttemptRef ? (await tx.get(inputAttemptRef)).data() : undefined;
        if (inputAttempt && (inputAttempt.state!=='released' || typeof inputAttempt.runId!=='string')) return fail('LIMIT_REACHED',429);
        const result = { runId, status: 'accepted', revision: 0, selectionId };
        bucketRefs.forEach((reference, index) => tx.set(reference, {
          count: (buckets[index]?.count ?? 0) + 1, active: (buckets[index]?.active ?? 0) + 1,
        }));
        tx.set(budgetRef, { held: budget.held + reserveMicros, settled: budget.settled });
        if (attemptRef) tx.set(attemptRef,{count:(attempt?.count ?? 0)+1});
        if (inputAttemptRef) tx.set(inputAttemptRef,{state:'reserved',runId});
        tx.create(ref('ai_account_runs', runId), { ...base(uid), consultationId: cid,
          manifestId: parent.currentManifestId, receiptId: parent.currentReceiptId, selectionId,
          binding: bound.binding, inputHash: bound.inputHash, policyHash: AI_POLICY.hash,
          consentRevision: agreement.revision, parentRevision: rev, status: 'accepted', revision: 0,
          providerMode: experiment.mode ?? 'simulation', dispatch: 'not_started', activeReservation: true, reservedMicroUsd: reserveMicros,
          bucketIds: bucketRefs.map(reference => reference.id), reservationDay: day,
          reservationMonth: month, budgetMonth: utcMonth, ...(limit ? {attemptScope:limit.name} : {}), createdAt: stamp });
        tx.create(ref('ai_usage_entries', digest(['account-reserve-v1',runId])), {
          ...base(uid), consultationId:cid, runId, action: 'account_reserve', micros: reserveMicros, month: utcMonth, recordedAt: stamp,
        });
        tx.update(ref('ai_consultations', cid), { lastAccountRunId: runId, lastOwnerActionAt: stamp });
        tx.create(replayed.keyRef, { ...replayed.record, result });
        return result;
      });
    },

    async cancelAccountRun(uid: string, runId: string, raw: unknown, expectedCid?: string) {
      configured();
      if (!settings.accountExperiment || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
      id(runId);
      const body = object(raw, ['expectedRevision']), revision = revisionNumber(body.expectedRevision);
      return db.runTransaction(async tx => {
        const run = await owned<Base & { consultationId: string; status: string; revision: number; dispatch: string;
          activeReservation: boolean; reservedMicroUsd: number; budgetMonth: string;
          bucketIds: string[]; reservationDay: string; reservationMonth: string; attemptScope?:string; inputHash:string }>(tx, 'ai_account_runs', runId, uid);
        if (expectedCid && run.consultationId !== id(expectedCid)) return fail('RESOURCE_UNAVAILABLE', 404);
        await active(tx, uid, id(run.consultationId));
        if (!Number.isSafeInteger(run.revision) || !['accepted','cancelled','reconciling','succeeded'].includes(run.status) ||
            run.reservedMicroUsd !== reserveMicros || !/^\d{4}-(0[1-9]|1[0-2])$/.test(run.budgetMonth))
          return fail('DATA_UNAVAILABLE', 503);
        const summary = () => ({ runId, status: run.status, revision: run.revision });
        if (run.status !== 'accepted') return summary();
        if (run.revision !== revision) return fail('VERSION_CONFLICT', 409);
        if (run.dispatch !== 'not_started') {
          tx.update(ref('ai_account_runs', runId), { status: 'reconciling', revision: run.revision + 1 });
          return { runId, status: 'reconciling', revision: run.revision + 1 };
        }
        const slots = await reservedBuckets(tx, uid, run as unknown as Run);
        const budgetRef = ref('ai_usage_buckets', digest(['account-provider-usd-v1',run.budgetMonth]));
        const budget = (await tx.get(budgetRef)).data();
        if (!budget || !Number.isSafeInteger(budget.held) || !Number.isSafeInteger(budget.settled) ||
            budget.held < reserveMicros || budget.settled < 0 || budget.held + budget.settled > 20_000_000)
          return fail('DATA_UNAVAILABLE', 503);
        if (run.attemptScope !== undefined && (typeof run.attemptScope !== 'string' || !/^[a-z0-9-]{1,80}$/.test(run.attemptScope))) return fail('DATA_UNAVAILABLE',503);
        const attemptRef=run.attemptScope ? ref('ai_usage_buckets',digest(['account-attempt-limit-v1',run.attemptScope])) : null;
        const attempt=attemptRef ? (await tx.get(attemptRef)).data() : undefined;
        if (attemptRef && (!attempt || !Number.isSafeInteger(attempt.count) || attempt.count < 1)) return fail('DATA_UNAVAILABLE',503);
        const inputAttemptRef=run.attemptScope && /^[a-f0-9]{64}$/.test(run.inputHash) ? ref('ai_usage_buckets',digest(['account-input-attempt-v1',run.attemptScope,run.inputHash])) : null;
        if (run.attemptScope && !inputAttemptRef) return fail('DATA_UNAVAILABLE',503);
        const inputAttempt=inputAttemptRef ? (await tx.get(inputAttemptRef)).data() : undefined;
        if (inputAttemptRef && (!inputAttempt || inputAttempt.state!=='reserved' || inputAttempt.runId!==runId)) return fail('DATA_UNAVAILABLE',503);
        for (const slot of slots) tx.update(slot.reference, { count: slot.count - 1, active: slot.active - 1 });
        tx.set(budgetRef, { held: budget.held - reserveMicros, settled: budget.settled });
        if (attemptRef) tx.set(attemptRef,{count:attempt!.count-1});
        if (inputAttemptRef) tx.set(inputAttemptRef,{state:'released',runId});
        tx.update(ref('ai_account_runs', runId), { status: 'cancelled', revision: run.revision + 1, activeReservation: false });
        tx.create(ref('ai_usage_entries', digest(['account-release-v1',runId])), { ...base(uid), consultationId:run.consultationId, runId,
          action: 'account_release_before_dispatch', micros: reserveMicros, month: run.budgetMonth, recordedAt: now() });
        return { runId, status: 'cancelled', revision: run.revision + 1 };
      });
    },

    async executeAccountRun(uid: string, runId: string, raw: unknown, expectedCid?: string) {
      configured();
      const experiment = settings.accountExperiment;
      if (!experiment?.execute || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
      const accountTrial = experiment;
      id(runId);
      const body = object(raw, ['expectedRevision']), revision = revisionNumber(body.expectedRevision);
      type AccountRun = Base & { consultationId: string; manifestId: string; receiptId: string;
        selectionId: string; binding: string; inputHash: string; consentRevision: number; parentRevision: number;
        policyHash: string; providerMode: 'simulation' | 'provider'; status: string; revision: number; dispatch: string; activeReservation: boolean;
        reservedMicroUsd: number; budgetMonth: string; bucketIds: string[]; reservationDay: string; reservationMonth: string };
      type Selection = Base & { consultationId: string; manifestId: string; receiptId: string; consentRevision: number;
        policyHash: string; snapshot: import('./consultation-profile').ProfileSnapshot | null;
        choice: Parameters<typeof experiment.bind>[3]; binding: string; inputHash: string; copyHash: string | null; followup?:AccountFollowup };
      const resultRef = (idValue: string) => ref('ai_account_results', digest(['account-result-v1',idValue]));
      async function current(tx: Transaction) {
        const run = await owned<AccountRun>(tx, 'ai_account_runs', runId, uid);
        if (expectedCid && run.consultationId !== id(expectedCid)) return fail('RESOURCE_UNAVAILABLE', 404);
        const parent = await active(tx, uid, id(run.consultationId));
        const agreement = await consent(tx, uid);
        const { manifest, receipt } = await verifiedInput(tx, uid, run.consultationId, parent);
        const selection = await owned<Selection>(tx, 'ai_account_selection_copies', id(run.selectionId), uid);
        if (!receipt || parent.revision !== run.parentRevision || parent.currentManifestId !== run.manifestId ||
            parent.currentReceiptId !== run.receiptId || run.consentRevision !== agreement.revision ||
            selection.consultationId !== run.consultationId || selection.manifestId !== run.manifestId ||
            selection.receiptId !== run.receiptId || selection.consentRevision !== agreement.revision ||
            [run.policyHash,selection.policyHash].some(hash => hash !== AI_POLICY.hash) ||
            run.providerMode !== (accountTrial.mode ?? 'simulation') ||
            run.reservedMicroUsd !== reserveMicros || !/^\d{4}-(0[1-9]|1[0-2])$/.test(run.budgetMonth))
          return fail('RESOURCE_UNAVAILABLE', 404);
        await verifiedProfile(tx,uid,run.consultationId,run.manifestId,selection.snapshot ?? undefined,agreement.revision);
        const bound = await bindAccount(tx,uid,run.consultationId,parent,agreement,manifest,run.receiptId,selection.snapshot ?? undefined,selection.choice,selection.followup);
        if (run.binding !== bound.binding || selection.binding !== bound.binding ||
            run.inputHash !== bound.inputHash || selection.inputHash !== bound.inputHash ||
            selection.copyHash !== bound.copyHash) return fail('RESOURCE_UNAVAILABLE', 404);
        return { run, manifest, selection, bound };
      }
      async function reconcile() {
        return db.runTransaction(async tx => {
          const run = await owned<AccountRun>(tx, 'ai_account_runs', runId, uid);
          if (run.status === 'accepted' && run.dispatch === 'started') {
            tx.update(ref('ai_account_runs',runId), { status:'reconciling', revision:run.revision+1 });
            return { runId, status:'reconciling', revision:run.revision+1 };
          }
          return { runId, status:run.status, revision:run.revision };
        });
      }
      let started;
      try {
        started = await db.runTransaction(async tx => {
          const state = await current(tx), { run } = state;
          if (run.status !== 'accepted' || run.dispatch !== 'not_started')
            return { stop: { runId, status:run.status, revision:run.revision } };
          if (revision !== run.revision || !run.activeReservation) return fail('VERSION_CONFLICT', 409);
          await reservedBuckets(tx, uid, run as unknown as Run);
          const budget = (await tx.get(ref('ai_usage_buckets',digest(['account-provider-usd-v1',run.budgetMonth])))).data();
          if (!budget || !Number.isSafeInteger(budget.held) || budget.held < reserveMicros ||
              !Number.isSafeInteger(budget.settled) || budget.settled < 0 || budget.held+budget.settled > 20_000_000)
            return fail('DATA_UNAVAILABLE', 503);
          tx.update(ref('ai_account_runs',runId),{ dispatch:'started', revision:run.revision+1 });
          return { request:state.manifest.input.request, snapshot:state.selection.snapshot, boundInput:state.bound.input,
            serviceId:state.manifest.input.discoveryContext.serviceId ?? '' };
        });
      } catch(error) {
        if (error instanceof MentorError && error.status < 500) {
          try { await this.cancelAccountRun(uid,runId,{expectedRevision:revision}); } catch { /* retain uncertain hold */ }
        }
        throw error;
      }
      if (started.stop) return started.stop;
      let reviewed: Awaited<ReturnType<NonNullable<typeof experiment.execute>>> = null;
      try { reviewed = await experiment.execute(started.request!,started.snapshot ?? undefined,started.serviceId!,started.boundInput); }
      catch { /* started means neither refund nor automatic retry */ }
      if (!reviewed || !Number.isSafeInteger(reviewed.usage.estimateMicroUsd) ||
          reviewed.usage.estimateMicroUsd < 0 || reviewed.usage.estimateMicroUsd > reserveMicros ||
          reviewed.usage.actualChargeConfirmed !== false) return reconcile();
      try {
        const completed = await db.runTransaction(async tx => {
          const { run } = await current(tx);
          if (run.status !== 'accepted' || run.dispatch !== 'started') return { runId, status:run.status, revision:run.revision };
          if (run.revision !== revision+1 || !run.activeReservation) return fail('DATA_UNAVAILABLE', 503);
          const slots = await reservedBuckets(tx,uid,run as unknown as Run);
          const budgetRef = ref('ai_usage_buckets',digest(['account-provider-usd-v1',run.budgetMonth]));
          const budget = (await tx.get(budgetRef)).data(), target = resultRef(runId);
          const previous = await tx.get(target);
          if (previous.exists || !budget || !Number.isSafeInteger(budget.held) || budget.held < reserveMicros ||
              !Number.isSafeInteger(budget.settled) || budget.settled < 0 || budget.held+budget.settled > 20_000_000)
            return fail('DATA_UNAVAILABLE', 503);
          const value = { ...base(uid), runId, consultationId:run.consultationId, manifestId:run.manifestId,
            receiptId:run.receiptId, selectionId:run.selectionId, consentRevision:run.consentRevision,
            policyHash:AI_POLICY.hash, binding:run.binding, inputHash:run.inputHash, providerMode:run.providerMode,
            raw:reviewed!.raw, proposal:reviewed!.proposal, usage:reviewed!.usage, createdAt:now() };
          const resultDigest = digest(value);
          for (const slot of slots) tx.update(slot.reference,{active:slot.active-1});
          tx.set(budgetRef,{held:budget.held-reserveMicros,settled:budget.settled+reviewed!.usage.estimateMicroUsd});
          tx.create(target,{...value,resultDigest});
          tx.create(ref('ai_usage_entries',digest(['account-estimate-v1',runId])),{...base(uid),consultationId:run.consultationId,runId,
            action:'account_estimated_settlement',micros:reviewed!.usage.estimateMicroUsd,month:run.budgetMonth,
            actualChargeConfirmed:false,recordedAt:now()});
          tx.update(ref('ai_account_runs',runId),{status:'succeeded',revision:run.revision+1,
            activeReservation:false,resultId:target.id,resultDigest});
          return {runId,status:'succeeded',revision:run.revision+1,resultId:target.id,inputHash:run.inputHash};
        });
        if (completed.status === 'succeeded' && completed.inputHash && experiment.ack) {
          try { await experiment.ack(completed.inputHash); } catch { /* do not send the next trial */ }
        }
        return completed;
      } catch { return reconcile(); }
    },

    async readAccountResult(uid: string, cid: string) {
      configured();
      const experiment = settings.accountExperiment;
      if (!experiment || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
      id(cid);
      return db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid), agreement = await consent(tx, uid);
        if (!parent.lastAccountRunId) return { status: 'none' };
        const { manifest, receipt } = await verifiedInput(tx, uid, cid, parent);
        const run = await owned<Base & { consultationId: string; manifestId: string; receiptId: string;
          selectionId: string; consentRevision: number; parentRevision: number; policyHash: string;
          providerMode: 'simulation' | 'provider'; status: string; revision: number; dispatch: string; binding: string; inputHash: string;
          resultId?: string; resultDigest?: string }>(tx,'ai_account_runs',id(parent.lastAccountRunId),uid);
        const selection = await owned<Base & { consultationId: string; manifestId: string; receiptId: string;
          consentRevision: number; policyHash: string; snapshot: import('./consultation-profile').ProfileSnapshot | null;
          choice: Parameters<typeof experiment.bind>[3]; binding: string; inputHash: string; copyHash: string | null; followup?:AccountFollowup
        }>(tx,'ai_account_selection_copies',id(run.selectionId),uid);
        // Reading a completed historical result may use its original immutable
        // consent revision after the owner accepts the current notice again.
        // This never authorizes a new dispatch under the old consent.
        const resultConsentRevision = settings.preserveResultsAfterReconsent === true && run.status === 'succeeded' &&
          Number.isSafeInteger(run.consentRevision) && run.consentRevision > 0 && run.consentRevision <= agreement.revision
          ? run.consentRevision : agreement.revision;
        if (!receipt || run.consultationId !== cid || run.manifestId !== parent.currentManifestId ||
            run.receiptId !== parent.currentReceiptId || run.parentRevision !== parent.revision ||
            run.consentRevision !== resultConsentRevision || receipt.consentRevision !== resultConsentRevision || selection.consentRevision !== resultConsentRevision ||
            selection.consultationId !== cid || selection.manifestId !== run.manifestId || selection.receiptId !== run.receiptId ||
            run.policyHash !== AI_POLICY.hash || selection.policyHash !== AI_POLICY.hash ||
            !Number.isSafeInteger(run.revision) || !['accepted','cancelled','reconciling','succeeded'].includes(run.status))
          return fail('RESOURCE_UNAVAILABLE', 404);
        await verifiedProfile(tx,uid,cid,run.manifestId,selection.snapshot ?? undefined,resultConsentRevision);
        const historicalAgreement = resultConsentRevision === agreement.revision ? agreement : {...agreement,revision:resultConsentRevision};
        const bound = await bindAccount(tx,uid,cid,parent,historicalAgreement,manifest,run.receiptId,selection.snapshot ?? undefined,selection.choice,selection.followup);
        if (run.binding !== bound.binding || selection.binding !== bound.binding || selection.copyHash !== bound.copyHash ||
            run.inputHash !== bound.inputHash || selection.inputHash !== bound.inputHash) return fail('RESOURCE_UNAVAILABLE', 404);
        if (run.status !== 'succeeded') return { runId:parent.lastAccountRunId, status:run.status, revision:run.revision };
        if (run.dispatch !== 'started' || !run.resultId || !run.resultDigest ||
            run.resultId !== digest(['account-result-v1',parent.lastAccountRunId])) return fail('RESOURCE_UNAVAILABLE', 404);
        const result = await owned<Base & { runId: string; consultationId: string; manifestId: string; receiptId: string;
          selectionId: string; consentRevision: number; policyHash: string; binding: string; inputHash: string;
          providerMode: 'simulation' | 'provider'; proposal: import('./consultation-advice').Proposal; usage: ReturnType<typeof import('./server-account-consultation').accountUsageEstimate>;
          resultDigest: string }>(tx,'ai_account_results',id(run.resultId),uid);
        const { resultDigest, ...content } = result;
        if (result.runId !== parent.lastAccountRunId || result.consultationId !== cid || result.manifestId !== run.manifestId ||
            result.receiptId !== run.receiptId || result.selectionId !== run.selectionId ||
            result.consentRevision !== resultConsentRevision || result.policyHash !== AI_POLICY.hash ||
            result.binding !== bound.binding || result.inputHash !== bound.inputHash ||
            resultDigest !== run.resultDigest || digest(content) !== resultDigest ||
            !['simulation','provider'].includes(result.providerMode) || result.providerMode !== run.providerMode ||
            result.usage.actualChargeConfirmed !== false) return fail('RESOURCE_UNAVAILABLE', 404);
        return { runId:parent.lastAccountRunId, status:run.status, revision:run.revision,
          providerMode:result.providerMode, proposal:result.proposal, usage:result.usage, inputHash:result.inputHash };
      });
    },

    async withdrawAccountProfile(uid: string, cid: string, raw: unknown) {
      configured();
      if (!settings.accountExperiment || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
      id(cid);
      const body = object(raw,['expectedRevision']), revision = revisionNumber(body.expectedRevision);
      return db.runTransaction(async tx => {
        const parent = await active(tx,uid,cid);
        expected(parent,revision);
        const mid = id(parent.currentManifestId), target = profileRef(uid,cid,mid);
        const copy = (await tx.get(target)).data();
        if (!copy || copy.schemaVersion !== 'bd-ai-record-v1' || copy.ownerUid !== uid ||
            copy.consultationId !== cid || copy.manifestId !== mid || copy.policyHash !== AI_POLICY.hash ||
            copy.notice !== 'bd-account-profile-storage-v1' || copy.storageAccepted !== true ||
            typeof copy.revoked !== 'boolean' || copy.snapshotHash !== digest(copy.snapshot))
          return fail('RESOURCE_UNAVAILABLE',404);
        if (copy.revoked) return { status:'withdrawn' };
        tx.update(target,{revoked:true,withdrawnAt:now()});
        return { status:'withdrawn' };
      });
    },

    async create(uid: string, key: string, raw: unknown) {
      configured(); const body = parseCreate(raw), cid = randomUUID();
      return db.runTransaction(async tx => {
        await consent(tx, uid);
        const replayed = await replay(tx, uid, 'create', '', key, raw);
        if (replayed.saved) { await active(tx, uid, String(replayed.saved.result.consultationId)); return replayed.saved.result; }
        const result = { consultationId: cid, revision: 0, currentManifestId: null };
        tx.create(ref('ai_consultations', cid), { ...base(uid), ...body, revision: 0, lifecycle: 'active', currentManifestId: null, policyVersion: AI_POLICY.version, policyHash: AI_POLICY.hash, lastOwnerActionAt: now() });
        tx.create(replayed.keyRef, { ...replayed.record, result }); return result;
      });
    },
    async saveInput(uid: string, cid: string, key: string, raw: unknown) {
      configured(); id(cid);
      let accountSelection: unknown, ordinary = raw;
      if (raw && typeof raw === 'object' && Object.hasOwn(raw,'accountSelection')) {
        const envelope = object(raw, ['expectedRevision','discoveryContext','request','documents','criteria','accountSelection']);
        ({ accountSelection, ...ordinary } = envelope);
      }
      const body = parseInput(ordinary), manifestId = randomUUID();
      let selected: import('./consultation-profile').ProfileSnapshot | undefined;
      if (accountSelection !== undefined) {
        const experiment = settings.accountExperiment;
        if (!experiment || !accountEnabled()) return fail('EXECUTION_DISABLED', 403);
        const choice = object(accountSelection,['snapshot','storageAccepted','notice']);
        const storageNotice=experiment.version === '21' ? 'bd-account-preliminary-storage-v1' : 'bd-account-profile-storage-v1';
        if (choice.storageAccepted !== true || choice.notice !== storageNotice ||
            body.documents.length || body.criteria.length || body.discoveryContext.purpose !== 'consult')
          return fail('POLICY_REQUIRED', 403);
        selected = accountSnapshot(choice.snapshot);
        const prepared = experiment.prepare(body.request,selected,body.discoveryContext.serviceId,body.discoveryContext.purpose);
        if (!prepared || prepared.request !== body.request ||
            (experiment.generalInput !== true && !experiment.approvedInputs.includes(contentHash(JSON.stringify(prepared))))) return fail('EXECUTION_DISABLED', 403);
      }
      const versions = [...body.documents.map(doc => ({ ...doc, kind: 'document' })), ...body.criteria.map(doc => ({ ...doc, kind: 'criteria' }))].map(doc => ({ ...doc, id: randomUUID(), contentHash: contentHash(doc.text) }));
      const sourceVersionIds = versions.map(doc => doc.id);
      return db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid), agreement = await consent(tx, uid);
        const replayed = await replay(tx, uid, 'input', cid, key, raw);
        if (replayed.saved) {
          const prior = await owned<Manifest>(tx, 'ai_input_manifests', String(replayed.saved.result.manifestId), uid);
          if (prior.consultationId !== cid || prior.inputDigest !== replayed.saved.result.manifestDigest) return fail('RESOURCE_UNAVAILABLE', 404);
          await manifestSources(tx, uid, cid, String(replayed.saved.result.manifestId), prior);
          if (selected) await verifiedProfile(tx,uid,cid,String(replayed.saved.result.manifestId),selected,agreement.revision);
          return { ...replayed.saved.result, sourceVersionIds: prior.sourceVersionIds, normalizedInput: prior.input, normalization: 'nfc-lf-v1', currentRevision: parent.revision, isCurrent: replayed.saved.result.manifestId === parent.currentManifestId };
        }
        expected(parent, body.expectedRevision);
        const inputDigest = manifestHash({ input: body, sourceVersionIds, policyHash: AI_POLICY.hash });
        const result = { manifestId, manifestDigest: inputDigest, sourceVersionIds, revision: parent.revision + 1, normalization: 'nfc-lf-v1', normalizedInput: body };
        versions.forEach(({ id: versionId, ...doc }) => tx.create(ref('ai_input_versions', versionId), { ...base(uid), consultationId: cid, manifestId, ...doc }));
        tx.create(ref('ai_input_manifests', manifestId), { ...base(uid), consultationId: cid, input: body, inputDigest, sourceVersionIds, policyHash: AI_POLICY.hash });
        if (selected) tx.create(profileRef(uid,cid,manifestId), { ...base(uid), consultationId:cid,
          manifestId, consentRevision:agreement.revision, policyHash:AI_POLICY.hash,
          snapshot:selected, snapshotHash:digest(selected), storageAccepted:true,
          notice:settings.accountExperiment?.version === '21' ? 'bd-account-preliminary-storage-v1' : 'bd-account-profile-storage-v1', revoked:false, createdAt:now() });
        tx.update(ref('ai_consultations', cid), { currentManifestId: manifestId, currentReceiptId: null, discoveryContext: body.discoveryContext, revision: parent.revision + 1, lastOwnerActionAt: now() });
        // The replay row retains IDs only, not a second copy of personal text.
        tx.create(replayed.keyRef, { ...replayed.record, result: { manifestId, manifestDigest: inputDigest, revision: result.revision } }); return result;
      });
    },
    async confirm(uid: string, cid: string, key: string, raw: unknown, trial?: Trial) {
      configured(); id(cid); const body = object(raw, ['expectedRevision', 'manifestId', 'manifestDigest', 'requestedScope', 'acknowledgedMissingEvidence', 'transfer']);
      const receiptId = randomUUID(); id(body.manifestId); const rev = revisionNumber(body.expectedRevision);
      if (typeof body.manifestDigest !== 'string' || !/^[a-f0-9]{64}$/.test(body.manifestDigest) || typeof body.acknowledgedMissingEvidence !== 'boolean') return fail('INVALID_REQUEST');
      return db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid), agreement = await consent(tx, uid);
        const manifest = await owned<Manifest>(tx, 'ai_input_manifests', String(body.manifestId), uid);
        await manifestSources(tx, uid, cid, String(body.manifestId), manifest);
        const replayed = await replay(tx, uid, 'receipt', cid, key, raw);
        const bindingFor = (rid: string) => {
          if (body.transfer === undefined) return undefined;
          if (!settings.mockReservationAuthorized) return fail('EXECUTION_DISABLED', 403);
          return transferProof(body.transfer, trial, uid, cid, rid, String(body.manifestId),
            manifest.inputDigest, agreement.revision, manifest.input).binding;
        };
        if (replayed.saved) {
          const prior = await owned<Receipt>(tx, 'ai_confirmation_receipts', String(replayed.saved.result.receiptId), uid);
          if (prior.consultationId !== cid || prior.manifestId !== body.manifestId) return fail('RESOURCE_UNAVAILABLE', 404);
          if (prior.transferHash !== bindingFor(String(replayed.saved.result.receiptId))) return fail('POLICY_REQUIRED', 403);
          return { ...replayed.saved.result, currentRevision: parent.revision, isCurrent: parent.currentManifestId === body.manifestId && prior.consentRevision === agreement.revision };
        }
        expected(parent, rev);
        if (parent.currentManifestId !== body.manifestId || manifest.inputDigest !== body.manifestDigest) return fail('VERSION_CONFLICT', 409);
        if (body.requestedScope !== scopeFor(manifest.input.discoveryContext.purpose)) return fail('SCOPE_NOT_CONFIRMED', 422);
        const missing = manifest.input.discoveryContext.purpose === 'plan' && (!manifest.input.documents.length || !manifest.input.criteria.length);
        if (missing && body.acknowledgedMissingEvidence !== true) return fail('INPUT_NOT_READY', 422);
        const result = { receiptId, manifestId: body.manifestId, manifestDigest: body.manifestDigest, revision: parent.revision + 1 };
        const transferHash = bindingFor(receiptId);
        tx.create(ref('ai_confirmation_receipts', receiptId), { ...base(uid), ...(transferHash ? { transferHash, transfer: body.transfer } : {}), consultationId: cid, manifestId: body.manifestId, manifestDigest: body.manifestDigest, consentRevision: agreement.revision, policyHash: AI_POLICY.hash, requestedScope: body.requestedScope, acknowledgedMissingEvidence: body.acknowledgedMissingEvidence });
        tx.update(ref('ai_consultations', cid), { currentReceiptId: receiptId, revision: parent.revision + 1 });
        tx.create(replayed.keyRef, { ...replayed.record, result }); return result;
      });
    },
    async reserveMock(uid: string, cid: string, key: string, raw: unknown, trial?: Trial) {
      configured(); if (!settings.mockReservationAuthorized) return fail('EXECUTION_DISABLED', 403);
      id(cid); const body = object(raw, ['expectedRevision', 'receiptId', 'manifestDigest', 'check', 'knowledgeVersionId', 'transfer']); id(body.receiptId); const rev = revisionNumber(body.expectedRevision), runId = randomUUID();
      if (body.knowledgeVersionId !== undefined && body.check !== methodVersion) return fail('INVALID_REQUEST');
      if (body.check !== undefined && body.check !== methodVersion) return fail('INVALID_REQUEST');
      const reserved: Record<string, unknown> = await db.runTransaction(async tx => {
        const parent = await active(tx, uid, cid), agreement = await consent(tx, uid);
        const receipt = await owned<Receipt>(tx, 'ai_confirmation_receipts', String(body.receiptId), uid);
        const manifest = await owned<Manifest>(tx, 'ai_input_manifests', receipt.manifestId, uid);
        if (receipt.consultationId !== cid || manifest.consultationId !== cid) return fail('RESOURCE_UNAVAILABLE', 404);
        await manifestSources(tx, uid, cid, receipt.manifestId, manifest);
        const replayed = await replay(tx, uid, 'run', cid, key, raw);
        const proof = body.transfer === undefined ? null : transferProof(body.transfer, trial, uid, cid,
          String(body.receiptId), receipt.manifestId, manifest.inputDigest, agreement.revision, manifest.input);
        if (receipt.transferHash !== proof?.binding || digest(receipt.transfer ?? null) !== digest(body.transfer ?? null))
          return fail('POLICY_REQUIRED', 403);
        if (proof) {
          expected(parent, rev);
          if (body.check || parent.currentReceiptId !== body.receiptId || parent.currentManifestId !== receipt.manifestId ||
              receipt.manifestDigest !== body.manifestDigest || manifest.inputDigest !== receipt.manifestDigest ||
              receipt.consentRevision !== agreement.revision || receipt.policyHash !== AI_POLICY.hash ||
              receipt.acknowledgedMissingEvidence !== true || receipt.requestedScope !== 'document_review')
            return fail('VERSION_CONFLICT', 409);
        }
        const criterion = body.knowledgeVersionId === undefined ? null :
          await knowledge.requireVersion(tx, uid, manifest.input.discoveryContext.serviceId, body.knowledgeVersionId);
        if (replayed.saved) {
          const run = await owned<Run>(tx, 'ai_runs', String(replayed.saved.result.runId), uid);
          if (run.consultationId !== cid || receipt.consentRevision !== agreement.revision) return fail('RESOURCE_UNAVAILABLE', 404);
          if (proof && (run.trial?.binding !== proof.binding || run.receiptId !== body.receiptId ||
              run.manifestId !== receipt.manifestId || run.policyHash !== AI_POLICY.hash || run.providerEnabled !== false))
            return fail('RESOURCE_UNAVAILABLE', 404);
          return { ...replayed.saved.result, status: run.status, revision: run.revision,
            ...(proof && run.status === 'succeeded' ? { review: run.review } : {}) };
        }
        expected(parent, rev);
        if (parent.currentManifestId !== receipt.manifestId || receipt.manifestDigest !== body.manifestDigest || manifest.inputDigest !== receipt.manifestDigest) return fail('VERSION_CONFLICT', 409);
        if (receipt.consentRevision !== agreement.revision || receipt.policyHash !== AI_POLICY.hash || manifest.policyHash !== AI_POLICY.hash) return fail('POLICY_REQUIRED', 403);
        if (receipt.requestedScope !== scopeFor(manifest.input.discoveryContext.purpose)) return fail('SCOPE_NOT_CONFIRMED', 422);
        if (manifest.input.discoveryContext.purpose === 'plan' && (!manifest.input.documents.length || !manifest.input.criteria.length) && receipt.acknowledgedMissingEvidence !== true) return fail('INPUT_NOT_READY', 422);
        if (body.check && (parent.currentReceiptId !== body.receiptId || parent.lastCheck?.manifestId === receipt.manifestId)) return fail('VERSION_CONFLICT', 409);
        const stamp = now();
        const { day, month } = (settings.periods ?? ownerQuotaPeriods)(stamp);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}$/.test(month) || !day.startsWith(month)) return fail('POLICY_REQUIRED', 403);
        const bucketRefs = quotaIds(uid, day, month).map(key => ref('ai_usage_buckets', key));
        const buckets = await Promise.all(bucketRefs.map(async reference => (await tx.get(reference)).data() as Bucket | undefined));
        if (buckets.some(b => b && (!Number.isSafeInteger(b.count) || !Number.isSafeInteger(b.active) || b.count < 0 || b.active < 0))) return fail('DATA_UNAVAILABLE', 503);
        if ((buckets[0]?.count ?? 0) >= 5 || (buckets[1]?.count ?? 0) >= 50 || (buckets[2]?.active ?? 0) >= 1 || (buckets[3]?.active ?? 0) >= 2) return fail('LIMIT_REACHED', 429);
        if (body.check === methodVersion) {
          const report = checkSources(manifest.input, manifest.sourceVersionIds);
          const resultId = randomUUID(), manifestId = receipt.manifestId;
          const previousId = parent.lastCheck?.consentRevision === agreement.revision ? parent.lastCheck.resultId : null;
          const result = { ...base(uid), consultationId: cid, runId, manifestId, previousId, report,
            accessDependencies: criterion ? [criterion.versionId] : [], validationState: 'validated', policyHash: AI_POLICY.hash, createdAt: now() };
          const summary = { runId, resultId, status: 'succeeded', mode: 'mock', settlement: 'not_billable', revision: 0 };
          // Synchronous local check: reserve and finish atomically. No outstanding slot or provider charge.
          bucketRefs.slice(0, 2).forEach((reference, index) => tx.set(reference, { count: (buckets[index]?.count ?? 0) + 1, active: buckets[index]?.active ?? 0 }));
          tx.create(ref('ai_results', resultId), result);
          tx.create(ref('ai_runs', runId), { ...base(uid), ...summary, consultationId: cid, receiptId: body.receiptId, manifestId,
            ...(criterion ? { knowledgeHash: criterion.hash } : {}),
            dispatch: 'not_started', providerEnabled: false, policyHash: AI_POLICY.hash, method: methodVersion, resultDigest: digest(result), activeReservation: false });
          tx.update(ref('ai_consultations', cid), { lastCheck: { resultId, manifestId, receiptId: body.receiptId, consentRevision: agreement.revision }, lastOwnerActionAt: now() });
          tx.create(replayed.keyRef, { ...replayed.record, result: summary });
          return summary;
        }
        const hold = proof && { ...proof, month: new Date(stamp).toISOString().slice(0, 7), micros: reserveMicros };
        if (hold) {
          const entry = ref('ai_usage_entries', digest(['ir-reserve', body.receiptId]));
          if ((await tx.get(entry)).exists) return fail('VERSION_CONFLICT', 409);
          await virtualBudget(db, tx, hold, 'reserve');
          tx.create(entry, { ...base(uid), ...hold, consultationId:cid, runId, action: 'mock_reserve', recordedAt: stamp });
        }
        const result = { runId, status: 'accepted', mode: 'mock', settlement: 'not_billable', revision: 0 };
        bucketRefs.forEach((reference, index) => tx.set(reference, { count: (buckets[index]?.count ?? 0) + 1, active: (buckets[index]?.active ?? 0) + 1 }));
        tx.create(ref('ai_runs', runId), { ...base(uid), ...(hold ? { trial: hold } : {}), consultationId: cid, receiptId: body.receiptId, manifestId: receipt.manifestId, ...result, dispatch: 'not_started', providerEnabled: false, policyHash: AI_POLICY.hash, bucketIds: bucketRefs.map(reference => reference.id), reservationDay: day, reservationMonth: month, activeReservation: true });
        tx.update(ref('ai_consultations', cid), { lastMockRunId: runId, lastOwnerActionAt: now() });
        tx.create(replayed.keyRef, { ...replayed.record, result }); return result;
      });
      if (body.transfer !== undefined && trial && reserved.runId === runId) {
        try {
          return await runTrial(uid, cid, runId, rev, body.transfer, trial);
        } catch (error) {
          // Only an explicit refusal can release a verified, undispatched hold.
          // The stored dispatch marker wins over local timeout/error state.
          await stopRun(uid, runId, null, error instanceof MentorError && error.status < 500);
          throw error;
        }
      }
      return reserved;
    },
    async cancelMock(uid: string, runId: string, raw: unknown) {
      configured(); id(runId); const body = object(raw, ['expectedRevision']), expectedRevision = revisionNumber(body.expectedRevision);
      return (await stopRun(uid, runId, expectedRevision)) ?? fail('DATA_UNAVAILABLE', 503);
    },
    async getRun(uid: string, runId: string) {
      configured(); id(runId);
      return db.runTransaction(async tx => {
        const run = await owned<Run>(tx, 'ai_runs', runId, uid); await active(tx, uid, run.consultationId);
        if (run.mode !== 'mock' || !Number.isSafeInteger(run.revision) || run.revision < 0 || !['accepted', 'cancelled', 'reconciling', 'succeeded'].includes(run.status)) return fail('DATA_UNAVAILABLE', 503);
        return { runId, status: run.status, revision: run.revision, mode: run.mode, settlement: run.settlement };
      });
    },
  };
}
