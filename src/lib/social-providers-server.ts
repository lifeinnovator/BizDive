import 'server-only';
import { socialTarget } from './social-target';

export function configuredSocialProviders(host: string | null) {
  if (!host || !socialTarget(process.env, host) ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(process.env.BIZDIVE_SOCIAL_MAPPING_KEY ?? '')) return null;

  return (['google', 'kakao', 'naver'] as const).filter(provider => {
    const name = provider.toUpperCase();
    return !!process.env[`BIZDIVE_SOCIAL_${name}_CLIENT_ID`] && !!process.env[`BIZDIVE_SOCIAL_${name}_CLIENT_SECRET`];
  });
}
