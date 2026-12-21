import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from './firebase';
import { confirmServerSession } from './auth-session-bridge';

export async function signInEmail(email: string, password: string) {
  let credential;
  try {
    credential = await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
    return { data: { user: null }, error: { code } };
  }
  try {
    await confirmServerSession(await credential.user.getIdToken());
    return { data: { user: credential.user }, error: null };
  } catch {
    await Promise.allSettled([
      signOut(auth),
      fetch('/api/auth/logout', { method: 'POST', cache: 'no-store', redirect: 'error' }),
    ]);
    return { data: { user: null }, error: { code: 'auth/session-unavailable' } };
  }
}
