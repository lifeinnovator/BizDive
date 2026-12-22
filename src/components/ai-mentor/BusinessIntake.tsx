import { analyzeIntake, captureIntake, displayRate, emptyIntake, stages, states, type Intake, type IntakeForm } from '@/lib/ai-mentor/business-intake';
import { changeScope, guidance, industries, labels, revenueTypes, separateBusiness, snapshotOf, type Field, type ProfileForm, type ProfileSnapshot } from '@/lib/ai-mentor/consultation-profile';
import styles from './MentorWorkspace.module.css';
import ui from './BusinessIntake.module.css';

export type IntakeState = {
  form: ProfileForm; sequence: number; open: boolean; summary?: ProfileSnapshot;
  linked?: ProfileSnapshot; excluded?: (Field | 'metrics')[]; error?: string;
};
export const initialIntake: IntakeState = { form: emptyIntake, sequence: 0, open: false };

const count = (n: number | null) => n === null ? '미입력' : n.toLocaleString('ko') + '건';
const change = (n: number) => !n ? '동일' : (n > 0 ? '+' : '') + count(n);

function Metrics({ snapshot }: { snapshot: Intake }) {
  const { profile, readings } = snapshot;
  const result = analyzeIntake(snapshot);
  // The server candidate hashes the original analysis, including its question.
  const prompts: Record<string, string> = {
    '건수 미입력': '미입력 항목은 기록 미확인 상태입니까, 실제 실적이 0건입니까?',
    '계약이 문의보다 많습니다.': '다른 달의 문의나 중복 계약이 포함되어 있습니까?',
    '문의 0건인 달은 전환율을 계산할 수 없습니다.': '문의 실적이 있는 두 달의 기록을 확인할 수 있습니까?',
    '집계 기준 미확인': '각 월의 문의 고객을 동일한 기간 동안 추적했습니까?',
  };
  const question = !readings
    ? snapshot.dataState === 'not_applicable' ? '구매 여부를 확인할 다른 지표는 무엇입니까?' : '월별 문의와 계약 건수의 출처는 무엇입니까?'
    : result.rates ? '두 달간 유입 경로별 문의 비중과 계약 보류 사유는 어떻게 달라졌습니까?'
    : prompts[result.reason] ?? result.question;
  const context = [profile.industry, profile.stage && stages[profile.stage], profile.businessModel, profile.customers && '주요 고객: ' + profile.customers].filter(Boolean);
  return <section className={ui.summary} aria-label="문의·계약 요약">
    {context.length > 0 && <p>{context.join(' · ')}</p>}
    {result.rates ? <>
      <strong>문의 대비 계약률 {displayRate(result.points, true)}</strong>
      <div>문의 {change(result.inquiries)} · 계약 {change(result.contracts)}</div>
      <div className={ui.scale}><span>0%</span><span>100%</span></div>
    </> : <strong>비교 보류 · {snapshot.dataState === 'unknown' ? '문의·계약 실적 미확인' : result.reason}</strong>}
    {readings?.map(({ month, inquiries, contracts }, i) => <div key={month} className={ui.reading}>
      <div><b>{month}</b>{result.rates && <b>{displayRate(result.rates[i])}</b>}</div>
      {result.rates && <div className={ui.track} aria-hidden><div style={{ width: result.rates[i] + '%' }} /></div>}
      <span>계약 {count(contracts)}{result.rates ? ' ÷ ' : ' · '}문의 {count(inquiries)}{result.rates && ' × 100'}</span>
    </div>)}
    {result.rates && <p>대표가 확인한 집계 기준으로 계산했습니다. 수치만으로 원인은 알 수 없습니다.</p>}
    <div className={ui.question}><b>다음 질문</b> {question}</div>
  </section>;
}

export function IntakeSummary({ snapshot, showAdvice = true }: { snapshot: ProfileSnapshot | Intake; showAdvice?: boolean }) {
  if (!('facts' in snapshot)) return <Metrics snapshot={snapshot} />;
  const advice = showAdvice && guidance(snapshot.facts);
  return <section className={ui.summary} aria-label="연결한 기초정보">
    {advice && <div className={ui.advice} role="status">
      <b>첫 질문</b>
      <strong>{advice.question}</strong>
      <b>실행 제안</b>
      <div>{advice.action}</div>
      <small>선택한 정보에 따른 규칙 기반 안내입니다. 실제 AI 분석은 아닙니다.</small>
    </div>}
    <p>{(Object.keys(snapshot.facts) as Field[]).map(key => labels[key] + ': ' + snapshot.facts[key]).join(' · ')}</p>
    {snapshot.metrics && <Metrics snapshot={snapshot.metrics} />}
  </section>;
}

export default function BusinessIntake({ trial, showAdvice, state, update, topics }: {
  trial?:boolean; showAdvice: boolean; state: IntakeState; update: (next: IntakeState) => void; topics: string[];
}) {
  const { form, open, summary, linked, sequence, excluded = [] } = state;
  function edit(patch: Partial<ProfileForm>) {
    update({ open: true, sequence, excluded, form: { ...form, sameCohort: false, ...patch } });
  }
  function review() {
    try {
      const next = sequence + 1;
      const metrics = form.dataState === 'unanswered' ? undefined
        : captureIntake({ ...form, industry: '', customers: '', businessModel: '' }, next);
      const captured = snapshotOf(form, next, metrics);
      if (!metrics && !Object.keys(captured.facts).length) throw Error('연결할 항목을 선택하거나 기초진단을 건너뛰고 상담을 시작해 주세요.');
      update({ open: true, form, sequence: next, excluded, summary: captured });
    } catch (error) {
      update({ ...state, error: error instanceof Error ? error.message : '입력값을 확인하세요.' });
    }
  }
  function select(field: Field, options: string[]) {
    return <label>{labels[field]}<select value={form[field] || ''} onChange={e => {
      const value = e.target.value;
      if (field === 'scope' && (form.scope || separateBusiness(value))) {
        update({ open: true, sequence, excluded, form: changeScope(form, value, emptyIntake) });
      }
      else edit({ [field]: value, ...(field === 'activity' ? { other: '' } : {}) });
    }}>
      <option value="">선택 안 함</option>
      {options.map(item => <option key={item}>{item}</option>)}
    </select></label>;
  }
  function textField(field: Field, limit = 200) {
    return <label>{labels[field]}<input maxLength={limit} value={form[field] ?? ''} onChange={e => edit({ [field]: e.target.value })} /></label>;
  }
  const methods = form.revenue?.split(' · ') ?? [];
  function toggleMethod(method: string) {
    const values = methods.includes(method) ? methods.filter(item => item !== method)
      : method === '미정' ? [method] : [...methods.filter(item => item !== '미정'), method];
    edit({ revenue: values.join(' · '), customRevenue: values.includes('기타 직접 입력') ? form.customRevenue : '' });
  }
  const fields = summary ? Object.keys(summary.facts) as Field[] : [];
  function toggle(field: Field | 'metrics') {
    update({ ...state, excluded: excluded.includes(field) ? excluded.filter(item => item !== field) : [...excluded, field] });
  }
  const includedMetrics = excluded.includes('metrics') ? undefined : summary?.metrics;
  const hasSelection = includedMetrics || fields.some(field => !excluded.includes(field));
  return <section className={ui.intake} aria-label="기초 경영정보">
    <button type="button" className={ui.toggle} aria-expanded={open} onClick={() => update({ ...state, open: !open })}>
      <b>선택형 기초진단</b>
      <span>{linked ? '이 탭에 연결됨' : summary ? '연결 전' : form !== emptyIntake ? '작성 중 · 미연결' : '선택'} · {open ? '접기' : '열기'}</span>
    </button>
    {open && <div className={ui.body}>
      <p>필요한 항목만 선택하세요. {trial?'계정에 저장하지 않으며 합성 시험은 별도 전송 확인이 필요합니다.':'이 탭에서만 사용하며 계정에 저장하거나 AI에 전송하지 않습니다.'}</p>
      {summary ? <>
        {linked ? <IntakeSummary snapshot={linked} showAdvice={showAdvice} /> : <>
          <b>이번 상담에 사용할 정보</b>
          <div className={ui.grid}>{fields.map(field => <label className={ui.check} key={field}>
            <input type="checkbox" checked={!excluded.includes(field)} onChange={() => toggle(field)} />
            <span>{labels[field]}: {summary.facts[field]}</span>
          </label>)}</div>
          {summary.metrics && <label className={ui.check}>
            <input type="checkbox" checked={!!includedMetrics} onChange={() => toggle('metrics')} />문의·계약 기록
          </label>}
          {includedMetrics && <Metrics snapshot={includedMetrics} />}
        </>}
        <div className={ui.actions}>
          <button className={linked ? styles.outline : styles.primary} disabled={!hasSelection} onClick={() => {
            const omitted = fields.filter(field => excluded.includes(field));
            const selected = snapshotOf(summary.facts, sequence, includedMetrics, omitted);
            update({ ...state, linked: linked ? undefined : selected });
          }}>{linked ? '연결 해제' : '이 상담에 연결'}</button>
          <button className={styles.quiet} onClick={() => edit({})}>{linked ? '연결 해제 후 수정' : '정보 수정'}</button>
        </div>
      </> : <>
        <div className={ui.grid}>
          {topics.length > 0 && select('topic', topics)}
          {select('age', ['창업 전', '창업 후 3년 이하', '3년 초과~7년 이하', '7년 초과', '미확인'])}
          {select('sector', industries)}
          <label>업종 (직접 입력)<input maxLength={80} value={form.industry} onChange={e => edit({ industry: e.target.value })} /></label>
        </div>
        <div>
          <b>이번 사업</b>
          <p>상담할 사업을 바꾸면 회사 정보만 유지하고 사업별 입력과 수치는 초기화합니다.</p>
        </div>
        <div className={ui.grid}>
          {select('scope', ['주력사업', '다른 기존 사업', '준비 중인 신사업', '미정'])}
          {select('phase', ['문제·수요 탐색', '시제품·시범 운영', '첫 유료 거래', '반복 거래·지속 운영', '기타·미확인'])}
          {separateBusiness(form.scope) && select('activity', industries)}
          {form.activity === '기타 직접 입력' && textField('other', 80)}
          {(form.phase || form.topic || form.buyer) && select('buyer', ['개인', '기업·단체', '공공기관', '복수', '미정'])}
        </div>
        <details>
          <summary>제품·서비스와 주요 고객 직접 입력 (선택)</summary>
          <div className={ui.grid}>{textField('businessModel')}{textField('customers')}</div>
        </details>
        <details>
          <summary>수익 방식 · {form.revenue || '복수 선택 가능'}</summary>
          <div className={ui.grid}>{revenueTypes.map(item => <label key={item} className={ui.check}>
            <input type="checkbox" checked={methods.includes(item)} onChange={() => toggleMethod(item)} />{item}
          </label>)}</div>
          {methods.includes('기타 직접 입력') && textField('customRevenue')}
        </details>
        <label>문의·계약 기록<select value={form.dataState} onChange={e => edit({ dataState: e.target.value as IntakeForm['dataState'] })}>
          {Object.entries(states).map(([key, title]) => <option key={key} value={key}>{key === 'unknown' ? '기록 미확인' : key === 'unanswered' ? '비교하지 않음' : title}</option>)}
        </select></label>
        {form.dataState === 'provided' && <>
          {(['previous', 'current'] as const).map((key, i) => <div key={key} className={ui.row}>
            <label>{i ? '비교' : '기준'} 월<input type="month" value={form[`${key}Month`]} onChange={e => edit({ [key + 'Month']: e.target.value })} /></label>
            {(['Inquiries', 'Contracts'] as const).map(metric => <label key={metric}>{metric === 'Inquiries' ? '문의' : '계약'}(건)
              <input inputMode="numeric" value={form[`${key}${metric}`]} onChange={e => edit({ [key + metric]: e.target.value })} />
            </label>)}
          </div>)}
          <label className={ui.check}><input type="checkbox" checked={form.sameCohort} onChange={e => edit({ sameCohort: e.target.checked })} />
            각 달에 문의한 고객의 계약만 집계했고, 두 달의 추적 기간과 집계 기준이 같습니다.</label>
        </>}
        {state.error && <p role="alert">{state.error}</p>}
        <div><button className={styles.outline} onClick={review}>요약 확인</button></div>
      </>}
    </div>}
  </section>;
}
