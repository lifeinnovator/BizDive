import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { AI_POLICY, contentHash, digest, fail, MentorError, object, operationKeys, revisionNumber } from './server-input';

// Local-only catalog. Never accept an operator's rights assertion, scope or a private document as content.
const kid = 'ir-stages';
const scope = 'demo-ir';
const sample = {
  title: 'IR 고객 실적 구분', source: 'BizDive 자체 합성 자료 · IR-01',
  kind: 'synthetic-author-created-material', rights: '로컬 합성 시험 전용', scope, service: 'ir',
  quote: '협의 중인 고객은 계약 건수에서 제외합니다. 계약은 체결 기록으로, 수금은 입금 기록으로 각각 확인합니다.',
  policyHash: AI_POLICY.hash,
};
type Action = 'draft' | 'review' | 'publish' | 'withdraw';
type State = 'draft' | 'reviewed' | 'published' | 'withdrawn';
type Grant = { uid: string; role: string; scope: string; permissions: string[]; expiresAt: number };
type Stamp = { actor: string; at: number };
type Version = {
  content: typeof sample & { number: number; expiresAt: number; parent: string | null };
  hash: string; state: State; created: Stamp; reviewed?: Stamp; published?: Stamp; withdrawn?: Stamp;
};
type Registry = { revision: number; versions: string[] };
export class KnowledgeUnavailable extends MentorError {
  constructor() { super('RESOURCE_UNAVAILABLE', 404); }
}
function denied(): never { throw new KnowledgeUnavailable(); }
export function knowledgeDesk(db: Firestore, keys: ReturnType<typeof operationKeys>, now: () => number, enabled: boolean) {
  const registry = db.collection('ai_knowledge').doc(kid);
  const ref = (vid: string) => db.collection('ai_knowledge_versions').doc(vid);
  async function grant(tx: Transaction, uid: string) {
    if (!enabled) return null;
    const data = (await tx.get(db.collection('ai_local_knowledge_grants').doc(digest(['grant', uid])))).data() as Grant | undefined;
    return data?.uid === uid && data.scope === scope && Array.isArray(data.permissions) &&
      Number.isSafeInteger(data.expiresAt) && data.expiresAt > now() ? data : null;
  }
  async function operator(tx: Transaction, uid: string) {
    const g = await grant(tx, uid);
    if (!g || !['super_admin', 'service_operator'].includes(g.role) || !g.permissions.includes('read')) return denied();
    return g;
  }
  async function index(tx: Transaction): Promise<Registry> {
    const data = (await tx.get(registry)).data();
    if (!data) return { revision: 0, versions: [] };
    if (!Array.isArray(data.versions) || !Number.isSafeInteger(data.revision) || data.versions.length > 20 ||
        data.versions.some((v, i) => v !== kid + '-' + (i + 1))) return denied();
    return { revision: data.revision, versions: data.versions };
  }
  async function version(tx: Transaction, vid: string, list: Registry) {
    const position = list.versions.indexOf(vid);
    if (position < 0) return denied();
    const row = (await tx.get(ref(vid))).data() as Version | undefined;
    if (!row?.content || !Number.isSafeInteger(row.content.expiresAt) || !Number.isSafeInteger(row.created?.at) ||
        row.content.expiresAt !== row.created.at + 30 * 86400000 ||
        row.hash !== digest({ ...sample, number: position + 1, expiresAt: row.content.expiresAt, parent: list.versions[position - 1] ?? null }) ||
        digest(row.content) !== row.hash) return denied();
    const stage = ['draft', 'reviewed', 'published', 'withdrawn'].indexOf(row.state);
    let last = row.created.at;
    if (stage < 0 || !row.created.actor) return denied();
    for (const [i, mark] of [row.reviewed, row.published, row.withdrawn].entries()) {
      if (i >= stage) { if (mark !== undefined) return denied(); continue; }
      if (!mark?.actor || !Number.isSafeInteger(mark.at) || mark.at < last || (i < 2 && mark.at >= row.content.expiresAt)) return denied();
      last = mark.at;
    }
    return row;
  }
  const usable = (row: Version) => row.state === 'published' && row.content.expiresAt > now();
  // This synthetic criterion is a single paragraph. Cite the complete immutable UTF-16 range.
  const cite = (vid: string, row: Version) => ({ versionId: vid, hash: row.hash, ...row.content,
    sourceVersionId: vid, start: 0, end: row.content.quote.length, contentHash: contentHash(row.content.quote) });
  return {
    async list(uid: string) {
      return db.runTransaction(async tx => {
        const g = await operator(tx, uid), list = await index(tx);
        const versions = await Promise.all(list.versions.map(async vid => {
          const row = await version(tx, vid, list);
          return { ...cite(vid, row), state: row.state, expired: now() >= row.content.expiresAt };
        }));
        return { revision: list.revision, versions, sample, permissions: g.permissions, key: keys.issue(uid, 'knowledge', kid, now()) };
      });
    },
    async change(uid: string, key: string, path: readonly string[], raw: unknown) {
      const body = object(raw, ['expectedRevision']);
      const expected = revisionNumber(body.expectedRevision);
      const action = (path.length === 2 ? 'draft' : path[3]) as Action;
      if (path[0] !== kid || path[1] !== 'versions' || !(path.length === 2 ||
          (path.length === 4 && ['review','publish','withdraw'].includes(path[3])))) return denied();
      return db.runTransaction(async tx => {
        const g = await operator(tx, uid);
        if (!g.permissions.includes(action)) return denied();
        const stamp = { actor: uid, at: now() };
        const expiresAt = keys.verify(key, uid, 'knowledge', kid, stamp.at);
        const list = await index(tx);
        const event = db.collection('ai_request_keys').doc(digest(['knowledge', uid, key]));
        const prior = (await tx.get(event)).data(), requestDigest = digest([path, expected]);
        if (prior && prior.requestDigest !== requestDigest) return fail('REQUEST_KEY_CONFLICT', 409);
        if (!prior && expected !== list.revision) return fail('VERSION_CONFLICT', 409);
        const vid = prior?.vid ?? (action === 'draft' ? kid + '-' + (list.versions.length + 1) : path[2]);
        if (prior) return { revision: list.revision, versionId: vid, state: (await version(tx, vid, list)).state };
        let state: State;
        if (action === 'draft') {
          if (list.versions.length >= 20) return fail('LIMIT_REACHED', 429);
          const content = { ...sample, parent: list.versions.at(-1) ?? null, number: list.versions.length + 1,
            expiresAt: stamp.at + 30 * 86400000 }; // Synthetic fixture lifetime only.
          state = 'draft';
          tx.create(ref(vid), { content, hash: digest(content), state, created: stamp });
          list.versions.push(vid);
        } else {
          const row = await version(tx, vid, list);
          const transitions = { review: ['draft','reviewed'], publish: ['reviewed','published'], withdraw: ['published','withdrawn'] } as const;
          const [from, to] = transitions[action];
          if (row.state !== from || (action !== 'withdraw' && row.content.expiresAt <= now())) return fail('VERSION_CONFLICT', 409);
          state = to;
          tx.update(ref(vid), { state, [state]: stamp });
        }
        const revision = list.revision + 1;
        tx.set(registry, { revision, versions: list.versions });
        tx.create(event, { ...stamp, action, requestDigest, expiresAt, revision, vid });
        return { revision, versionId: vid, state };
      });
    },
    async available(tx: Transaction, uid: string) {
      const g = await grant(tx, uid);
      if (!g?.permissions.includes('use')) return null;
      const list = await index(tx);
      for (const vid of [...list.versions].reverse()) {
        const row = await version(tx, vid, list);
        if (usable(row)) return { versionId: vid, title: sample.title, number: row.content.number };
      }
      return null;
    },
    async requireVersion(tx: Transaction, uid: string, service: string | null, vid: unknown) {
      if (service !== sample.service || typeof vid !== 'string' || !(await grant(tx, uid))?.permissions.includes('use')) return denied();
      const row = await version(tx, vid, await index(tx));
      if (!usable(row)) return denied();
      return cite(vid, row);
    },
  };
}
