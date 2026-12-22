import { createClient } from '@/lib/supabase-server';
import { diagnosisSummary } from '@/lib/ai-mentor/diagnosis-summary';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { mentorDependencies } from '@/lib/ai-mentor/server-auth';
import { MentorError, AI_POLICY } from '@/lib/ai-mentor/server-input';
import type { Draft } from '@/lib/ai-mentor/draft';
import MentorWorkspace from '@/components/ai-mentor/MentorWorkspace';
import StorageConsentGate from '@/components/ai-mentor/StorageConsentGate';
import { DeletionProgress } from '@/components/ai-mentor/AccountDeletion';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'AI 컨설팅·멘토링', robots: { index: false, follow: false } };

export default async function MentorPage({ searchParams }: { searchParams: Promise<{ diagnosis?: string; consultation?: string; from?: string; tab?:string; deletion?:string }> }) {
  const deps = mentorDependencies(), identity = await deps.identity();
  if (!identity && !deps.localDevelopment) notFound();
  if (!identity) redirect(deps.localDevelopment ? '/ai-mentor/development' : '/login');
  if (!deps.service || (!deps.localDevelopment&&!deps.storageContext)) notFound();
  const { consultation, from, tab, deletion, diagnosis } = await searchParams;
  if (diagnosis !== undefined && (typeof diagnosis !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(diagnosis) || consultation || deletion || tab || !deps.storageContext?.aiAvailable)) notFound();
  if(deletion){
    if(consultation || !deps.storageContext?.deletionAvailable || !deps.deletion)notFound();
    let phase:'accepted'|'cleaning'|'primary_removed';
    try { phase=(await deps.deletion.status(identity.uid,deletion)).phase; }
    catch(error){ if(error instanceof MentorError && [400,403,404].includes(error.status))notFound(); throw error; }
    return <DeletionProgress cid={deletion} csrfToken={identity.csrfToken} initialPhase={phase}/>;
  }
  if (deps.storageContext && tab) notFound();
  const consent=await deps.service.consentStatus(identity.uid);
  if(deps.storageContext&&!consent.active)return <StorageConsentGate notice={deps.storageContext.notice} policyVersion={AI_POLICY.version} revision={consent.revision} csrfToken={identity.csrfToken}/>;
  let restored: Awaited<ReturnType<typeof deps.service.readInput>> | undefined;
  if (consultation) {
    let unavailable = false;
    try { restored = await deps.service.readInput(identity.uid, consultation, !!deps.storageContext || from === 'history'); }
    catch (error) { if (error instanceof MentorError && [400, 403, 404].includes(error.status)) unavailable = true; else throw error; }
    if (unavailable) notFound();
  }
  let summary: string | null = null;
  if (diagnosis) {
    const client = await createClient();
    const { data, error } = await client.from('diagnosis_records').select('*').eq('id',diagnosis).single();
    if (error || !data || !(summary = diagnosisSummary(data, identity.uid))) notFound();
  }
  const input = restored?.input;
  const initialDraft: Draft | undefined = input ? { request: input.request, purpose: input.discoveryContext.purpose, serviceId: input.discoveryContext.serviceId,
    materials: input.documents.map((value, index) => ({ ...value, id: restored!.sourceVersionIds[index] })), criteria: input.criteria[0] ?? null } : undefined;
  return <MentorWorkspace summary={summary} key={identity.csrfToken + ':' + (restored?.consultationId ?? diagnosis ?? 'new')} localPreview={false} initialDraft={initialDraft} storage={{ csrfToken: identity.csrfToken, policyVersion: AI_POLICY.version,
    environment:deps.storageContext?.mode, deletionAvailable:deps.storageContext?.deletionAvailable, mockAvailable:deps.localDevelopment?.mockAvailable??false,
    accountAvailable:deps.storageContext?.aiAvailable??deps.localDevelopment?.accountAvailable, accountReadAvailable:!!deps.storageContext,
    accountMode:deps.storageContext?'provider':deps.localDevelopment?.accountMode, accountVersion:deps.localDevelopment?.accountVersion, notice:deps.storageContext?.notice??deps.localDevelopment!.notice, consent, consultationId: restored?.consultationId ?? null, revision: restored?.revision ?? 0 }} />;
}
