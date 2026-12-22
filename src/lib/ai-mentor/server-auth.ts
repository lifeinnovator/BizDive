import 'server-only';
import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import type { Identity } from './http';
import type { mentorWorkflow } from './server-workflow';
import type { accountDeletionWorker } from './server-account-deletion';
import { developmentRuntime } from './development-runtime';
import { invitedBetaUid, storageTarget } from './storage-target';

type Resolver = {identity:()=>Promise<Identity|null>;service?:ReturnType<typeof mentorWorkflow>;deletion?:ReturnType<typeof accountDeletionWorker>;
  localDevelopment?:{notice:{version:string;text:string};mockAvailable?:boolean;accountAvailable?:boolean;accountMode?:'simulation'|'provider';accountVersion?:'21'};
  storageContext?:{mode:'beta'|'production';notice:{version:string;text:string};aiAvailable?:boolean;interactive?:boolean;deletionAvailable?:boolean}};

export async function mentorIdentity(): Promise<Identity | null> {
  const local = developmentRuntime();
  const session = (await cookies()).get(local ? 'bizdive-local-mentor-session' : 'bizdive-session')?.value;
  if (!session) return null;
  if (local) {
    try {
      const user = await local.auth.verifySessionCookie(session, true);
      return { uid: user.uid, csrfToken: createHash('sha256').update(JSON.stringify(['bd-ai-local-csrf-v1', user.uid, session])).digest('hex') };
    } catch { return null; }
  }
  const { createClient } = await import('@/lib/supabase-server');
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  // A derivative of the verified, HttpOnly session; never log or place in URLs.
  const csrfToken = createHash('sha256').update(JSON.stringify(['bd-ai-csrf-v1', user.id, session])).digest('hex');
  return { uid: user.id, csrfToken };
}
export function mentorDependencies():Resolver {
  const local = developmentRuntime();
  if(local)return { identity: mentorIdentity, service: local.service, localDevelopment: { notice: local.notice, mockAvailable: local.config?.mockRuns === true, accountAvailable: local.accountAvailable, accountMode: local.accountMode, accountVersion:local.accountVersion } };
  const deps:Resolver={identity:async()=>{
    const identity=await mentorIdentity();if(!identity)return null;
    if(process.env.NODE_ENV==='production'){
      const host=(await headers()).get('host')??'';
      if(!storageTarget(process.env,host)||!invitedBetaUid(process.env.BIZDIVE_MENTOR_BETA_UIDS,identity.uid))return null;
      const {verifiedStorageRuntime}=await import('./storage-runtime');
      const storage=await verifiedStorageRuntime(host);
      if(!storage)return null;
      deps.service=storage.service;deps.deletion=storage.deletion;deps.storageContext={mode:storage.mode,notice:storage.notice,aiAvailable:storage.aiAvailable,interactive:storage.interactive,deletionAvailable:storage.deletionAvailable};
    }
    return identity;
  }};
  return deps;
}
