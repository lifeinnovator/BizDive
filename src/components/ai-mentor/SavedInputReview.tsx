import { useEffect, useRef, useState } from 'react';
import { matchingDraft, reviewAttempt, type SavedReview, type Post } from '@/lib/ai-mentor/account-storage';
import { SERVICES, PURPOSES, type Draft, type SavedSource } from '@/lib/ai-mentor/draft';
import { purposeName } from '@/lib/ai-mentor/decision-guide';
import styles from './MentorWorkspace.module.css';
import ConsultingResult from './ConsultingResult';
import { reviewFormat, type ReviewPair } from '@/lib/ai-mentor/review-format';

type Props = {
  checkSelected: boolean; accountAvailable?: boolean; storageMode?: boolean;
  cid: string; revision: number; draft: Draft; post: Post; disabled: boolean;
  onBusy: (busy: boolean) => void; onRevision: (revision: number) => void;
  onInspect: (draft: Draft, source: SavedSource) => void;
  onEdit: (index: number) => void;
};
const runLabels = { succeeded: '예문 모의 검토 완료 · 실제 과금 없음', accepted: '모의 접수됨 · 전송 전', cancelled: '모의 접수 취소됨', reconciling: '상태 확인 필요 · 다시 접수하지 마세요' };

export default function SavedInputReview({ cid, revision, draft, post, disabled, onBusy, onRevision, onInspect, onEdit, checkSelected, accountAvailable, storageMode }: Props) {
  const [snapshot, setSnapshot] = useState<SavedReview | null>(null);
  const [ack, setAck] = useState(false);
  const [message, setMessage] = useState('');
  const [pair, setPair] = useState<ReviewPair | null>(null);
  const pending = useRef<ReturnType<typeof reviewAttempt> | null>(null);
  const locked = useRef(false);
  const destination = useRef<HTMLDivElement>(null);
  const focusLookup = useRef(false);
  useEffect(() => {
    if (!disabled && focusLookup.current && destination.current) {
      focusLookup.current = false;
      destination.current.focus({ preventScroll: true });
      destination.current.scrollIntoView({ block: 'start' });
    }
  });
  const saved = snapshot?.revision === revision ? snapshot : null;
  const matching = saved && matchingDraft(saved, draft);
  const service = SERVICES.find(s => s.id === saved?.input.discoveryContext.serviceId);
  const purpose = saved?.input.discoveryContext.purpose;
  const missing = purpose === 'plan' && (!saved?.input.documents.length || !saved.input.criteria.length);
  const run = saved?.run;
  const format = checkSelected && reviewFormat(service?.id ?? null);
  const version = saved ? saved.input.expectedRevision + 1 : 0;

  function unavailable(status?: number) {
    setPair(null);
    focusLookup.current = true;
    if (status === 401) setMessage('다시 로그인한 뒤 내 상담에서 열어 주세요.');
    else if (status === 503 || status === 429 || status === 408 || status === 500 || status === 504 || status === 0)
      setMessage('지금은 조회할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    else setMessage('원문과 검토 결과를 다시 확인할 수 없습니다. 접근 권한이나 검토 기준을 확인해 주세요.');
  }

  async function update(action?: 'receipt' | 'run' | 'cancel' | 'check' | 'retry' | 'lookup', knowledgeVersionId?: string) {
    if (locked.current || disabled) return;
    locked.current = true; onBusy(true); setMessage(''); setPair(null);
    const readOnly = !action || action === 'lookup';
    focusLookup.current = action === 'lookup';
    let expected = revision;
    try {
      // Only an explicit recovery may replay an uncertain POST. Reading never consumes its key.
      if (saved && action && action !== 'retry' && action !== 'lookup' && !pending.current)
        pending.current = reviewAttempt(saved, action, missing && ack, knowledgeVersionId);
      if (!readOnly && pending.current) {
        const result = await pending.current(post);
        pending.current = null;
        if (result.receiptId && result.isCurrent !== false) {
          expected = Number(result.revision);
          onRevision(expected);
        }
      }
      const response = await fetch(`/api/ai/consultations/${cid}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) { setSnapshot(null); unavailable(response.status); return; }
      const { data, mode } = await response.json();
      if (mode !== (storageMode ? 'storage' : 'mock') || data?.consultationId !== cid || !data.input || !data.manifestId) {
        setSnapshot(null); unavailable(); return;
      }
      if (data.revision !== expected) {
        setSnapshot(null); setMessage('다른 저장본이 있습니다. 작성 중인 내용을 따로 보관한 뒤 현재 저장본을 열어 주세요.');
        return;
      }
      setAck(false); setSnapshot(data);
      if (data.checkId) {
        try {
          const result = await fetch(`/api/ai/results/${encodeURIComponent(data.checkId)}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
          if (!result.ok) { unavailable(result.status); return; }
          const checked = await result.json();
          if (checked.mode !== 'mock' || checked.data?.current?.manifestId !== data.manifestId || checked.data.current.resultId !== data.checkId) {
            unavailable(); return;
          }
          setPair(checked.data);
        } catch { unavailable(0); }
      }
    } catch (error) {
      if (!(error instanceof RequestRejected) || error.code !== 'CHECK_INPUT_REQUIRED') setSnapshot(null);
      if (error instanceof RequestRejected) {
        pending.current = null;
        setMessage(error.message);
      } else if (readOnly) unavailable(0);
      else setMessage('처리 상태를 확인하지 못했습니다. 다시 확인해 주세요.');
    } finally { locked.current = false; onBusy(false); }
  }

  const visible = saved && matching && pair && pair.current.resultId === saved.checkId;
  function nextStep() {
    if (!saved || !matching || saved.checkId || disabled) return '';
    if (pending.current) return '처리가 끝났는지 먼저 확인해 주세요.';
    if (!saved.mockAvailable && !accountAvailable) return '현재는 점검 결과를 조회할 수 없습니다.';
    if (!saved.receiptId) return '현재 저장본에 확정된 검토 범위가 없습니다. 아래에서 저장본과 범위를 확인해 주세요.';
    if (run?.current && run.status === 'succeeded') return '모의 검토를 마쳤습니다. 예문과 검토 의견은 사전 체험 화면에서 확인해 주세요.';
    if (run && run.status !== 'cancelled') return '현재 저장본에 연결된 점검 결과가 없습니다. 아래에서 실행 상태를 확인해 주세요.';
    if (!reviewFormat(service?.id ?? null)) return '현재 저장본에 연결된 점검 결과가 없습니다. 아래에서 저장한 내용을 확인하세요.';
    if (!format) return '현재 저장본에 연결된 점검 결과가 없습니다. 점검하려면 ‘자료 수치 점검’에서 항목을 선택하세요.';
    return saved.input.documents.length ? '현재 저장본에 연결된 점검 결과가 없습니다. 아래에서 자료와 점검 항목을 확인하세요.'
      : '현재 저장본에 연결된 점검 결과가 없습니다. 점검할 자료를 추가하고 저장해 주세요.';
  }

  return <section className={styles.savedReview} aria-label="서버 저장본 검토">
    <form id="saved-result-lookup" onSubmit={event => { event.preventDefault(); void update('lookup'); }}>
      <button className={styles.outline} disabled={disabled} type="button" onClick={() => update()}>{saved ? '상태 새로고침' : '저장본과 실행 상태 확인'}</button>
      <small>저장본 조회는 새 AI 실행이나 비용을 발생시키지 않습니다.</small>
      {pending.current && !disabled && <>
        <button className={styles.outline} type="button" disabled={disabled} onClick={() => update('retry')} aria-describedby="recovery-note">처리 상태 재확인</button>
        <small id="recovery-note">저장본 조회와 달리 ‘처리 상태 재확인’은 직전 요청을 같은 내용으로 다시 보낼 수 있습니다.</small>
      </>}
    </form>
    <div ref={destination} className={styles.lookup} tabIndex={-1}>
      {message && <p role="alert">{message}</p>}
      {message && !pending.current && <button className={styles.outline} disabled={disabled} onClick={() => update('lookup')}>저장본 다시 조회</button>}
      {saved && !matching && <p className={styles.reviewWarning}>작성 중인 내용과 저장본이 다릅니다. 변경 내용을 저장한 뒤 다시 확인하세요.</p>}
      {!message && !visible && <p role="status">{nextStep()}</p>}
      {visible &&
        <ConsultingResult pair={pair} onEdit={() => onEdit(saved.sourceVersionIds.indexOf(pair.current.report.evidence[0].sourceVersionId))} onUnavailable={unavailable} />}
    </div>
    {saved && purpose && <>
      <h3>저장 버전 {version} · {service?.title ?? PURPOSES[purpose]}</h3>
      <small>서버에서 한글 조합과 줄바꿈을 정리한 원문입니다.</small>
      <dl><dt>검토 범위</dt><dd>{(service && purposeName(service)) || PURPOSES[purpose]}</dd>
        <dt>요청</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{saved.input.request}</dd></dl>
      {saved.input.documents.map((doc, index) => <details key={saved.sourceVersionIds[index]}><summary>자료 {index + 1} · {doc.title}</summary><p>{doc.text}</p></details>)}
      {saved.input.criteria.map(item => <details key={item.title}><summary>검토 기준 · {item.title}</summary><small>{item.source}</small><p>{item.text}</p></details>)}
      {missing && <p className={styles.reviewWarning}>{!saved.input.documents.length ? '원문이 없어 문장별 검토는 할 수 없습니다.' : ''} {!saved.input.criteria.length ? '별도 기준이 없어 일반 검토만 가능합니다.' : ''}</p>}
      {!pending.current && <>
      {saved.receiptId ? <>
        <p role="status">{accountAvailable ? '저장본과 검토 범위 확인 완료' : '저장본과 검토 범위 확인 완료 · AI 미실행'}</p>
        {matching && <button className={styles.outline} onClick={() => onInspect(matching, { version, manifestId: saved.manifestId, sourceVersionIds: saved.sourceVersionIds })}>저장 원문 인용·비교</button>}
        {matching && saved.mockAvailable && (!run || run.status === 'cancelled') &&
          <button className={styles.outline} disabled={disabled} onClick={() => update('run')}>모의 접수</button>}
      </> : <>
        {missing && <label className={styles.consentCheck}><input type="checkbox" checked={ack} disabled={disabled || !matching} onChange={event => setAck(event.target.checked)} />자료가 부족해 검토 범위가 제한됨을 확인했습니다.</label>}
        {(!storageMode || accountAvailable) && <button className={styles.primary} disabled={disabled || !matching || (missing && !ack)} onClick={() => update('receipt')}>저장본과 검토 범위 확정</button>}
      </>}
      {run && <p role="status">{!run.current && '이전 저장본 · '}{runLabels[run.status]}</p>}
      {run?.status === 'accepted' && <button className={styles.outline} disabled={disabled} onClick={() => update('cancel')}>모의 접수 취소</button>}
      <small>{saved.mockAvailable ? '모의 접수는 상태만 기록합니다. AI 전송·과금은 없습니다.' : accountAvailable ? 'AI 전송은 범위를 확인하고 별도로 동의할 때만 진행합니다.' : '현재 AI 실행과 모의 접수는 지원하지 않습니다.'}</small>
      {matching && format && saved.receiptId && saved.mockAvailable && !saved.checkId && <>
        <p><b>{format.title}</b> · 자료에 적은 수치를 규칙으로 대조합니다.</p>
        <details open={!saved.input.documents.length}><summary>입력 형식</summary>
          <p>같은 고객군의 실적을 한 자료에 항목별로 한 줄씩 입력해 주세요. 미확인 항목을 0으로 입력하면 결과가 달라집니다.</p>
          <p>{['대상: 고객군 이름', '관찰 기간: 30일', ...format.labels.map(label => label + ': [수치]' + format.unit)].join('\n')}</p>
        </details>
        <button className={styles.primary} disabled={disabled || !saved.input.documents.length || run?.status === 'accepted' || run?.status === 'reconciling'}
          onClick={() => update('check')}>{version > 1 ? '수정본 근거 점검' : '자료 근거 점검'}</button>
        {saved.criterion && <button className={styles.outline}
          disabled={disabled || !saved.input.documents.length || run?.status === 'accepted' || run?.status === 'reconciling'}
          onClick={() => update('check', saved.criterion?.versionId)}>
          {saved.criterion.title} v{saved.criterion.number} 기준으로 점검
        </button>}
        <button className={styles.quiet} onClick={() => onEdit(0)}>자료 작성</button>
      </>}
      </>}
    </>}
  </section>;
}

export class RequestRejected extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}
