import 'server-only'
import { headers } from 'next/headers'
import { invitedBetaUid, storageTarget } from './storage-target'

// Failure of the optional beta must not block the home page or personal reports.
export async function memberMentor(uid?: string) {
  if (!uid || !invitedBetaUid(process.env.BIZDIVE_MENTOR_BETA_UIDS, uid)) return null
  if (!storageTarget(process.env, (await headers()).get('host') ?? '')) return null
  try {
    const { mentorDependencies } = await import('./server-auth')
    const deps = mentorDependencies()
    const identity = await deps.identity()
    if (identity?.uid !== uid || !deps.service || deps.storageContext?.mode !== 'beta') return null
    return { service: deps.service, ai: !!deps.storageContext.aiAvailable }
  } catch { return null }
}
