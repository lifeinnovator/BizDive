/** The server cookie is required before an email login may be reported as successful. */
export async function confirmServerSession(idToken: string, request: typeof fetch = fetch): Promise<void> {
  const response = await request('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }), cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) throw new Error('SESSION_UNAVAILABLE');
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('success' in body) || body.success !== true)
    throw new Error('SESSION_UNAVAILABLE');
}

export type LoginMethod = 'email' | 'google' | 'kakao' | 'naver';
export const recentLoginKey = 'bizdive_recent_login_method';
export const demoRecentLoginKey = 'bizdive_demo_recent_login_method';
export function readRecentLogin(storage: Pick<Storage, 'getItem'>, key: typeof recentLoginKey | typeof demoRecentLoginKey = recentLoginKey): LoginMethod | null {
  try {
    const value = storage.getItem(key);
    return value === 'email' || value === 'google' || value === 'kakao' || value === 'naver' ? value : null;
  } catch { return null; }
}
export function recordRecentLogin(storage: Pick<Storage, 'setItem'>, method: LoginMethod, key: typeof recentLoginKey | typeof demoRecentLoginKey = recentLoginKey): void {
  if (!['email','google','kakao','naver'].includes(method) || ![recentLoginKey,demoRecentLoginKey].includes(key)) return;
  try { storage.setItem(key, method); } catch { /* Preference is optional. */ }
}
