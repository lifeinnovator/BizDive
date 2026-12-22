import 'server-only';
import { developmentConfig } from './development-config';
import { mentorIdentity } from './server-auth';

// Never fall back from one identity environment to the other.
function environment(host: string | null) {
  const env = process.env;
  if (!host) return null;
  if (env.NODE_ENV === 'development' && env.BIZDIVE_LOCAL_BETA === '1'
    && !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_TARGET_ENV && !env.VERCEL_URL
    && !env.BIZDIVE_PREVIEW_BETA && !env.BIZDIVE_PREVIEW_BETA_UIDS
    && /^127\.0\.0\.1:[1-9]\d{0,4}$/.test(host) && Number(host.split(':')[1]) <= 65535
    && developmentConfig(env)) return 'local';

  if (env.NODE_ENV === 'production' && env.BIZDIVE_PREVIEW_BETA === '1'
    && env.VERCEL === '1' && env.VERCEL_ENV === 'preview' && env.VERCEL_TARGET_ENV === 'preview'
    && host === env.VERCEL_URL && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(host)
    && !Object.keys(env).some(key => key.startsWith('BIZDIVE_LOCAL_') || key.endsWith('_EMULATOR_HOST')))
    return 'preview';
  return null;
}

function members(mode: 'local' | 'preview') {
  const raw = mode === 'local' ? process.env.BIZDIVE_LOCAL_BETA_UIDS : process.env.BIZDIVE_PREVIEW_BETA_UIDS;
  if (!raw || raw.length > 10 * 128 + 9) return [];
  const ids = raw.split(',');
  if (ids.length > 10 || new Set(ids).size !== ids.length
    || ids.some(id => !/^[A-Za-z0-9_-]{1,128}$/.test(id))) return [];
  return ids;
}

export function localTrial(host: string | null, uid?: string) {
  return environment(host) === 'local' && process.env.BIZDIVE_LOCAL_MOCK_RUNS === '1'
    && (uid === undefined || members('local').includes(uid));
}

export async function betaAccess(host: string | null) {
  const mode = environment(host);
  if (!mode) return 'closed';
  const ids = members(mode);
  if (!ids.length) return 'closed';

  const identity = await mentorIdentity();
  if (!identity) return mode === 'local' ? 'login' : 'sign-in';
  return ids.includes(identity.uid) ? 'invited' : 'closed';
}
