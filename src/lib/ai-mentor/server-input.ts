import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { LIMITS, SERVICES, type Field, type Purpose } from './draft';

export const AI_POLICY = { version: 'bd-beta-policy-v1', hash: '3af5a763f84bb39528bc1c159383084e973559b824778fd25eec007552f4f045' } as const;
export class MentorError extends Error {
  constructor(public readonly code: string, public readonly status = 400) { super(code); }
}
export const fail = (code: string, status = 400): never => { throw new MentorError(code, status); };
export const row = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
export function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!row(value) || Object.keys(value).some(key => !allowed.includes(key))) return fail('INVALID_REQUEST');
  return value;
}
export function text(value: unknown, maximum: number): string {
  if (typeof value !== 'string' || !value.trim()) return fail('INVALID_REQUEST');
  if (value.length > maximum) return fail('INPUT_TOO_LARGE', 413);
  return value;
}
export function revisionNumber(value: unknown): number {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : fail('INVALID_REQUEST');
}
export const id = (value: unknown): string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : fail('INVALID_REQUEST');
export function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (row(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return fail('INVALID_REQUEST');
}
export const digest = (value: unknown) => createHash('sha256').update(canonical(value), 'utf8').digest('hex');
export const contentHash = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
export const normalize = (value: string) => value.replace(/\r\n?/g, '\n').normalize('NFC');

export function discovery(value: unknown) {
  const v = object(value, ['field', 'serviceId', 'purpose']);
  if (!['consult', 'plan', 'viability'].includes(String(v.purpose)) || ![null, 'consulting', 'mentoring'].includes(v.field as Field | null)) return fail('INVALID_REQUEST');
  if (v.serviceId !== null && !SERVICES.some(s => s.id === v.serviceId && s.field === v.field && s.purpose === v.purpose)) return fail('INVALID_REQUEST');
  return { field: v.field as Field | null, serviceId: v.serviceId as string | null, purpose: v.purpose as Purpose };
}

export function parseCreate(value: unknown) {
  const v = object(value, ['discoveryContext', 'title']);
  return { discoveryContext: discovery(v.discoveryContext), title: v.title === undefined ? null : normalize(text(v.title, 120)) };
}
export function parseInput(value: unknown) {
  const v = object(value, ['expectedRevision', 'discoveryContext', 'request', 'documents', 'criteria']);
  if (!Array.isArray(v.documents) || !Array.isArray(v.criteria)) return fail('INVALID_REQUEST');
  if (v.documents.length > LIMITS.documents || v.criteria.length > 1) return fail('INPUT_TOO_LARGE', 413);
  const documents = v.documents.map(raw => { const doc = object(raw, ['title', 'text']); return { title: normalize(text(doc.title, 120)), text: normalize(text(doc.text, LIMITS.document)) }; });
  const criteria = v.criteria.map(raw => { const doc = object(raw, ['title', 'text', 'source']); return { title: normalize(text(doc.title, 120)), text: normalize(text(doc.text, LIMITS.criteria)), source: normalize(text(doc.source, 500)) }; });
  const request = normalize(text(v.request, LIMITS.request));
  const total = request.length + [...documents, ...criteria].reduce((sum, doc) => sum + doc.text.length, 0);
  if (total > LIMITS.total || documents.some(doc => doc.text.length > LIMITS.document) || criteria.some(doc => doc.text.length > LIMITS.criteria) || request.length > LIMITS.request) return fail('INPUT_TOO_LARGE', 413);
  const result = { expectedRevision: revisionNumber(v.expectedRevision), discoveryContext: discovery(v.discoveryContext), request, documents, criteria };
  if (Buffer.byteLength(canonical(value), 'utf8') > LIMITS.bytes) return fail('INPUT_TOO_LARGE', 413);
  return result;
}
export const scopeFor = (purpose: Purpose) => purpose === 'plan' ? 'document_review' : purpose === 'viability' ? 'scenario_review' : 'business_context';
export function ownerQuotaPeriods(stamp: number) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(stamp);
  const value = (name: string) => parts.find(part => part.type === name)!.value;
  const month = `${value('year')}-${value('month')}`;
  return { day: `${month}-${value('day')}`, month };
}

// Keys are signed by the server and bound to owner/action/parent. Expiry remains
// checkable even after the stored replay row has been removed. No issuer is public yet.
const KEY_LIFETIME = 7 * 86400000;
export function operationKeys(secret: string) {
  if (Buffer.byteLength(secret, 'utf8') < 32) return fail('POLICY_REQUIRED', 403);
  const sign = (owner: string, action: string, parent: string, prefix: string) => createHmac('sha256', secret).update(canonical([owner, action, parent, prefix])).digest('hex');
  return {
    issue(owner: string, action: string, parent: string, now: number) {
      const prefix = `v1.${now}.${randomUUID()}`;
      return `${prefix}.${sign(owner, action, parent, prefix)}`;
    },
    verify(key: string, owner: string, action: string, parent: string, now: number) {
      const match = /^v1\.(\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(key);
      if (!match) return fail('INVALID_REQUEST');
      const issued = Number(match[1]), expected = sign(owner, action, parent, key.slice(0, key.lastIndexOf('.')));
      if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(match[3], 'hex'))) return fail('INVALID_REQUEST');
      if (issued > now || now - issued >= KEY_LIFETIME) return fail('REQUEST_KEY_EXPIRED', 409);
      return issued + KEY_LIFETIME;
    },
  };
}
