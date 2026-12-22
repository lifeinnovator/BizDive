// Pure boundary check. No production configuration, credentials or fallback.
export function developmentConfig(env: Record<string, string | undefined>) {
  if (env.NODE_ENV !== 'development' || env.BIZDIVE_LOCAL_STORAGE !== '1') return null;
  const projectId = env.GCLOUD_PROJECT, firestoreHost = env.FIRESTORE_EMULATOR_HOST, authHost = env.FIREBASE_AUTH_EMULATOR_HOST, secret = env.BIZDIVE_LOCAL_SIGNING_SECRET;
  const loopback = (host: string | undefined) => !!host && /^127\.0\.0\.1:\d{1,5}$/.test(host) && Number(host.split(':')[1]) > 0 && Number(host.split(':')[1]) <= 65535;
  if (!projectId || !/^demo-bizdive-[a-f0-9]{8}$/.test(projectId) || !loopback(firestoreHost) || !loopback(authHost) || !secret || secret.length < 32) return null;
  if (['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_SERVICE_ACCOUNT_KEY', 'FIREBASE_CONFIG'].some(key => env[key]) || (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== projectId)) return null;
  return { projectId, firestoreHost: firestoreHost!, authHost: authHost!, secret, mockRuns: env.BIZDIVE_LOCAL_MOCK_RUNS === '1' };
}
export const LOCAL_NOTICE = {
  version: 'bd-ai-local-notice-v1',
  text: '개발 검증용입니다. 요청·자료·검토 기준은 이 기기의 로컬 에뮬레이터에 계정별로 저장합니다. 현재는 정규화와 저장만 수행하며 AI 제공자에게 전송하지 않습니다. 개인정보·민감정보는 제외하고 합성 자료를 사용해 주세요. 에뮬레이터를 종료하면 저장 내용과 시험 계정이 사라집니다. 운영 서비스의 개인정보 고지나 AI 전송 동의를 대신하지 않습니다.',
};
