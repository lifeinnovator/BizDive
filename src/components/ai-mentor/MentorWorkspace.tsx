'use client';

import { useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BriefcaseBusiness, Lightbulb, Menu, Plus, Search, X, PanelRight } from 'lucide-react';
import { confirmRevision, LIMITS, PURPOSES, SERVICES, validateDraft, type Criteria, type Draft, type Field, type Material, type Purpose, type Revision } from '@/lib/ai-mentor/draft';
import type { Excerpt } from '@/lib/ai-mentor/document-review';
import type { LocalDocumentReview } from '@/lib/ai-mentor/local-document-review';
import type { Document16Mode } from '@/lib/ai-mentor/document16';
import DocumentReviewPanel from './DocumentReviewPanel';
import AccountStorage from './AccountStorage';
import BusinessIntake, { initialIntake, IntakeSummary } from './BusinessIntake';
import PreliminaryDiagnosis from './PreliminaryDiagnosis';
import ConsultationAdvice from './ConsultationAdvice';
import ConsultationTransfer from './ConsultationTransfer';
import type { TrialMode } from '@/lib/ai-mentor/consultation-transfer';
import ConsultationReplay from './ConsultationReplay';
import { snapshotOf } from '@/lib/ai-mentor/consultation-profile';
import type { PreliminaryContext } from '@/lib/ai-mentor/preliminary-selection';
import type { ReplayCase } from '@/lib/ai-mentor/consultation-advice';
import intakeStyles from './BusinessIntake.module.css';
import { decide, prepareConsultation, readRequest, type Advice } from '@/lib/ai-mentor/consultation-advice';
import { DecisionGuide, FeaturedDecisions } from './DecisionGuide';
import { reviewFormat } from '@/lib/ai-mentor/review-format';
import { decisions, matchesDecision, purposeName, fieldName } from '@/lib/ai-mentor/decision-guide';
import type { StorageSession } from '@/lib/ai-mentor/account-storage';
import styles from './MentorWorkspace.module.css';

type View = 'home' | 'draft' | Field;
const subscribeReady = () => () => {};
const clientReady = () => true;
const serverNotReady = () => false;

// Keep entry prompts separate from the service catalog and saved input contract.
const startingPoint: Record<string, string> = {
  diagnosis: '최근 달라진 경영 상황',
  revenue: '매출 또는 이익의 변화 방향',
  market: '목표 고객과 제공 가치',
  strategy: '결정할 사안과 목표',
  operations: '업무 지연이나 재작업 사례',
  viability: '사업 아이템과 예상 수익 방식',
  sales: '문의 또는 계약의 변화',
  idea: '예상 고객과 해결하려는 문제',
  plan: '계획서의 작성 목적 또는 검토할 부분',
  grant: '신청 분야 또는 검토할 문단',
  swot: '분석할 사업의 목표',
  bmc: '비용을 지불하는 고객과 제공 가치',
  lean: '고객이 겪는 불편 사례',
  ir: 'IR 자료의 검토 목적 또는 확인이 필요한 부분',
  startup: '현재 창업 단계와 고민',
};

type HistoryRow = Pick<Draft, 'serviceId' | 'purpose'> & { consultationId: string; lastOwnerActionAt: number };
const activity = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  timeZone: 'Asia/Seoul', hourCycle: 'h23',
});

function ConsultationHistory() {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready' | 'denied'>('loading');

  async function load(after: string | null) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setStatus('loading');
    if (!after) { setRows([]); setCursor(null); }
    try {
      const url = new URL('/api/ai/consultations', location.origin);
      if (after) url.searchParams.set('cursor', after);
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      const { data } = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data?.items)) {
        setRows([]); setCursor(null);
        setStatus([401, 403].includes(response.status) ? 'denied' : 'error');
        return;
      }
      setRows(previous => after ? [...previous, ...data.items] : data.items);
      setCursor(data.nextCursor);
      setStatus('ready');
    } catch {
      if (!controller.signal.aborted) { setRows([]); setCursor(null); setStatus('error'); }
    }
  }
  return <>
    <button className={styles.quiet} aria-haspopup="dialog" onClick={() => {
      dialog.current?.showModal(); dialog.current?.scrollTo(0, 0); void load(null);
    }}>내 상담</button>
    <dialog ref={dialog} aria-labelledby="history-title" className={styles.historyDialog}
      onClose={() => { pending.current?.abort(); setRows([]); setCursor(null); }}>
      <header><div><h2 id="history-title">내 상담</h2><p>최근 활동순 · 새 탭에서 열기</p></div>
        <button className={styles.icon} aria-label="내 상담 닫기" onClick={() => dialog.current?.close()}><X size={18} /></button>
      </header>
      <ul>{rows.map(row => {
        const service = SERVICES.find(item => item.id === row.serviceId);
        return <li key={row.consultationId}>
          <a href={'/ai-mentor?from=history&consultation=' + encodeURIComponent(row.consultationId)} target="_blank" rel="noopener noreferrer"
            onClick={() => dialog.current?.close()}>
            <span><strong>{service?.title ?? PURPOSES[row.purpose]}</strong>
              <small>{service ? fieldName[service.field] : '직접 작성'} · {row.consultationId.slice(0, 6)}</small></span>
            <time dateTime={new Date(row.lastOwnerActionAt).toISOString()}>{activity.format(row.lastOwnerActionAt)}</time>
            <span className={styles.srOnly}>새 탭에서 열기</span>
          </a>
        </li>;
      })}</ul>
      <footer>
        <p role="status" className={status === 'error' || status === 'denied' ? styles.historyWarning : undefined}>{status === 'loading' ? '상담을 불러오는 중입니다.' :
          status === 'denied' ? '로그인과 상담 저장 동의를 확인해 주세요.' :
          status === 'error' ? '상담 목록을 불러오지 못했습니다.' :
          !rows.length ? cursor ? '이 구간에는 열 수 있는 상담이 없습니다.' : '저장한 상담이 없습니다.' : ''}</p>
        {(status === 'error' || status === 'denied') && <button className={styles.outline} onClick={() => void load(null)}>다시 시도</button>}
        {cursor && <button className={styles.outline} disabled={status === 'loading'} onClick={() => void load(cursor)}>이전 상담 더 보기</button>}
      </footer>
    </dialog>
  </>;
}

export default function MentorWorkspace({ summary, localPreview, initialDraft, storage, examples, trialMode, document16Mode, document16Replay }: { summary?: string | null; localPreview: boolean; initialDraft?: Draft; storage?: StorageSession; trialMode?:TrialMode; examples?: ReplayCase[]; document16Mode?:Document16Mode; document16Replay?:boolean }) {
  const ready = useSyncExternalStore(subscribeReady, clientReady, serverNotReady);
  const [view, setView] = useState<View>(initialDraft ? 'draft' : 'home');
  const [suggestion, setSuggestion] = useState(summary);
  const [request, setRequest] = useState(initialDraft?.request ?? '');
  const [purpose, setPurpose] = useState<Purpose>(initialDraft?.purpose ?? 'consult');
  const [serviceId, setServiceId] = useState<string | null>(initialDraft?.serviceId ?? null);
  const [materials, setMaterials] = useState<readonly Material[]>(initialDraft?.materials ?? []);
  const [criteria, setCriteria] = useState<Criteria | null>(initialDraft?.criteria ?? null);
  const [storageSession, setStorageSession] = useState(storage);
  const [storageEpoch, setStorageEpoch] = useState(0), [saving, setSaving] = useState(false);
  const [panelMode, setPanelMode] = useState<'edit' | 'source' | 'compare'>('edit');
  const [sourceId, setSourceId] = useState('');
  const [excerpts, setExcerpts] = useState<readonly Excerpt[]>([]);
  const [localDocumentReviews, setLocalDocumentReviews] = useState<readonly LocalDocumentReview[]>([]);
  const [revisions, setRevisions] = useState<readonly Revision[]>([]);
  const [selectedRevision, setSelectedRevision] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<'idle' | 'loading' | 'auth' | 'disabled' | 'unavailable'>('idle');
  const menu = useRef<HTMLDialogElement>(null);
  const discard = useRef<HTMLDialogElement>(null);
  const requestInput = useRef<HTMLTextAreaElement>(null);
  const service = SERVICES.find(item => item.id === serviceId);
  // Service IDs determine availability only. Never infer intent from the route or free text.
  const [checkSelected, setCheckSelected] = useState(false);
  const [intake, setIntake] = useState(initialIntake);
  const [preliminary, setPreliminary] = useState<PreliminaryContext>({version:'bd-preliminary-v1',items:[]});
  const [advice, setAdvice] = useState<Advice | null>(null);
  const linked = intake.linked;
  const [example,setExample] = useState<ReplayCase|null>(null);
  const canCompare = localPreview && !storage && !serviceId && purpose === 'consult' &&
    !materials.length && !criteria && !revisions.length && examples;
  const transferInput = trialMode && canCompare && !example && advice && linked?.facts.scope==='주력사업' && !linked.metrics
    && Object.keys(linked.facts).length===6 && request===request.trim() ? prepareConsultation(request,linked) : null;
  const matches = example && canCompare && request === example.input.request &&
    JSON.stringify(prepareConsultation(request,linked)) === JSON.stringify(example.input);
  const alternate = matches && examples?.find(row=>row.input.request===request && row.id!==example.id);
  function chooseExample(item:ReplayCase) {
    const {selected}=item.input;
    const summary = selected.topic ? snapshotOf({...selected,scope:'주력사업'},intake.sequence+1) : undefined;
    setIntake(summary ? {form:{...initialIntake.form,...summary.facts},sequence:summary.sequence,open:false,summary,linked:summary} : initialIntake);
    setAdvice(null); setExample(item); setRequest(item.input.request);
    setError(null); setPanel(false); setView('draft');
  }
  const topics = purpose !== 'consult' ? [] : serviceId === 'sales' ? ['영업'] : serviceId === 'startup' ? ['첫 고객'] : !serviceId ? ['영업', '첫 고객'] : [];
  const available = storage?.mockAvailable && reviewFormat(serviceId);
  const check = checkSelected && available;
  const draft: Draft = { request, purpose, serviceId, materials, criteria };
  const revision = selectedRevision === null ? null : revisions.find(item => item.sequence === selectedRevision);
  const catalog = SERVICES.filter(item => item.field === view && `${item.title} ${item.description} ${item.inputs} ${item.methods}`.toLocaleLowerCase('ko').includes(query.trim().toLocaleLowerCase('ko')));

  function navigate(next: View) {
    setView(next); setQuery(''); menu.current?.close();
  }
  function newDraft() {
    if (saving) return;
    if (request || materials.length || revisions.length || criteria || intake.form !== initialIntake.form) discard.current?.showModal();
    else resetDraft();
  }
  function resetDraft() {
    setSuggestion(null);
    if (saving) return;
    setAdvice(null);
    setExample(null);
    setIntake(initialIntake);
    setPreliminary({version:'bd-preliminary-v1',items:[]});
    setCheckSelected(false);
    setStorageSession(current => current ? { ...current, consultationId: null, revision: 0 } : undefined);
    setStorageEpoch(current => current + 1);
    if (storage) window.history.replaceState(null, '', '/ai-mentor');
    setRequest(''); setMaterials([]); setRevisions([]); setSelectedRevision(null);
    setPurpose('consult'); setServiceId(null); setPanel(false); setError(null);
    setCriteria(null); setExcerpts([]); setLocalDocumentReviews([]); setSourceId(''); setPanelMode('edit');
    discard.current?.close(); navigate('home');
  }
  function resetIntakeLink() {
    setExample(null);
    setAdvice(null);
    setPreliminary({version:'bd-preliminary-v1',items:[]});
    setIntake(current => current.form === initialIntake.form ? current : {
      form: { ...current.form, topic: '', sameCohort: false }, sequence: current.sequence, open: current.open,
    });
    setSelectedRevision(null);
  }
  function chooseService(id: string, question?: string) {
    const selected = SERVICES.find(item => item.id === id);
    if (!selected) return;
    if (serviceId !== id || purpose !== selected.purpose) resetIntakeLink();
    else setAdvice(null);
    setCheckSelected(false);
    if (!request.trim() && question) setRequest(question);
    setServiceId(id); setPurpose(selected.purpose); setSelectedRevision(null); setPanel(false); setError(null); navigate('home');
    requestAnimationFrame(() => requestInput.current?.focus());
  }
  function changePurpose(next: Purpose) {
    if (purpose !== next) resetIntakeLink();
    setCheckSelected(false);
    setPurpose(next); setError(null);
    if (service?.purpose !== next) setServiceId(null);
  }
  function review(event: FormEvent) {
    event.preventDefault();
    const issue = validateDraft(draft); setError(issue);
    if (issue) { if (!request.trim()) requestInput.current?.focus(); return; }
    setExample(null);
    if (localPreview && !advice) {
      const input = prepareConsultation(request, linked, serviceId, purpose);
      if (input) setAdvice(decide(input, readRequest(input)));
    }
    setView('draft'); setSelectedRevision(null); setPanel(false); setPanelMode('edit');
  }
  function confirm() {
    const issue = validateDraft(draft); setError(issue);
    if (issue) return;
    setExample(null);
    const next = confirmRevision(draft, revisions, undefined, linked);
    setRevisions(next); setSelectedRevision(next.length); setPanel(true); setPanelMode('source');
  }
  function addMaterial() {
    setExample(null);
    if (materials.length >= LIMITS.documents) return;
    setMaterials([...materials, { id: crypto.randomUUID(), title: '', text: '' }]); setSelectedRevision(null); setPanel(true); setPanelMode('edit'); setError(null);
  }
  function updateMaterial(index: number, field: keyof Material, value: string) {
    setMaterials(materials.map((item, position) => position === index ? { ...item, [field]: value } : item));
    setSelectedRevision(null); setError(null);
  }
  function enterToReview(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
      event.preventDefault(); event.currentTarget.form?.requestSubmit();
    }
  }
  function showPanel(mode: typeof panelMode) {
    setPanelMode(mode); setPanel(true);
    if (mode === 'edit') setSelectedRevision(null);
    else if (selectedRevision === null) setSelectedRevision(revisions.at(-1)?.sequence ?? null);
  }
  async function checkConnection() {
    if (connection === 'loading') return;
    setConnection('loading');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/api/ai/capabilities', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      if (response.status === 401) { setConnection('auth'); return; }
      if (!response.ok) { setConnection('unavailable'); return; }
      const result: unknown = await response.json();
      const disabled = typeof result === 'object' && result !== null && 'mode' in result && result.mode === 'disabled';
      setConnection(disabled ? 'disabled' : 'unavailable');
    } catch { setConnection('unavailable'); }
    finally { clearTimeout(timer); }
  }

  const navigation = <>
      <button className={styles.brand} onClick={() => navigate('home')} aria-label="BizDive 상담 홈"><Image src="/favicon.png" width={28} height={28} alt="" />BizDive</button>
      <nav className={styles.navigation} aria-label="작업 탐색">
        <button onClick={newDraft} disabled={saving} aria-current={view === 'home' ? 'page' : undefined}><Plus size={17} aria-hidden />새 상담</button>
        <button aria-current={view === 'consulting' ? 'page' : undefined} onClick={() => navigate('consulting')}><BriefcaseBusiness size={17} aria-hidden />경영컨설팅</button>
        <button aria-current={view === 'mentoring' ? 'page' : undefined} onClick={() => navigate('mentoring')}><Lightbulb size={17} aria-hidden />창업멘토링</button>
      </nav>
      <div className={styles.history}><p>이 탭의 작성 내용</p>{request ? <button onClick={() => navigate('draft')}>{request.slice(0, 36)}<small>{revisions.length ? `확인한 버전 ${revisions.length}개` : '작성 중'}</small></button> : <span>작성한 내용이 없습니다.</span>}</div>
      <nav className={styles.secondary} aria-label="연관 서비스"><Link href="/diagnosis">기업진단</Link><Link href="/dashboard">MY BizDive</Link><Link href="/">BizDive 소개</Link></nav>
    </>;

  return <div className={styles.app}>
    <a className={styles.skip} href="#mentor-main">본문으로</a>
    <div className={styles.notice}>{storageSession?.environment?'상담 저장':localPreview || storage ? '로컬 개발 검증본' : '개발 검증본'}<span>{storageSession?.environment?(storageSession.accountAvailable?'계정 저장 · 별도 동의 후 OpenAI 전송':'계정 저장 · AI 실행 및 전송 미연결'):storage ? storageSession?.accountMode === 'provider' ? '로컬 계정 저장 · 별도 동의 후 OpenAI 전송' : storageSession?.accountMode === 'simulation' ? '로컬 계정 저장 · 모의 실행만' : '로컬 계정 저장 · AI 전송 없음' : document16Mode ? document16Mode==='provider' ? '합성 문단 시험 · 별도 동의 후 OpenAI 전송' : document16Replay ? '저장된 합성 응답 재검증 · 새 전송 없음' : '합성 문단 모의 시험 · 외부 전송 없음' : trialMode ? '합성 시험 전용 · 별도 확인 후 전송' : '입력 정리만 가능 · AI·서버 저장 미연결'}</span>{!storage && !trialMode && !document16Mode && <button onClick={checkConnection} disabled={connection === 'loading'}>{connection === 'loading' ? '확인 중' : '서버 상태 확인'}</button>}<span role="status">{connection === 'auth' ? '로그인 후 서버 연결을 확인할 수 있습니다. 작성 내용은 유지됩니다.' : connection === 'disabled' ? '서버 연결 확인 · 실행과 저장은 비활성입니다.' : connection === 'unavailable' ? '서버 상태를 확인할 수 없습니다. 작성 내용은 유지됩니다.' : ''}</span></div>
    <aside className={styles.sidebar}>{navigation}</aside>
    <div className={styles.content}>
      <header className={styles.toolbar}>
        <div><button className={`${styles.icon} ${styles.menuButton}`} aria-label="작업 탐색 열기" onClick={() => menu.current?.showModal()}><Menu size={20} /></button><h1>{view === 'home' ? '새 상담' : view === 'draft' ? '상담 요청' : view === 'consulting' ? '경영컨설팅' : '창업멘토링'}</h1></div>
        <div>{storage && <ConsultationHistory />}
          <button className={styles.quiet} onClick={() => setPanel(!panel)} aria-expanded={panel} aria-controls="mentor-materials"><PanelRight size={16} aria-hidden />자료 {materials.length ? materials.length : ''}</button>
        </div>
      </header>
      <div className={`${styles.workspace} ${panel ? styles.withPanel : ''} ${panel && panelMode !== 'edit' ? styles.withReviewPanel : ''}`}>
        <main id="mentor-main" className={styles.main} tabIndex={-1}>
          {view === 'consulting' || view === 'mentoring' ? <section className={styles.catalog}>
            <h2>{view === 'consulting' ? '경영컨설팅' : '창업멘토링'}</h2>
            <p>{view === 'consulting' ? '검토가 필요한 경영 과제를 선택해 주세요.' : '창업 단계에 맞는 검토 과제를 선택해 주세요.'}</p>
            <label className={styles.search}><Search size={18} aria-hidden /><span className={styles.srOnly}>상담 업무 검색</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={view === 'consulting' ? '시장조사, 상품기획, 투자·IR' : '첫 유료 고객, 지원사업, BMC'} /></label>
            <DecisionGuide key={view} field={view} query={query} select={chooseService} />
            {!!catalog.length && <h3 className={styles.count} role="status">업무별로 찾기 · {catalog.length}개 업무</h3>}
            <div className={styles.serviceGrid}>{catalog.map(item => <article key={item.id}>
              <h3>{item.title}</h3><p>{item.description}</p>
              <dl><dt>상담 시작</dt><dd>{startingPoint[item.id]}</dd><dt>검토 내용</dt><dd>{item.output}</dd></dl>
              <details><summary>분석 방법</summary><p>{item.methods}</p></details>
              <button className={styles.outline} onClick={() => chooseService(item.id)}>이 업무로 상담</button>
            </article>)}</div>
            {!catalog.length && !decisions[view].some(item => matchesDecision(item, query)) && <p>검색어에 맞는 업무가 없습니다. 다른 단어로 검색해 주세요.</p>}
          </section> : <section className={styles.composition}>
            {view === 'home' ? storageSession?.environment ? <header className={styles.hero}><h2>지금 어떤 고민이 있으세요?</h2><p>영업이나 첫 고객 확보에 관해 물어보세요. 회사명과 연락처는 빼 주세요.</p></header> : <header className={styles.hero}><h2>창업과 기업경영을 위한<br />전문 AI 컨설팅·멘토링</h2><p>경영·창업 상담 주제를 선택하거나 요청 내용을 입력해 주세요.</p></header> : <header className={styles.draftHeading}>
              <h2>검토할 내용</h2>
              {initialDraft && storageSession?.consultationId && storageSession.consultationId === storage?.consultationId
                ? <div className={styles.reopen}>
                    <button type="submit" form="saved-result-lookup" className={styles.primary} disabled={saving || !ready}>저장된 결과와 근거 확인</button>
                    <small>새로 분석하지 않습니다.</small>
                  </div>
                : <p>상담 요청을 확인해 주세요. 자료는 필요한 경우에만 추가하세요.</p>}
            </header>}
            {view === 'draft' && storageSession?.environment && <p className={styles.summary7}>
              {storageSession.consultationId ? '기존 응답은 아래 ‘저장된 상담 결과 확인’에서 다시 볼 수 있습니다.' : '아래에서 계정에 저장한 뒤 저장본과 검토 범위를 확정하세요. 마지막에 전송할 내용을 확인할 수 있습니다.'}
            </p>}
            {view === 'draft' && example && alternate && <ConsultationReplay key={example.id} item={example} alternate={alternate} choose={chooseExample} />}
            {view === 'draft' && advice && (transferInput && transferInput.request===request && trialMode
              ? <ConsultationTransfer key={JSON.stringify([linked?.sequence,transferInput])} input={transferInput} mode={trialMode} fallback={<ConsultationAdvice initial={advice} />} />
              : <ConsultationAdvice initial={advice} />)}
            {service && <div className={styles.selected}><div><strong>{fieldName[service.field]} · {service.title}</strong>{view === 'home' && <p>상담 시작: {startingPoint[service.id]}</p>}</div><button className={styles.icon} aria-label="선택 업무 해제" onClick={() => { resetIntakeLink(); setCheckSelected(false); setServiceId(null); }}><X size={16} /></button></div>}
            <div className={styles.purposes} aria-label="상담 목적">{(Object.keys(PURPOSES) as Purpose[]).map(item => <button key={item} aria-pressed={purpose === item} onClick={() => changePurpose(item)}>{(service?.purpose === item && purposeName(service)) || PURPOSES[item]}</button>)}</div>
            {suggestion && !storageSession?.consultationId && <section className={styles.summary7} aria-label="선택한 7D 진단">
              <strong>내 진단을 상담에 활용할까요?</strong>
              <p>{suggestion}</p>
              <p>추가한 문장은 직접 수정하거나 지울 수 있습니다. 저장 후 별도로 동의해야 AI에 전송됩니다.</p>
              <button type="button" className={styles.outline} disabled={saving || request.includes(suggestion) || request.length + suggestion.length + 1 > LIMITS.request}
                onClick={() => { setRequest(text => [text.trim(), suggestion].filter(Boolean).join('\n')); setAdvice(null); setSelectedRevision(null); setError(null); requestInput.current?.focus(); }}>
                {request.includes(suggestion) ? '상담문에 추가됨' : '7D 요약을 상담문에 추가'}
              </button>
            </section>}
            <form className={styles.composer} onSubmit={review}>
              <label className={styles.srOnly} htmlFor="mentor-request">상담할 내용</label>
              <textarea id="mentor-request" ref={requestInput} value={request} onChange={event => { setExample(null); setAdvice(null); setCheckSelected(false); setPreliminary({version:'bd-preliminary-v1',items:[]}); setRequest(event.target.value); setSelectedRevision(null); setError(null); }} onKeyDown={enterToReview} placeholder="검토할 과제와 현재 상황을 입력해 주세요." rows={view === 'draft' ? 7 : 4} aria-describedby="mentor-error mentor-input-note" />
              <div className={styles.composerActions}><button type="button" className={styles.quiet} onClick={addMaterial} disabled={materials.length >= LIMITS.documents}><Plus size={16} aria-hidden />자료 추가</button><span>{request.length.toLocaleString('ko')} / 4,000</span><button className={styles.primary} type="submit">내용 확인</button></div>
            </form>
            <p id="mentor-error" className={styles.error} role="alert">{error}</p>
            {view==='home' && canCompare && !request && intake.form===initialIntake.form && <details className={intakeStyles.examples}>
              <summary>기초진단 연결 전후의 AI 답변 비교</summary>
              <small>합성 사례로 이전에 받은 답변을 확인합니다. 직접 작성한 상담은 이 탭의 규칙으로만 안내합니다.</small>
              <div className={intakeStyles.actions}>{examples.filter(row=>!row.input.selected.topic).map(row=>
                <button className={styles.outline} key={row.id} onClick={()=>chooseExample(row)}>{row.id==='sales-A'?'영업 · 유료 전환':'창업 · 첫 고객'}</button>)}</div>
            </details>}
            {(storage || localPreview) && <BusinessIntake trial={!!trialMode} showAdvice={!advice && !example} state={intake} topics={topics} update={next => {
              if (next.linked !== linked || next.form !== intake.form) setExample(null);
              if (next.linked !== linked || next.form !== intake.form) setPreliminary({version:'bd-preliminary-v1',items:[]});
              if (next.linked !== linked) { setAdvice(null); setSelectedRevision(null); }
              setIntake(next);
            }} />}
            {localPreview && !storage && <PreliminaryDiagnosis key={JSON.stringify([storageEpoch, serviceId, purpose, intake.form.topic, intake.form.scope, intake.form.age, intake.form.sector, intake.form.industry, intake.form.activity, intake.form.other, intake.form.phase, intake.form.buyer, intake.form.revenue, intake.form.customRevenue])} form={intake.form} />}
            {storageSession?.accountVersion==='21' && linked && <PreliminaryDiagnosis key={JSON.stringify([storageEpoch,serviceId,purpose,request,linked])}
              form={{...initialIntake.form,...linked.facts}} onSelection={setPreliminary} />}
            {available && <div className={styles.sourceSelect}>
              <label htmlFor="mentor-check">자료 수치 점검 (선택)</label>
              <select id="mentor-check" value={checkSelected ? available.kind : ''} onChange={event => setCheckSelected(event.target.value === available.kind)}>
                <option value="">선택 안 함</option>
                <option value={available.kind}>{available.title}</option>
              </select>
            </div>}
            <p id="mentor-input-note" className={styles.inputNote}>{storage ? `저장하지 않은 수정 내용과 이 탭의 입력 버전은 새로고침하면 사라집니다. ${storageSession?.consultationId ? '최근 저장본은 ‘내 상담’에서 열 수 있습니다.' : '저장한 내용은 ‘내 상담’에서 다시 열 수 있습니다.'}` : trialMode ? '시험용 합성 문장만 입력해 주세요. 내용 확인만으로 전송되지 않습니다.' : '작성 내용은 이 탭에만 유지됩니다. 새로고침하거나 닫으면 사라집니다.'}</p>
            {purpose === 'plan' && <button className={styles.quiet} onClick={() => showPanel('edit')}>{criteria ? `검토 기준: ${criteria.title || '작성 중'}` : '검토 기준 추가'}</button>}
            {view === 'home' ? <>{!service && <FeaturedDecisions select={chooseService} />}<div className={styles.discover}><button onClick={() => navigate('consulting')}>경영컨설팅 업무</button><button onClick={() => navigate('mentoring')}>창업멘토링 업무</button></div></> : <div className={styles.confirmation}>
              <dl><dt>상담 목적</dt><dd>{(service && purposeName(service)) || PURPOSES[purpose]}</dd><dt>자료</dt><dd>{materials.length ? `${materials.length}개` : '추가한 자료 없음'}</dd><dt>검토 기준</dt><dd>{criteria?.title ?? '별도 기준 없음'}</dd></dl>
              {linked && <p>선택한 기초정보를 이 탭의 입력 사본에 포함합니다. 계정 저장은 별도로 선택해야 합니다.</p>}
              <div><button className={styles.primary} onClick={confirm}>입력 확정</button><button className={styles.outline} disabled title={storageSession?.accountAvailable?'저장본 확인 후 별도 동의로 AI 상담을 진행할 수 있습니다.':'실제 AI 실행은 아직 연결되지 않았습니다.'}>{storageSession?.accountAvailable?'AI 상담 · 저장 후 진행':'AI 검토 · 연결 전'}</button></div>
              {localPreview && ['ir','plan','grant'].includes(serviceId ?? '') && <p className={styles.panelNote}>입력을 확정한 뒤 원문에서 문단 하나를 선택해 로컬 문장 점검을 할 수 있습니다.</p>}
              <p role="status">{revisions.length ? `${revisions.length}개 입력 버전이 이 탭에 유지됩니다.` : '입력 확정은 AI 전송이나 서버 저장을 실행하지 않습니다.'}</p>
              {revisions.length > 0 && <div><button className={styles.quiet} onClick={() => showPanel('source')}>확정 원문 보기</button><button className={styles.quiet} onClick={() => showPanel('compare')}>입력 변경 비교</button></div>}
            </div>}
          </section>}
          {storageSession && <div className={styles.storageContainer} hidden={view !== 'draft'}>
          {intake.form !== initialIntake.form && <p className={styles.panelNote}>{storageSession.accountAvailable
            ? '기초정보는 기본 저장하지 않습니다. 별도로 동의한 경우에만 이번 상담 입력과 함께 사본을 저장합니다.'
            : '계정 저장·복원 및 저장본 검토 대상은 요청·자료·검토 기준뿐입니다. 기초 경영정보는 제외됩니다.'}</p>}

          <AccountStorage key={storageEpoch} draft={draft} session={storageSession} linked={linked} preliminary={storageSession.accountVersion==='21' ? preliminary : undefined} checkSelected={!!check} onBusy={setSaving} onEdit={index => {
            if (!materials.length) addMaterial(); else showPanel('edit');
            requestAnimationFrame(() => document.getElementById(materials.length ? `material-text-${index}` : 'material-title-0')?.focus());
          }} onInspect={(normalized, source) => {
            const next = confirmRevision(normalized, revisions, source);
            setRevisions(next); setSelectedRevision(next.length); setPanel(true); setPanelMode('source');
          }} onSaved={saved => {
            setStorageSession(current => current ? { ...current, ...saved } : undefined);
            window.history.replaceState(null, '', `/ai-mentor?consultation=${encodeURIComponent(saved.consultationId)}`);
          }} /></div>}
        </main>
        {panel && <aside id="mentor-materials" className={styles.panel} aria-label="상담 자료">
          <header><h2>상담 자료</h2><button className={styles.icon} aria-label="자료 닫기" onClick={() => setPanel(false)}><X size={18} /></button></header>
          <div className={styles.panelModes} role="group" aria-label="자료 보기"><button aria-pressed={panelMode === 'edit'} onClick={() => showPanel('edit')}>작성</button><button aria-pressed={panelMode === 'source'} onClick={() => showPanel('source')}>원문</button><button aria-pressed={panelMode === 'compare'} onClick={() => showPanel('compare')}>변경 비교</button></div>
          <div className={styles.panelBody}>
            {panelMode === 'source' && revision?.tabIntake && <details className={styles.criteriaSnapshot}>
              <summary>{revision.sequence}차 입력 · 경영정보 사본 (이 탭 전용)</summary>
              <IntakeSummary showAdvice={!advice} snapshot={revision.tabIntake} />
            </details>}
            {revisions.length > 0 && panelMode !== 'compare' && <section className={styles.versions}><label htmlFor="mentor-version">입력 버전</label><select id="mentor-version" value={selectedRevision ?? ''} onChange={event => setSelectedRevision(event.target.value ? Number(event.target.value) : null)}><option value="">현재 작성 내용</option>{revisions.map(item => <option key={item.sequence} value={item.sequence}>{item.sequence}차 입력</option>)}</select></section>}
            {panelMode !== 'edit' ? <DocumentReviewPanel key={panelMode} mode={panelMode} revisions={revisions} revision={revision} excerpts={excerpts} onExcerpts={setExcerpts} sourceId={sourceId} onSource={(sequence, id) => { setSelectedRevision(sequence); setSourceId(id); }} document16Mode={document16Mode} document16Replay={document16Replay} localReview={localPreview && !storage && revision && revision.sequence === revisions.at(-1)?.sequence && ['ir','plan','grant'].includes(serviceId ?? '') && revision.serviceId === serviceId && revision.purpose === purpose && revision.request === request && JSON.stringify(revision.criteria) === JSON.stringify(criteria) && JSON.stringify(revision.materials) === JSON.stringify(materials) ? { reviews:localDocumentReviews, onReviews:setLocalDocumentReviews } : undefined} /> : revision ? <section className={styles.snapshot}><h3>{revision.sequence}차 입력</h3><small>{PURPOSES[revision.purpose]} · 확정한 내용</small><p>{revision.request}</p>{revision.materials.map(item => <details key={item.id}><summary>{item.title}</summary><p>{item.text}</p></details>)}{revision.criteria && <details><summary>{revision.criteria.title}</summary><small>{revision.criteria.source}</small><p>{revision.criteria.text}</p></details>}<button className={styles.outline} onClick={() => setSelectedRevision(null)}>현재 작성 내용</button></section> : <>
              <p className={styles.panelNote}>검토할 문단 하나만 텍스트로 붙여 넣어도 됩니다. 개인정보·민감정보는 제외해 주세요.</p>
              {check && <details className={styles.criteriaSnapshot}>
                <summary>{check.title} · 수치 입력 형식</summary>
                <p>동일한 대상의 실적을 한 자료에 항목별로 한 줄씩 입력해 주세요. 아래 수치는 형식 안내용 예시입니다.</p>
                <p>{['대상: 국내 거래처', '관찰 기간: 30일', ...check.labels.map((label, index) => label + ': ' + [10, 6, 4][index] + check.unit)].join('\n')}</p>
              </details>}
              {materials.map((item, index) => <fieldset className={styles.material} key={item.id}><legend>자료 {index + 1}</legend><label htmlFor={`material-title-${index}`}>자료 제목</label><input id={`material-title-${index}`} value={item.title} onChange={event => updateMaterial(index, 'title', event.target.value)} /><label htmlFor={`material-text-${index}`}>자료 본문</label><textarea id={`material-text-${index}`} rows={9} value={item.text} onChange={event => updateMaterial(index, 'text', event.target.value)} /><button className={styles.quiet} onClick={() => { setMaterials(materials.filter((_, position) => position !== index)); setError(null); }}>자료 삭제</button></fieldset>)}
              <button className={styles.outline} onClick={addMaterial} disabled={materials.length >= LIMITS.documents}><Plus size={16} aria-hidden />텍스트 자료 추가</button>
              <section className={styles.criteriaEditor} aria-label="검토 기준 작성"><h3>검토 기준</h3>{criteria ? <>
                <p className={styles.panelNote}>제출처·연도와 기준의 출처를 함께 입력하세요. 입력만으로 공식성이나 사용 권리가 검증되지는 않습니다.</p>
                <label htmlFor="mentor-criteria-title">기준 제목</label><input id="mentor-criteria-title" value={criteria.title} onChange={event => { setCriteria({ ...criteria, title: event.target.value }); setError(null); }} />
                <label htmlFor="mentor-criteria-source">기준 출처</label><input id="mentor-criteria-source" value={criteria.source} placeholder="예: 2026년 ○○사업 공고, 평가기준 3쪽" onChange={event => { setCriteria({ ...criteria, source: event.target.value }); setError(null); }} />
                <label htmlFor="mentor-criteria-text">기준 본문</label><textarea id="mentor-criteria-text" rows={7} value={criteria.text} onChange={event => { setCriteria({ ...criteria, text: event.target.value }); setError(null); }} />
                <p className={styles.panelNote}>{criteria.text.length.toLocaleString('ko')} / 10,000</p><button className={styles.quiet} onClick={() => { setCriteria(null); setError(null); }}>기준 제외</button>
              </> : <><p className={styles.panelNote}>공고나 평가기준이 없다면 별도 기준 없이 일반 검토를 준비할 수 있습니다.</p><button className={styles.outline} onClick={() => setCriteria({ title: '', source: '', text: '' })}>기준 입력</button></>}</section>
            </>}
          </div>
        </aside>}
      </div>
    </div>
    <dialog className={styles.menuDialog} ref={menu} aria-label="작업 탐색 메뉴"><button className={styles.icon} aria-label="작업 탐색 닫기" onClick={() => menu.current?.close()}><X size={20} /></button>{navigation}</dialog>
    <dialog className={styles.discardDialog} ref={discard} aria-labelledby="mentor-discard-title"><h2 id="mentor-discard-title">새 상담을 작성하시겠습니까?</h2><p>현재 요청·자료와 이 탭의 입력 버전이 삭제됩니다.{storage && (storageSession?.environment?' 이미 계정에 저장한 자료는 삭제하지 않습니다. 저장본은 ‘내 상담’에서 다시 열 수 있습니다.':' 이미 저장한 개발 계정 자료는 삭제하지 않습니다. 저장본은 ‘내 상담’에서 다시 열 수 있습니다.')}</p><div><button className={styles.outline} onClick={() => discard.current?.close()}>계속 작성</button><button className={styles.primary} disabled={saving} onClick={resetDraft}>새 상담 작성</button></div></dialog>
  </div>;
}
