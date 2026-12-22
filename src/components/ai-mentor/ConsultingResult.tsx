import { useRef, useState } from 'react';
import { findingChange, salesReview, type Evidence, type ReviewPair, type ReviewVersion } from '@/lib/ai-mentor/review-format';
import styles from './ConsultingResult.module.css';

type Source = { text: string; citation: Evidence; version: number };

function SalesGuidance({ review }: { review: NonNullable<ReturnType<typeof salesReview>> }) {
  const { latest, prior, notice, zeroContracts } = review;
  return <section aria-label="견적과 계약 검토">
    {notice && <p className={review.showScale ? styles.context : styles.caution}>{notice}</p>}
    <div className={styles.rates}>
      {[prior, latest].map(line => line && <div key={line.version}>
        <small>저장 버전 {line.version} · {line.label}</small>
        {line.issue && <p>{line.issue}</p>}
        <strong>{line.formula}</strong>
        {review.showScale && line.rate !== null && <div className={styles.scale} aria-hidden="true">
          <div><span style={{ width: line.rate + '%' }} /></div>
          <div><span>0%</span><span>50%</span><span>100%</span></div>
        </div>}
      </div>)}
    </div>
    {!latest.issue && <>
      <h4>{zeroContracts ? '계약 0건을 모두 거절로 보지 마세요' : '할인 전에 확인할 사항'}</h4>
      <p>견적 번호를 기준으로 중복을 제외하고 검토 중인 건과 거절된 건을 구분해 주세요. 각 견적을 발송일부터 같은 기간 추적했는지 확인하세요.</p>
      <dl className={styles.proof}>
        <dt>채널별 전환율이 유지됐다면</dt>
        <dd>유입 경로별 견적 비중과 상담 기록을 대조하세요. 구매 의사가 낮은 문의가 늘었다면 고객 선별 기준을 먼저 조정하세요.</dd>
        <dt>같은 채널에서도 전환율이 낮아졌다면</dt>
        <dd>첫 응답 시간, 납기·결제 조건, 경쟁 견적을 거절 사유와 대조하세요. 가격이 걸림돌인지 확인한 뒤 할인 여부를 정하세요.</dd>
      </dl>
      <p><b>작은 실험</b>　다음 견적은 같은 채널에서 가격과 조건을 유지하고 후속 연락 방식만 변경해 주세요. 같은 기간의 계약률과 계약 한 건당 이익을 함께 비교하세요.</p>
    </>}
  </section>;
}

type RecordRow = [stage: string, count: number | null, proof: string, question?: string];

function Records({ version, rows, heading }: { version: ReviewVersion; rows: RecordRow[]; heading: string }) {
  return <table className={styles.records}>
    <caption>저장 버전 {version.version} · {version.report.population} · {version.report.period}</caption>
    <thead><tr><th scope="col">항목</th><th scope="col">입력 기록</th><th scope="col">{heading}</th></tr></thead>
    <tbody>{rows.map(([stage, count, proof, question]) => <tr key={stage}>
      <th scope="row">{stage}</th>
      <td>{count === null ? '미확인' : count + '곳'}</td>
      <td>{question && <strong>{question}</strong>}{proof}</td>
    </tr>)}</tbody>
  </table>;
}

function CustomerReview({ version }: { version: ReviewVersion }) {
  const [claimed, contracts, talks] = version.counts;
  if (version.documentReview?.serviceId === 'grant') {
    return <>
      <h4>지원신청서에 인정되는 실적은 아직 판단할 수 없습니다.</h4>
      <p className={styles.caution}>{version.criteriaTitle
        ? '제출한 기준의 공식성, 조항 내용과 적용 기간을 확인하지 않았습니다. 아래는 직접 대조할 항목입니다.'
        : '검토 기준이 없어 일반 검토만 가능합니다. 해당 연도의 사업 공고 원문과 평가항목, 증빙서류 목록을 준비하세요.'}</p>
      <Records version={version} heading="공고에서 확인할 조항과 증빙" rows={[
        ['확보 고객', claimed, '평가항목의 고객 확보 기준을 확인하고 중복을 제외한 명단과 대조해 주세요.', '실적 인정 기준'],
        ['계약 완료', contracts, '인정 기간과 기준일을 찾아 계약서의 체결일이 사업기간 내에 해당하는지 확인하세요.', '사업기간과 산정일'],
        ['협의 중', talks, '협의 기록을 별도로 인정하는지, 어떤 서류를 요구하는지 확인하세요. 협의 중인 고객은 계약 실적에서 제외해 주세요.', '제출 증빙'],
      ]} />
      <p><b>다음 행동</b>　공고의 조항 번호와 증빙 파일을 고객별로 연결한 뒤 인정 여부가 불분명한 건은 따로 표시하세요.</p>
      <small>입력한 관찰 기간은 공고의 실적 인정 기간을 뜻하지 않습니다.</small>
    </>;
  }
  const priority = claimed > contracts ? '요약의 확보 고객 수가 계약 완료 기록보다 많습니다. 계약 완료와 협의 중인 고객을 구분해 기재해 주세요.'
    : claimed < contracts ? '요약의 확보 고객 수가 계약 완료 기록보다 적습니다. 집계 기준일과 고객 명단을 먼저 대조해 주세요.'
    : !contracts ? '계약 완료 기록이 0곳입니다. 협의 기록은 계약 실적과 구분해 주세요.'
    : '확보와 계약 수가 같아도 같은 고객인지는 알 수 없습니다. 두 명단부터 대조하세요.';
  return <>
    <h4>{priority}</h4>
    <Records version={version} heading="계획서에서 대조할 자료" rows={[
      ['확보 고객', claimed, '요약에 기재한 고객 확보 기준과 고객 명단'],
      ['계약 완료', contracts, '서명한 계약서의 상대방과 계약일'],
      ['협의 중', talks, '상담 기록과 협의 단계. 계약 수에 합산하지 않습니다.'],
    ]} />
    <div className={styles.previous}>
      <b>요약 수정 예시</b>
      <blockquote>입력 기록상 계약 완료는 {contracts}곳, 협의 중은 {talks}곳입니다.</blockquote>
    </div>
    <small>자료에 적힌 수치입니다. 계약 증빙, 실제 가동과 입금 여부는 확인하지 않았습니다.</small>
  </>;
}

function paymentGuidance(offered: number, agreed: number, paid: number) {
  if (agreed > offered || paid > agreed) return null;
  if (!offered) return {
    next: '최근에 이 문제를 겪은 고객을 찾고 구매 결정자를 확인한 뒤 유료 시험을 제안하세요.',
    message: '최근 겪으신 [문제]를 해결하기 위해 [기간] 동안 [제공 범위]를 [총가격]에 시험해 보시겠어요?',
  };
  if (!agreed) return {
    next: '제안을 받은 담당자를 확인하고 보류와 거절을 구분하세요.',
    message: '구매 결정은 누가 하시나요? 검토를 잠시 보류하셨는지, 이번에는 진행하지 않기로 하셨는지와 그 이유를 여쭤봐도 될까요?',
  };
  if (!paid) return {
    next: '고객별로 동의 답변과 청구서 발송 기록을 대조한 뒤 결제 담당자에게 확인하세요.',
    message: '청구서를 받으셨나요? 결제 예정일이 정해졌다면 알려 주시겠어요?',
  };
  return {
    next: '입금자와 실제 이용자를 확인하고 재사용과 추가 결제를 따로 기록하세요.',
    message: '실제로 사용해 보셨나요? 이후 다시 이용하셨는지, 추가 결제가 있었는지도 각각 알려 주시겠어요?',
  };
}

function PaymentReview({ version }: { version: ReviewVersion }) {
  const [offered, agreed, paid] = version.counts;
  if (![offered, agreed, paid].every(count => Number.isSafeInteger(count) && count >= 0)) {
    return <p>제안·동의·입금 기록을 확인할 수 없습니다. 원문의 수치와 단위를 확인하세요.</p>;
  }
  const guidance = paymentGuidance(offered, agreed, paid);
  return <>
    <h4>{guidance && !offered ? '유료 제안 기록이 0곳입니다.' : version.report.findings[0].judgment}</h4>
    <Records version={version} heading="확인할 기록" rows={[
      ['유료 제안', offered, '가격과 이용 기간을 적은 제안서'],
      ['유료 동의', agreed, '구매 결정자의 동의 답변과 날짜'],
      ['입금', paid, '청구서와 입금자·입금일이 표시된 거래 내역'],
    ]} />
    {guidance ? <>
      <p><b>다음 행동</b>　{guidance.next}</p>
      <div className={styles.previous}>
        <b>{offered ? '확인 질문' : '유료 시험 제안 문안'}</b>
        <blockquote>{guidance.message}</blockquote>
      </div>
      <details><summary>다른 선택과 한계</summary><p>{version.report.findings[0].alternative}</p><p>{version.report.limitation}</p></details>
    </> : <p><b>기록 정정</b>　고객별로 제안서, 동의 답변, 입금 내역을 대조해 중복과 누락을 바로잡으세요.</p>}
    <small>동의는 입금과 다릅니다. 같은 고객인지 확인하기 전에는 이탈을 판단할 수 없습니다.</small>
  </>;
}

const irLabels = ['확보 고객', '계약 완료', '협의 중'] as const;

// Use the server-verified quotation, not the document name, evidence order or draft.
function irLabel(ref: Evidence) {
  const label = ref.quote.split(/[:：]/u, 1)[0].trim();
  return irLabels.find(name => name === label);
}

function IrComparison({ before, after }: { before: ReviewVersion; after: ReviewVersion }) {
  const [claimed, signed, talks] = after.counts;
  const [oldClaim, oldSigned, oldTalks] = before.counts;
  const recordsChanged = signed !== oldSigned || talks !== oldTalks;
  const title = claimed < signed ? '계약 수가 확보 수보다 많아 집계 기준을 먼저 대조해야 합니다.'
    : recordsChanged ? '계약 또는 협의 기록이 달라졌습니다.'
    : oldClaim === claimed ? '세 항목의 입력 수치는 같습니다.'
    : oldClaim > oldSigned && claimed === signed ? '확보 고객 초과 표기만 해소'
    : '확보 고객 표기만 바뀌었습니다.';
  return <section className={styles.irComparison}>
    <h4>{title}</h4>
    <table aria-label="IR 저장본 수치 대조">
      <thead><tr><th scope="col">입력 항목</th><th scope="col">이전 · {before.version}</th><th scope="col">현재 · {after.version}</th></tr></thead>
      <tbody>{irLabels.map((name, i) => <tr key={name}>
        <th scope="row">{name}</th><td>{before.counts[i]}곳</td><td>{after.counts[i]}곳</td>
      </tr>)}</tbody>
    </table>
    <small>{recordsChanged ? '기록 정정인지 실제 변동인지 고객별 이력으로 확인하세요.'
      : oldClaim !== claimed ? '계약·협의 수는 그대로입니다. 실적 개선을 의미하지 않습니다.' : null}
      {' '}계약 증빙과 유료 실적은 미확인입니다.</small>
  </section>;
}

function IrReview({ pair, open, loading }: {
  pair: ReviewPair; open: (ref: Evidence) => void; loading: boolean;
}) {
  const { current, previous, differences } = pair;
  const { ir, report, counts } = current;
  if (!ir) return null;
  const [claimed, signed, talks] = counts;
  const headline = claimed > signed ? '‘확보 고객 ' + claimed + '곳’ 대신 계약 수를 명시하세요.'
    : claimed < signed ? '‘확보 고객’의 집계 범위를 확인하세요.'
    : !signed ? (talks ? '협의 현황만 별도로 표시하세요.' : '계약 실적을 0곳으로 표시하세요.')
    : '‘확보 고객’의 기준을 명시하세요.';
  const action = !signed && !claimed
    ? (talks ? '영업 담당자와 협의 명단의 상대방·마지막 연락일을 상담 기록에서 확인하세요.'
      : '영업 담당자와 관찰 기간의 계약 대장을 대조해 0곳이 맞는지 확인하세요.')
    : claimed < signed ? '영업 담당자에게 두 명단을 받아 각각의 기준일·제외 조건을 대조하세요.'
    : claimed === signed ? '영업 담당자와 확보 명단의 각 고객이 서명된 계약서의 상대방과 일치하는지 확인하세요.'
    : '영업 담당자와 확보 명단을 서명된 계약서의 거래처·체결일과 대조하세요.';

  return <section aria-label="IR 실적 표현">
    <h4>{headline}</h4>
    <p>{claimed > signed && <span>{report.findings[0].judgment} </span>}{ir.risk}</p>
    <div className={styles.irLinks} role="group" aria-label={`저장 버전 ${current.version} 수치 원문`}>
      {irLabels.map(name => {
        const ref = report.evidence.find(item => irLabel(item) === name);
        return ref && <button key={name} type="button" aria-disabled={loading} onClick={() => open(ref)}>
          <span>{ref.quote}</span><small>{ref.line}행 원문</small>
        </button>;
      })}
    </div>
    <div className={styles.previous}>
      <b>장표 수정 문장 예시</b>
      <blockquote>{report.population} · 관찰 기간 {report.period}. <span>{ir.sentence}</span></blockquote>
    </div>
    <p><b>먼저 확인할 일</b>　{action}</p>
    {previous?.ir && !differences.length && <IrComparison before={previous} after={current} />}
    <Records version={current} heading="투자자 질문과 필요한 증빙" rows={[
      ['확보 고객', claimed, '확보 기준과 기준일을 명시한 고객 명단을 제시하세요. 계약·협의 수와 합산하지 않습니다.', '고객 수 산정 기준은 무엇입니까?'],
      ['계약 완료', signed, '서명한 계약서의 상대방과 체결일을 고객 명단과 대조하세요.', '계약 체결을 확인할 근거는 무엇입니까?'],
      ['협의 중', talks, '상담 기록에서 상대방과 협의일을 확인하세요.', '현재 협의 단계는 무엇입니까?'],
      ['가동', null, '가동 기록에서 첫 사용일과 최근 사용일을 확인하고 시험 운영은 구분하세요.', '고객의 실제 사용 여부를 어떻게 확인할 수 있습니까?'],
      ['수금', null, '청구서와 입금 내역의 거래처·금액·입금일을 대조해 주세요. 청구액은 수금액과 구분하세요.', '대금 수령 여부를 어떻게 확인할 수 있습니까?'],
    ]} />
    <small>입력한 수치만 대조했습니다. 증빙의 진위나 IR 자료 전체를 검토한 결과는 아닙니다.</small>
  </section>;
}

export default function ConsultingResult({ pair, onEdit, onUnavailable }: {
  pair: ReviewPair; onEdit: () => void; onUnavailable: (status?: number) => void;
}) {
  const { current, previous, differences, criteriaReissued } = pair;
  const sales = salesReview(pair);
  const title = current.ir ? 'IR 고객 실적 검토' : current.documentReview?.serviceId === 'grant' ? '지원신청서 실적 검토'
    : current.documentReview?.serviceId === 'plan' ? '사업계획서 고객 실적 검토' : current.report.title;
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const highlight = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  async function openSource(version: ReviewVersion, citation: Evidence) {
    if (loading) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    opener.current = null;
    setSource(null);
    setLoading(true);
    try {
      const response = await fetch(`/api/ai/results/${version.resultId}?source=${encodeURIComponent(citation.sourceVersionId)}`,
        { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) { onUnavailable(response.status); return; }
      const { data, mode } = await response.json();
      if (mode !== 'mock' || data?.contentHash !== citation.contentHash || data.sourceVersionId !== citation.sourceVersionId ||
          data.text.slice(citation.start, citation.end) !== citation.quote) { onUnavailable(); return; }
      opener.current = trigger;
      setSource({ text: data.text, citation, version: version.version });
      dialog.current?.showModal();
      requestAnimationFrame(() => highlight.current?.scrollIntoView({ block: 'center' }));
    } catch { onUnavailable(0); }
    finally { setLoading(false); }
  }

  function evidence(version: ReviewVersion) {
    return <section className={styles.evidence}>
      <h5>저장 버전 {version.version} · {version.report.evidence[0].title}</h5>
      {version.ir ? version.criteriaTitle && <small>제출한 검토 기준: {version.criteriaTitle}</small>
        : <small>검토 기준: {version.criteriaTitle ?? '별도 기준 없음'}</small>}
      {version.documentReview?.criteriaSource && <small>제출자가 적은 출처: {version.documentReview.criteriaSource}</small>}
      {version.criterion && <p>검수 자료: {version.criterion.title} v{version.criterion.number}</p>}
      {version.report.evidence.filter(ref => version !== current || !current.ir || !irLabel(ref)).map(ref => <button key={ref.start} onClick={() => openSource(version, ref)} aria-disabled={loading}>
        <span>{ref.quote}</span><small>{ref.line}행 원문</small>
      </button>)}
    </section>;
  }

  return <section aria-label="근거 점검 결과" className={styles.result}>
    <header><h3>{title}</h3><small>자료 수치 점검 · AI 미사용</small></header>
    {!sales && previous && <p className={styles.context}>저장 버전 {previous.version}과 {current.version} 비교
      {criteriaReissued && ' · 기준 문서 버전 변경'}</p>}
    {sales && criteriaReissued && <p className={styles.context}>기준 문서 버전 변경
      {!differences.includes('검토 기준') && ' · 기준 내용은 동일합니다.'}</p>}
    {!sales && !!differences.length && <p className={styles.caution}>비교 불가: {differences.join(', ')} 변경. 각 버전의 수치를 따로 확인하세요.</p>}
    {current.ir ? <IrReview pair={pair} open={ref => openSource(current, ref)} loading={loading} />
      : sales ? <SalesGuidance review={sales} /> : current.report.findings.map(item => {
      const prior = previous?.report.findings.find(old => old.key === item.key);
      const change = previous && !(current.documentReview && differences.length) &&
        findingChange(item.key, previous, current, !differences.length);
      return <section key={item.key}>
        {item.key === 'payment' ? <PaymentReview version={current} /> : current.documentReview ? <CustomerReview version={current} /> : <>
          <h4>{item.judgment}</h4>
          <p>{item.reasoning}</p>
        </>}
        {previous && change && <div className={styles.previous}>
          <b>{change.title}</b>
          <p>{change.detail}</p>
          <p>이전 판단: {prior?.judgment ?? previous.report.findings[0].judgment}</p>
        </div>}
        {item.key !== 'payment' && <details><summary>다른 선택과 한계</summary><p>{item.alternative}</p><p>{current.report.limitation}</p></details>}
      </section>;
    })}
    {current.criterion && <section className={styles.previous}>
      <b>{current.criterion.title} v{current.criterion.number} · 합성 검수 기준</b>
      <p>{current.criterion.quote}</p>
      <small>{current.criterion.source} · {current.criterion.rights}</small>
    </section>}
    <h4>원문 근거</h4>
    <div className={styles.columns}>{previous && evidence(previous)}{evidence(current)}</div>
    <small role="status">{loading ? '원문 확인 중' : '원문과 일치하는 입력값입니다. 사실 여부는 별도 확인이 필요합니다.'}</small>
    <button className={styles.edit} onClick={onEdit}>자료 수정</button>
    <dialog ref={dialog} className={styles.dialog} aria-label="판단의 원문 근거" onClose={() => {
      // A previous close event may arrive after the next citation has opened.
      if (dialog.current?.open) return;
      setSource(null);
      opener.current?.focus({ preventScroll: true });
      opener.current = null;
    }}>
      <header><b>{source?.citation.title} · 저장 버전 {source?.version} · {source?.citation.line}행</b>
        <button onClick={() => dialog.current?.close()}>의견으로 돌아가기</button></header>
      {source && <div>{source.text.slice(0, source.citation.start)}<mark ref={highlight}>{source.citation.quote}</mark>{source.text.slice(source.citation.end)}</div>}
    </dialog>
  </section>;
}
