import 'server-only';
import { createHash } from 'node:crypto';
import type { SocialProvider } from './social-types';

// Only fixed provider endpoints are accepted. Callers must inject transport; this module
// cannot send a request by itself. Naver uses its ordinary OAuth 2.0 flow, not OIDC.
type Config = { clientId: string; clientSecret: string; redirectUri: string };
type Exchange = { provider: SocialProvider; config: Config; code: string; state: string; verifier: string };
type Transport = (url: string, init: RequestInit) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const endpoints = {
  google: { authorize:'https://accounts.google.com/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token', user:'https://openidconnect.googleapis.com/v1/userinfo' },
  kakao: { authorize:'https://kauth.kakao.com/oauth/authorize', token:'https://kauth.kakao.com/oauth/token', user:'https://kapi.kakao.com/v2/user/me' },
  naver: { authorize:'https://nid.naver.com/oauth2.0/authorize', token:'https://nid.naver.com/oauth2.0/token', user:'https://openapi.naver.com/v1/nid/me' },
} as const;
const valid = (value: string, max = 2048) => typeof value === 'string' && value.length > 0 && value.length <= max;
type ProviderEnvironment='production';
function checked(provider: SocialProvider, config: Config, environment: ProviderEnvironment) {
  if (!Object.hasOwn(endpoints,provider) || !valid(config.clientId,512) || !valid(config.clientSecret,1024)) throw Error('PROVIDER_UNAVAILABLE');
  const url=new URL(config.redirectUri);
  const validOrigin = environment === 'production' && url.origin === 'https://www.bizdive.kr';
  if (!validOrigin || url.username || url.password || url.search || url.hash || url.pathname !== '/api/auth/social/callback/'+provider) throw Error('PROVIDER_UNAVAILABLE');
  return endpoints[provider];
}
function authorization(provider: SocialProvider, config: Config, state: string, verifier: string, environment: ProviderEnvironment): string {
  const service=checked(provider,config,environment);
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(state) || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) throw Error('INVALID_REQUEST');
  const params=new URLSearchParams({response_type:'code',client_id:config.clientId,redirect_uri:config.redirectUri,state});
  if (provider==='google') { params.set('scope','openid');params.set('code_challenge_method','S256');params.set('code_challenge',createHash('sha256').update(verifier).digest('base64url')); }
  return service.authorize+'?'+params.toString();
}
async function exchange(input: Exchange, transport: Transport, environment: ProviderEnvironment): Promise<string> {
  const {provider,config,code,state,verifier}=input,service=checked(provider,config,environment);
  if (!valid(code) || !/^[A-Za-z0-9_-]{43,128}$/.test(state) || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) throw Error('INVALID_REQUEST');
  const body=new URLSearchParams({grant_type:'authorization_code',client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirectUri,code});
  if(provider==='google')body.set('code_verifier',verifier);
  if(provider==='naver')body.set('state',state);
  const response=await transport(service.token,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:body.toString(),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('PROVIDER_UNAVAILABLE');
  const token: unknown=await response.json();
  if(!token || typeof token!=='object' || !('access_token' in token) || !valid(token.access_token as string,4096) || ('error' in token))throw Error('PROVIDER_UNAVAILABLE');
  const profile=await transport(service.user,{method:'GET',headers:{Authorization:'Bearer '+token.access_token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!profile.ok)throw Error('PROVIDER_UNAVAILABLE');
  const value: unknown=await profile.json();if(!value || typeof value!=='object')throw Error('PROVIDER_UNAVAILABLE');
  let subject: unknown;
  if(provider==='google')subject='sub' in value ? value.sub : null;
  else if(provider==='kakao')subject='id' in value ? value.id : null;
  else { if(!('resultcode' in value) || value.resultcode!=='00' || !('response' in value) || !value.response || typeof value.response!=='object') throw Error('PROVIDER_UNAVAILABLE');subject='id' in value.response ? value.response.id : null; }
  if(provider==='kakao') {if(typeof subject!=='number' || !Number.isSafeInteger(subject) || subject<=0)throw Error('PROVIDER_UNAVAILABLE');subject=String(subject);}
  if(typeof subject!=='string' || !valid(subject,255) || subject.trim()!==subject || /[\u0000-\u0020\u007f]/.test(subject))throw Error('PROVIDER_UNAVAILABLE');
  return subject;
}

// Production callers are not wired to routes. They must provide server-side
// configuration and transport after the separate authorization gate is approved.
export function productionProviderAuthorization(provider: SocialProvider, config: Config, state: string, verifier: string) {
  return authorization(provider, config, state, verifier, 'production');
}
export function exchangeProductionProviderSubject(input: Exchange, transport: Transport) {
  return exchange(input, transport, 'production');
}
