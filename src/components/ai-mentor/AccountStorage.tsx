'use client';

import { useEffect, useRef, useState } from 'react';
import { accountProfileSelection, saveAttempt, type Post, type StorageSession } from '@/lib/ai-mentor/account-storage';
import { validateDraft, type Draft, type SavedSource } from '@/lib/ai-mentor/draft';
import SavedInputReview, { RequestRejected } from './SavedInputReview';
import styles from './MentorWorkspace.module.css';
import type { ProfileSnapshot } from '@/lib/ai-mentor/consultation-profile';
import AccountConsultation from './AccountConsultation';
import { AccountDeletion } from './AccountDeletion';
import type { PreliminaryContext } from '@/lib/ai-mentor/preliminary-selection';

export default function AccountStorage({ draft, session, linked, preliminary, onSaved, onBusy, onInspect, onEdit, checkSelected }: {
  checkSelected: boolean;
  draft: Draft; session: StorageSession; linked?: ProfileSnapshot; preliminary?: PreliminaryContext;
  onInspect: (draft: Draft, source: SavedSource) => void;
  onEdit: (index: number) => void;
  onSaved: (saved: { consultationId: string; revision: number }) => void;
  onBusy: (busy: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<ReturnType<typeof saveAttempt> | null>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [consent, setConsent] = useState(session.consent);
  const [reviewing, setReviewing] = useState(false);
  const [checks, setChecks] = useState([false, false, false]);
  const [profileAgreed, setProfileAgreed] = useState(false);
  const selectedProfile = session.accountAvailable ? accountProfileSelection(linked,session.accountVersion==='21' ? preliminary : undefined) : undefined;
  const selectedIdentity = JSON.stringify(selectedProfile);
  useEffect(() => { setProfileAgreed(false); }, [selectedIdentity]);
  const post: Post = async (path, body, key) => {
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrfToken, ...(key ? { 'Idempotency-Key': key } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const result = await response.json();
    if (!response.ok && response.status < 500 && result.error?.code) throw new RequestRejected(result.error.message, result.error.code);
    if (!response.ok || result.mode !== (session.environment?'storage':'mock') || !result.data) throw Error('저장 상태를 확인할 수 없습니다.');
    return result.data;
  };
  async function save(grant = false) {
    if (busyRef.current || reviewing) return;
    const issue = pending.current ? null : validateDraft(draft);
    if (issue) { setMessage(issue); return; }
    if (!consent.active && !grant) { dialog.current?.showModal(); return; }
    busyRef.current = true; setBusy(true); onBusy(true); setMessage('');
    try {
      if (!consent.active) {
        if (!checks.every(Boolean)) return;
        const result = await post('/api/ai/consents', { expectedRevision: consent.revision, policyVersion: session.policyVersion, noticeVersion: session.notice.version, history: true, processing: true, ownOrPermissionedInputs: true });
        setConsent({ revision: Number(result.revision), active: result.active === true });
        dialog.current?.close();
      }
      pending.current ??= saveAttempt(draft, session, profileAgreed ? selectedProfile : undefined);
      const result = await pending.current(post);
      pending.current = null; onSaved(result);
      setMessage(result.isCurrent ? session.environment?'상담 내용을 계정에 저장했습니다. 이후 수정은 다시 저장해 주세요.':'저장 요청한 내용을 로컬 개발 계정에 저장했습니다. 이후 수정은 다시 저장해 주세요. 이 주소로 최신 저장본을 열 수 있습니다.' : '요청은 저장됐지만 더 최신 저장본이 있습니다. 현재 저장본을 다시 열어 확인해 주세요.');
    } catch (error) {
      if (error instanceof RequestRejected) pending.current = null;
      const reason = error instanceof TypeError || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) ? '연결이 끊겨 저장 상태를 확인할 수 없습니다.' : error instanceof Error ? error.message : '저장 상태를 확인할 수 없습니다.';
      setMessage(`${reason} 작성 내용은 유지됩니다.${pending.current ? ' 재시도하면 처음 요청한 내용을 확인합니다.' : ''}`);
    } finally { busyRef.current = false; setBusy(false); onBusy(false); }
  }
  return <section className={styles.storage} aria-label={session.environment?'계정 저장':'개발 계정 저장'}>
    {session.accountVersion==='21' && <div><strong>저장할 상담과 선택 범위</strong><p>{draft.request || '상담문 미입력'}</p>
      <p>{profileAgreed && selectedProfile ? Object.values(selectedProfile.facts).join(' · ') : '기초정보와 예비 답변 저장 선택 전'}</p>
      {profileAgreed && (preliminary?.items.length ? preliminary.items.map(item=><p key={item.id}>{item.question}: {item.answer}</p>) : <p>예비 답변 포함 안 함</p>)}
    </div>}
    {selectedProfile && <label className={styles.consentCheck}><input type="checkbox" checked={profileAgreed} disabled={busy}
      onChange={event=>setProfileAgreed(event.target.checked)} /> {session.accountVersion==='21' ? '이 상담에 선택한 기초정보와 예비 답변 사본을 함께 저장합니다.' : '이 상담의 기초정보 사본을 함께 저장합니다.'}</label>}
    <div><button className={styles.outline} disabled={busy || reviewing} onClick={() => save()}>{busy ? '저장 확인 중' : pending.current ? '저장 상태 재확인' : '계정에 저장'}</button>
      {session.consultationId && <a href={`/ai-mentor?consultation=${encodeURIComponent(session.consultationId)}`}>현재 저장본 열기</a>}</div>
    {busy && <p role="status">{session.environment?'저장 상태를 확인하고 있습니다.':'로컬 저장 상태를 확인하고 있습니다.'} 처음 저장할 때는 시간이 걸릴 수 있습니다. 이 탭을 유지해 주세요.</p>}
    {!busy && pending.current && <p>저장 여부가 불확실합니다. 이 탭을 유지한 채 저장 상태를 재확인하면 처음 요청한 내용과 요청 키를 사용합니다.</p>}
    <p role="status">{message}</p>
    {session.consultationId && <SavedInputReview cid={session.consultationId} revision={session.revision} draft={draft}
      post={post} disabled={busy || reviewing || !!pending.current} onInspect={onInspect} onEdit={onEdit} checkSelected={checkSelected} accountAvailable={session.accountAvailable}
      storageMode={!!session.environment}
      onBusy={value => { setReviewing(value); onBusy(value); }}
      onRevision={revision => onSaved({ consultationId: session.consultationId!, revision })} />}
    {(session.accountAvailable || session.accountReadAvailable) && session.accountMode && session.consultationId && <AccountConsultation key={session.consultationId} cid={session.consultationId}
      revision={session.revision} csrfToken={session.csrfToken} draft={draft} linked={session.environment && !profileAgreed ? undefined : linked} preliminary={preliminary} version={session.accountVersion} mode={session.accountMode}
      environment={session.environment} canExecute={session.accountAvailable === true} />}
    {session.deletionAvailable && session.consultationId && <AccountDeletion cid={session.consultationId} revision={session.revision} csrfToken={session.csrfToken} disabled={busy||reviewing||!!pending.current} />}
    <dialog ref={dialog} className={styles.discardDialog} aria-labelledby="storage-consent-title" onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2 id="storage-consent-title">{session.environment?'상담 저장 동의':'로컬 개발 저장 동의'}</h2><p>{session.notice.text}</p>
      {!consent.active && message && <p role="alert">{message}</p>}
      {['이 계정의 상담·자료 이력 저장에 동의합니다.', session.environment?'저장된 내용을 처리하는 데 동의합니다. 저장만으로 AI에 전송하지 않으며, 전송에는 별도 동의가 필요합니다.':session.accountAvailable ? '로컬 입력 정규화·검증 처리에 동의합니다. 저장만으로 AI에 전송하지 않으며, 전송에는 별도 동의가 필요합니다.' : '로컬 입력 정규화·검증 처리에 동의합니다. AI 전송은 하지 않습니다.', session.environment?'직접 소유하거나 사용 권한이 있는 자료만 입력했습니다.':'직접 소유하거나 사용 권한이 있는 합성 자료만 입력했습니다.'].map((label, index) => <label className={styles.consentCheck} key={label}><input type="checkbox" checked={checks[index]} disabled={busy} onChange={event => setChecks(checks.map((value, position) => position === index ? event.target.checked : value))} />{label}</label>)}
      <div><button className={styles.outline} disabled={busy} onClick={() => dialog.current?.close()}>취소</button><button className={styles.primary} disabled={busy || !checks.every(Boolean)} onClick={() => save(true)}>동의하고 저장</button></div>
    </dialog>
  </section>;
}
