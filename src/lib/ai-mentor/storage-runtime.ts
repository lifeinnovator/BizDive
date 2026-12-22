import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { digest } from './server-input';
import { mentorWorkflow } from './server-workflow';
import { betaExecutionMode, storageTarget } from './storage-target';
import { productionAccountExperiment, productionAccountReader } from './server-production-account';
import { accountDeletionWorker } from './server-account-deletion';

// Activation and marker provisioning are separate from deployment. AI is a
// separate server-only opt-in and never enables the local mock reservation.
export const STORAGE_NOTICE={version:'bd-mentor-storage-v1',text:'상담 요청과 선택한 자료를 이 계정에 저장합니다. 현재 이 경로에서는 AI 제공자에게 전송하거나 상담을 실행하지 않습니다. 직접 사용 권한이 있는 자료만 입력해 주세요.'};
export const AI_STORAGE_NOTICE={version:'bd-mentor-storage-ai-v1',text:'상담 요청과 선택한 자료를 이 계정에 저장합니다. AI 상담은 전송 범위를 확인하고 별도로 동의할 때만 OpenAI에 전송하며 사용량이 발생합니다. 직접 사용 권한이 있는 자료만 입력해 주세요.'};
export function storageKeyProof(projectId:string,key:string) {
  if(!projectId||Buffer.byteLength(key,'utf8')<32)throw Error('DISABLED');
  return createHmac('sha256',key).update(JSON.stringify(['bd-mentor-storage-key-v1',projectId])).digest('hex');
}
function betaApprovedInputs(raw:string|undefined) {
  try {
    const value:unknown=JSON.parse(raw ?? '');
    if (!Array.isArray(value) || value.length!==2 || value.some(item=>typeof item!=='string'||!/^[a-f0-9]{64}$/.test(item)) || new Set(value).size!==2) return null;
    return value as string[];
  } catch { return null; }
}
export async function verifiedStorageRuntime(host:string,env:NodeJS.ProcessEnv=process.env) {
  const target=storageTarget(env,host),secret=env.BIZDIVE_MENTOR_STORAGE_SECRET;
  if(!target||!secret||Buffer.byteLength(secret,'utf8')<32)return null;
  const {adminAuth}=await import('@/lib/firebase-server');if(!adminAuth)return null;
  const base=getApp(),credential=base.options.credential;if(!credential)return null;
  const credentialProject=(credential as {projectId?:unknown}).projectId;
  // The shared Firebase initializer supplies a certificate without an explicit
  // projectId. In that case require the server certificate and active credential
  // to independently identify this same beta project.
  let project = base.options.projectId;
  if (project === undefined) {
    try { project = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_KEY ?? '').project_id; }
    catch { return null; }
  }
  if(project!==target.projectId || credentialProject!==target.projectId)return null;
  const name=`bizdive-mentor-${target.mode}`,app=getApps().find(item=>item.name===name)??initializeApp({projectId:target.projectId,credential,...(base.options.serviceAccountId?{serviceAccountId:base.options.serviceAccountId}:{})},name);
  if(app.options.projectId!==target.projectId || (target.mode==='beta' &&
    (app.options.serviceAccountId!==base.options.serviceAccountId || app.options.credential!==credential)))return null;
  const db=getFirestore(app),marker=(await db.collection('ai_configuration').doc('storage-key-v1').get()).data();
  const expected=storageKeyProof(target.projectId,secret);
  if(!marker||marker.schema!=='bd-mentor-storage-key-v1'||marker.projectId!==target.projectId||typeof marker.proof!=='string'||!/^[a-f0-9]{64}$/.test(marker.proof)||
    !timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(marker.proof,'hex')))return null;
  const betaInputs=target.mode==='beta' ? betaApprovedInputs(env.BIZDIVE_MENTOR_BETA_APPROVED_INPUTS) : undefined;
  const executionMode=betaExecutionMode(env);if(executionMode==='invalid')return null;
  // Only the isolated beta target may construct this runtime.
  const aiAvailable=target.mode==='beta' && env.BIZDIVE_MENTOR_AI_ENABLED==='1' && typeof env.OPENAI_API_KEY==='string' && !!env.OPENAI_API_KEY && !/[\r\n]/.test(env.OPENAI_API_KEY) && (executionMode==='interactive' || (executionMode==='approved' && !!betaInputs));
  const notice=aiAvailable ? AI_STORAGE_NOTICE : STORAGE_NOTICE;
  const experiment=aiAvailable ? productionAccountExperiment(env.OPENAI_API_KEY!,globalThis.fetch,executionMode==='approved' ? betaInputs ?? undefined : undefined) : productionAccountReader();
  const deletionAvailable=target.mode==='beta' && env.BIZDIVE_MENTOR_DELETE_ENABLED==='1';
  return {mode:target.mode,notice,aiAvailable,interactive:aiAvailable && executionMode==='interactive',deletionAvailable,deletion:deletionAvailable?accountDeletionWorker(db):undefined,service:mentorWorkflow(db,{persistenceAuthorized:true,mockReservationAuthorized:false,historicalCheckReadAuthorized:target.mode==='beta',deletionAuthorized:deletionAvailable,
    accountAuthorized:true,accountExperiment:experiment,preserveResultsAfterReconsent:true,signingSecret:secret,retentionDays:null,
    ...(target.mode==='beta' ? {accountBudgetMicros:710_000,accountAttemptLimit:{name:'bd-mentor-beta-two-v1',max:2}} : {}),
    consentNotice:{version:notice.version,hash:digest(notice)}})};
}
