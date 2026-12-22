import 'server-only';
import { developmentConfig, LOCAL_NOTICE } from './development-config';
import { digest } from './server-input';
import { mentorWorkflow } from './server-workflow';

// Compile the emulator SDK out of production routes, including denied requests.
// Keep the synchronous resolver and revalidate the full local config on every call.
const localSdk = process.env.NODE_ENV === 'development'
  ? await Promise.all([import('firebase-admin/app'), import('firebase-admin/auth'), import('firebase-admin/firestore'), import('./server-account-local')])
  : null;

export function developmentRuntime() {
  const config = developmentConfig(process.env);
  if (!config || !localSdk) return null;
  const [{ getApps, initializeApp }, { getAuth }, { getFirestore }, { localAccountExperiment }] = localSdk;
  const name = `bizdive-local-${config.projectId}`;
  const app = getApps().find(value => value.name === name) ?? initializeApp({ projectId: config.projectId }, name);
  const notice = config.mockRuns ? { version: 'bd-ai-local-notice-mock-v2',
    text: LOCAL_NOTICE.text.replace('정규화와 저장만', '저장본 확인, 모의 접수·취소와 요청한 수치 점검·결과 저장만') } : LOCAL_NOTICE;
  const accountExperiment = config.mockRuns ? localAccountExperiment(process.env) : null;
  return { config, auth: getAuth(app), notice, accountAvailable: !!accountExperiment, accountMode: accountExperiment?.mode, accountVersion: accountExperiment && 'version' in accountExperiment && accountExperiment.version === '21' ? '21' as const : undefined, service: mentorWorkflow(getFirestore(app), {
    persistenceAuthorized: true, mockReservationAuthorized: config.mockRuns, signingSecret: config.secret,
    consentNotice: { version: notice.version, hash: digest(notice) },
    ...(accountExperiment ? { accountExperiment } : {}),
  }) };
}
