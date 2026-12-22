import { randomUUID, timingSafeEqual } from 'node:crypto';
import { LIMITS } from './draft';
import { AI_POLICY, MentorError, fail } from './server-input';
import type { mentorWorkflow } from './server-workflow';
import type { accountDeletionWorker } from './server-account-deletion';
import { developmentOrigin } from './development-origin';

export type Identity = { uid: string; csrfToken: string };
import type { Trial } from './server-ir-trial';
type Dependencies = { irTrial?: Trial; identity: () => Promise<Identity | null>; service?: ReturnType<typeof mentorWorkflow>;deletion?:ReturnType<typeof accountDeletionWorker>; localDevelopment?: { notice: { version: string; text: string }; accountAvailable?: boolean }; storageContext?: { mode:'beta'|'production';notice:{version:string;text:string};aiAvailable?:boolean;deletionAvailable?:boolean } };
const reply = (requestId: string, data: unknown, status = 200) => Response.json({ schemaVersion: 'bd-ai-api-v1', requestId, mode: 'disabled', ...data as object }, { status, headers: { 'Cache-Control': 'no-store', 'Vary': 'Cookie', 'X-Content-Type-Options': 'nosniff' } });
const messages: Record<string, string> = {
  INVALID_CURSOR: '목록을 처음부터 다시 불러와 주세요.',
  CHECK_INPUT_REQUIRED: '한 자료에 항목별 수치와 단위를 한 줄씩 적어 주세요. 누락·중복되거나 여러 자료로 나뉜 값은 계산하지 않습니다.',
  EVIDENCE_INVALID: '저장한 원문과 근거가 일치하지 않아 결과를 표시하지 않습니다.',
  OUTPUT_INVALID: '검토 결과 형식을 확인할 수 없습니다.',
  AUTH_REQUIRED: '로그인이 필요합니다.', EXECUTION_DISABLED: '상담 실행과 서버 저장이 아직 연결되지 않았습니다.',
  ORIGIN_REJECTED: '현재 서비스에서 다시 요청해 주세요.', CSRF_REJECTED: '연결 상태를 다시 확인한 뒤 요청해 주세요.',
  INVALID_REQUEST: '입력 형식을 확인해 주세요.', INPUT_TOO_LARGE: '입력 크기를 줄여 주세요. 작성 내용은 유지됩니다.',
  RESOURCE_UNAVAILABLE: '접근할 수 있는 자료를 확인할 수 없습니다.', POLICY_REQUIRED: '필요한 동의 또는 실행 기준을 확인할 수 없습니다.',
  VERSION_CONFLICT: '입력이 변경되었습니다. 최신 내용을 확인해 주세요.', REQUEST_KEY_CONFLICT: '이전 요청과 내용이 다릅니다. 요청 상태를 먼저 확인해 주세요.',
  REQUEST_KEY_EXPIRED: '요청의 유효기간이 지났습니다. 현재 상태를 확인해 주세요.', LIMIT_REACHED: '현재 사용할 수 있는 횟수 또는 동시 실행 한도에 도달했습니다.',
  INPUT_NOT_READY: '부족한 자료와 검토 범위를 확인해 주세요.', SCOPE_NOT_CONFIRMED: '요청한 검토 범위를 확인해 주세요.', DATA_UNAVAILABLE: '요청 상태를 확인할 수 없습니다. 새 실행을 만들지 말고 다시 확인해 주세요.',
  DELETION_PENDING: '진행 중이거나 정산이 확인되지 않은 상담이 있습니다. 처리 상태를 먼저 확인해 주세요.',
};
function errorReply(requestId: string, error: unknown) {
  const known = error instanceof MentorError;
  const code = known && Object.hasOwn(messages, error.code) ? error.code : 'DATA_UNAVAILABLE';
  return reply(requestId, { error: { code, message: messages[code], retryAction: code === 'AUTH_REQUIRED' ? 'reauthenticate' : code === 'DATA_UNAVAILABLE' ? 'check_existing_request' : 'review_input' } }, known ? error.status : 503);
}

export async function consultationList(request: Request, deps: Dependencies) {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    if (!deps.service || (!deps.localDevelopment && !deps.storageContext)) return fail('EXECUTION_DISABLED', 403);
    const params = new URL(request.url).searchParams;
    for (const name of params.keys()) {
      if ((name !== 'cursor' && name !== 'limit') || params.getAll(name).length !== 1) return fail('INVALID_REQUEST');
    }
    const size = params.get('limit');
    if (size !== null && !/^(?:[1-9]|[1-4]\d|50)$/.test(size)) return fail('INVALID_REQUEST');
    const data = await deps.service.listConsultations(identity.uid, {
      limit: size === null ? 20 : Number(size), cursor: params.get('cursor') ?? undefined,
    });
    return reply(requestId, { mode: deps.storageContext?'storage':'mock', data });
  } catch (error) { return errorReply(requestId, error); }
}
export async function capabilities(deps: Dependencies) {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    if (deps.service && deps.localDevelopment) return reply(requestId, { mode: 'mock', data: { actions: { create: true, storage: true, execute: false, publish: false }, localDevelopment: true, notice: deps.localDevelopment.notice, consent: await deps.service.consentStatus(identity.uid), limits: LIMITS, policyVersion: AI_POLICY.version, csrfToken: identity.csrfToken } });
    if (deps.service && deps.storageContext) return reply(requestId, { mode:'storage', data: { actions:{create:true,storage:true,execute:deps.storageContext.aiAvailable===true,publish:false},notice:deps.storageContext.notice,consent:await deps.service.consentStatus(identity.uid),limits:LIMITS,policyVersion:AI_POLICY.version,csrfToken:identity.csrfToken } });
    return reply(requestId, { data: { actions: { create: false, storage: false, execute: false, publish: false }, reasonCodes: ['EXECUTION_DISABLED'], limits: LIMITS, policyVersion: AI_POLICY.version, csrfToken: identity.csrfToken } });
  } catch (error) { return errorReply(requestId, error); }
}
async function readJson(request: Request) {
  const reader = request.body?.getReader(); if (!reader) return fail('INVALID_REQUEST');
  let size = 0; const chunks: Uint8Array[] = [];
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > LIMITS.bytes) { await reader.cancel(); return fail('INPUT_TOO_LARGE', 413); } chunks.push(value); }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch (error) { if (error instanceof MentorError) throw error; return fail('INVALID_REQUEST'); }
  finally { reader.releaseLock(); }
}
export async function mutation(request: Request, segments: readonly string[], deps: Dependencies, operation: 'consultation' | 'consent' | 'key' | 'cancel' | 'knowledge' = 'consultation') {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    const origin = deps.localDevelopment ? developmentOrigin(request) : deps.storageContext ? (deps.storageContext.mode==='beta'?'https://bizdive-closed-beta.vercel.app':'https://www.bizdive.kr') : new URL(request.url).origin;
    if (!origin || request.headers.get('origin') !== origin) return fail('ORIGIN_REJECTED', 403);
    const csrf = request.headers.get('x-csrf-token') ?? '';
    if (!/^[a-f0-9]{64}$/.test(csrf) || !/^[a-f0-9]{64}$/.test(identity.csrfToken) || !timingSafeEqual(Buffer.from(csrf, 'hex'), Buffer.from(identity.csrfToken, 'hex'))) return fail('CSRF_REJECTED', 403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail('INVALID_REQUEST', 415);
    // Production never supplies a service. The optional local service requires
    // development + demo project + both loopback emulators, not a client flag.
    if (!deps.service) return fail('EXECUTION_DISABLED', 403);
    const key = request.headers.get('idempotency-key') ?? '', body = await readJson(request);
    if(deps.storageContext){
      const ai=deps.storageContext.aiAvailable===true;
      const allowed=operation==='consent'||(operation==='key'&&!!body&&typeof body==='object'&&(ai?['create','input','receipt','run']:['create','input']).includes(String((body as Record<string,unknown>).operation)))||
        (operation==='consultation'&&(segments.length===0||(segments.length===2&&segments[1]==='inputs')||
          (ai&&((segments.length===2&&['receipts','account-selections','account-runs','account-profile-withdraw'].includes(segments[1]))||
            (segments.length===4&&segments[1]==='account-runs'&&['execute','cancel'].includes(segments[3]))))||
          (deps.storageContext.deletionAvailable===true&&segments[1]==='deletion'&&(segments.length===2||(segments.length===3&&segments[2]==='step')))));
      if(!allowed)return fail('EXECUTION_DISABLED',403);
    }
    if (operation === 'consultation' && segments.length === 2 && segments[1] === 'deletion') {
      if (!deps.localDevelopment && !deps.storageContext?.deletionAvailable) return fail('EXECUTION_DISABLED', 403);
      return reply(requestId, { mode: deps.storageContext?'storage':'mock', data: await deps.service.requestDeletion(identity.uid, segments[0], body) }, 202);
    }
    if(operation==='consultation' && segments.length===3 && segments[1]==='deletion' && segments[2]==='step'){
      if(!deps.storageContext?.deletionAvailable || !deps.deletion) return fail('EXECUTION_DISABLED',403);
      if(!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length!==0)return fail('INVALID_REQUEST');
      return reply(requestId,{mode:'storage',data:await deps.deletion.step(identity.uid,segments[0])},202);
    }
    if (operation === 'consultation' && (deps.localDevelopment?.accountAvailable || deps.storageContext?.aiAvailable) && segments.length >= 2 && segments[1].startsWith('account-')) {
      let data: Record<string, unknown>;
      if (segments.length === 2 && segments[1] === 'account-selections')
        data = await deps.service.prepareAccountSelection(identity.uid, segments[0], key, body);
      else if (segments.length === 2 && segments[1] === 'account-profile-withdraw')
        data = await deps.service.withdrawAccountProfile(identity.uid, segments[0], body);
      else if (segments.length === 2 && segments[1] === 'account-runs')
        data = await deps.service.reserveAccountRun(identity.uid, segments[0], key, body);
      else if (segments.length === 4 && segments[1] === 'account-runs' && segments[3] === 'execute')
        data = await deps.service.executeAccountRun(identity.uid, segments[2], body, segments[0]);
      else if (segments.length === 4 && segments[1] === 'account-runs' && segments[3] === 'cancel')
        data = await deps.service.cancelAccountRun(identity.uid, segments[2], body, segments[0]);
      else return fail('RESOURCE_UNAVAILABLE', 404);
      return reply(requestId, { mode: deps.storageContext?'storage-account-ai':'local-account-ai', data }, data.status === 'accepted' || data.status === 'reconciling' ? 202 : 200);
    }
    let result: Record<string, unknown>;
    if (operation === 'knowledge') {
      if (!deps.localDevelopment) return fail('EXECUTION_DISABLED', 403);
      await deps.service.knowledge.change(identity.uid, key, segments, body);
      result = await deps.service.knowledge.list(identity.uid);
    } else if (operation === 'consent') result = await deps.service.recordConsent(identity.uid, body);
    else if (operation === 'key') result = await deps.service.issueKey(identity.uid, body);
    else if (operation === 'cancel' && segments.length === 1) result = await deps.service.cancelMock(identity.uid, segments[0], body);
    else if (!segments.length) result = await deps.service.create(identity.uid, key, body);
    else if (segments.length === 2 && segments[1] === 'inputs') result = await deps.service.saveInput(identity.uid, segments[0], key, body);
    else if (segments.length === 2 && segments[1] === 'receipts') result = await deps.service.confirm(identity.uid, segments[0], key, body, deps.localDevelopment ? deps.irTrial : undefined);
    else if (segments.length === 2 && segments[1] === 'runs') result = await deps.service.reserveMock(identity.uid, segments[0], key, body, deps.localDevelopment ? deps.irTrial : undefined);
    else return fail('RESOURCE_UNAVAILABLE', 404);
    // Local storage/contract verification only, never an AI result.
    return reply(requestId, { mode: deps.storageContext?'storage':'mock', data: result }, result.status === 'accepted' || result.status === 'reconciling' ? 202 : 200);
  } catch (error) { return errorReply(requestId, error); }
}
export async function runStatus(runId: string, deps: Dependencies) {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    if (!deps.service || !deps.localDevelopment) return fail('EXECUTION_DISABLED', 403);
    return reply(requestId, { mode: 'mock', data: await deps.service.getRun(identity.uid, runId) });
  } catch (error) { return errorReply(requestId, error); }
}
export async function consultationInput(cid: string, deps: Dependencies) {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    if (!deps.service) return fail('EXECUTION_DISABLED', 403);
    return reply(requestId, { mode: deps.storageContext?'storage':'mock', data: await deps.service.readInput(identity.uid, cid, !!deps.storageContext) });
  } catch (error) { return errorReply(requestId, error); }
}

export async function accountResult(cid: string, deps: Dependencies) {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    if (!deps.service || (!deps.localDevelopment?.accountAvailable && !deps.storageContext)) return fail('EXECUTION_DISABLED', 403);
    return reply(requestId, { mode: deps.storageContext?'storage-account-ai':'local-account-ai', data: await deps.service.readAccountResult(identity.uid, cid) });
  } catch (error) { return errorReply(requestId, error); }
}

export async function deletionStatus(cid:string,deps:Dependencies){
  const requestId=randomUUID();
  try{
    const identity=await deps.identity();if(!identity)return fail('AUTH_REQUIRED',401);
    if(!deps.storageContext?.deletionAvailable || !deps.deletion)return fail('EXECUTION_DISABLED',403);
    return reply(requestId,{mode:'storage',data:await deps.deletion.status(identity.uid,cid)});
  }catch(error){return errorReply(requestId,error)}
}

export async function reviewResult(resultId: string, deps: Dependencies, source: string | null = null) {
  const requestId = randomUUID();
  try {
    const identity = await deps.identity(); if (!identity) return fail('AUTH_REQUIRED', 401);
    if (!deps.service || (!deps.localDevelopment && deps.storageContext?.mode !== 'beta')) return fail('EXECUTION_DISABLED', 403);
    const data = source === null ? await deps.service.readResult(identity.uid, resultId) : await deps.service.resultSource(identity.uid, resultId, source);
    return reply(requestId, { mode: 'mock', data });
  } catch (error) { return errorReply(requestId, error); }
}
