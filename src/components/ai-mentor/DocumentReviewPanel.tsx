'use client';

import { useState } from 'react';
import type { Revision } from '@/lib/ai-mentor/draft';
import { changedSpan, compareRevisions, excerptMatches, paragraphs, type Excerpt } from '@/lib/ai-mentor/document-review';
import { reviewDocumentExcerpt, type LocalDocumentReview } from '@/lib/ai-mentor/local-document-review';
import { document16Input, type Document16Mode } from '@/lib/ai-mentor/document16';
import Document16Trial from './Document16Trial';
import styles from './MentorWorkspace.module.css';

type Props = {
  mode: 'source' | 'compare';
  revisions: readonly Revision[];
  revision: Revision | null | undefined;
  excerpts: readonly Excerpt[];
  onExcerpts: (value: readonly Excerpt[]) => void;
  onSource: (sequence: number, materialId: string) => void;
  sourceId: string;
  localReview?: { reviews: readonly LocalDocumentReview[]; onReviews: (reviews: readonly LocalDocumentReview[]) => void };
  document16Mode?: Document16Mode;
  document16Replay?: boolean;
};

const labels = { added: '추가', removed: '삭제', modified: '변경', unchanged: '변경 없음' };

function ComparedText({ text, start, end }: { text: string; start: number; end: number }) {
  return <p>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</p>;
}

export default function DocumentReviewPanel({ mode, revisions, revision, excerpts, onExcerpts, onSource, sourceId, localReview, document16Mode, document16Replay }: Props) {
  const [beforeSequence, setBeforeSequence] = useState<number | null>(null);
  const [afterSequence, setAfterSequence] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(50);
  const before = revisions.find(item => item.sequence === beforeSequence) ?? revisions.at(-2);
  const after = revisions.find(item => item.sequence === afterSequence) ?? revisions.at(-1);

  if (mode === 'compare') {
    if (!before || !after) return <p className={styles.panelNote}>비교할 입력 버전이 2개 이상 필요합니다. 자료를 수정한 뒤 입력을 다시 확정하세요.</p>;
    const comparison = compareRevisions(before, after);
    return <section className={styles.review} aria-label="입력 변경 비교">
      <h3>입력 변경 비교</h3>
      <div className={styles.compareSelectors}><div><label htmlFor="mentor-before">이전 입력</label><select id="mentor-before" value={before.sequence} onChange={event => setBeforeSequence(Number(event.target.value))}>{revisions.map(item => <option key={item.sequence} value={item.sequence}>{item.sequence}차 입력</option>)}</select></div><div><label htmlFor="mentor-after">이후 입력</label><select id="mentor-after" value={after.sequence} onChange={event => setAfterSequence(Number(event.target.value))}>{revisions.map(item => <option key={item.sequence} value={item.sequence}>{item.sequence}차 입력</option>)}</select></div></div>
      {before.sequence >= after.sequence ? <p role="status">이후 입력은 이전 입력보다 나중 버전을 선택하세요.</p> : <>
        <p className={styles.panelNote}>강조 영역은 첫 변경부터 마지막 변경까지의 범위이며, 같은 내용도 포함될 수 있습니다. 개선 효과를 평가한 것은 아닙니다.</p>
        <div className={styles.comparisonColumns}>{[before, after].map(item => <div key={item.sequence}>
          <h4>{item.sequence}차 입력 · {item.saved ? `저장 버전 ${item.saved.version}` : '탭 작성본'}</h4>
          <p>{item.request}</p>
        </div>)}</div>
        {comparison.criteriaChanged && <p className={styles.reviewWarning} role="status">검토 기준도 변경되었습니다. 결과 차이를 문서 수정의 효과로만 해석할 수 없습니다.</p>}
        {comparison.contextChanged && <p className={styles.panelNote}>요청 내용·목적·선택 업무 중 변경된 항목이 있습니다.</p>}
        <details className={styles.criteriaSnapshot}><summary>검토 기준 비교</summary><div className={styles.comparisonColumns}>{[before, after].map(item => <div key={item.sequence}><h4>{item.sequence}차 입력</h4><strong>{item.criteria?.title ?? '별도 기준 없음'}</strong>{item.criteria && <><small>{item.criteria.source}</small><p>{item.criteria.text}</p></>}</div>)}</div></details>
        {!comparison.documents.length && <p>확정한 자료가 없습니다.</p>}
        {comparison.documents.map(item => {
          const span = changedSpan(item.before?.text ?? '', item.after?.text ?? '');
          return <section className={styles.documentChange} key={item.id}>
            <header><h4>{item.after?.title ?? item.before?.title}</h4><span>{labels[item.state]}</span></header>
            {item.state === 'unchanged' ? <p className={styles.panelNote}>제목과 본문이 같습니다.</p> : <details open><summary>원문 비교</summary><div className={styles.comparisonColumns}>
              <div><h5>{before.sequence}차 · {item.before?.title ?? '자료 없음'}</h5><ComparedText text={item.before?.text ?? ''} start={span.start} end={span.leftEnd} /></div>
              <div><h5>{after.sequence}차 · {item.after?.title ?? '자료 없음'}</h5><ComparedText text={item.after?.text ?? ''} start={span.start} end={span.rightEnd} /></div>
            </div></details>}
          </section>;
        })}
      </>}
    </section>;
  }

  if (!revision) return <p className={styles.panelNote}>요청과 자료를 확인하고 입력을 확정하면 해당 버전의 원문을 확인할 수 있습니다.</p>;
  const material = revision.materials.find(item => item.id === sourceId) ?? revision.materials[0];
  const sourceSequence = revision.sequence;
  const sections = material ? paragraphs(material.text) : [];
  const validExcerpts = excerpts.filter(item => excerptMatches(revisions, item));
  function selectExcerpt(start: number, end: number, quote: string) {
    if (!material) return;
    const next: Excerpt = { sequence: sourceSequence, materialId: material.id, start, end, quote };
    if (excerptMatches(revisions, next) && !validExcerpts.some(item => item.sequence === next.sequence && item.materialId === next.materialId && item.start === start && item.end === end)) onExcerpts([...validExcerpts, next]);
  }
  function inspect(start: number, end: number, quote: string) {
    if (!material || !localReview) return;
    const excerpt = { sequence: sourceSequence, materialId: material.id, start, end, quote };
    const checked = reviewDocumentExcerpt(revisions, excerpt);
    if (checked) {
      localReview.onReviews([...localReview.reviews.filter(item => item.excerpt.sequence !== sourceSequence), checked]);
      requestAnimationFrame(() => { const target=document.getElementById('local-document-result');target?.scrollIntoView({block:'start'});target?.focus(); });
    }
  }
  const current = localReview?.reviews.find(item => item.excerpt.sequence === sourceSequence && item.excerpt.materialId === material?.id && excerptMatches(revisions,item.excerpt));
  const prior = current && localReview?.reviews.filter(item => item.excerpt.sequence < sourceSequence && excerptMatches(revisions,item.excerpt)).sort((a,b)=>b.excerpt.sequence-a.excerpt.sequence)[0];
  const priorRevision = prior && revisions.find(item => item.sequence === prior.excerpt.sequence);
  const priorMaterial = priorRevision?.materials.find(item => item.id === prior?.excerpt.materialId);
  const samePosition = !!prior && !!priorMaterial && !!material && prior.excerpt.materialId === current?.excerpt.materialId &&
    paragraphs(priorMaterial.text).length === sections.length && paragraphs(priorMaterial.text).findIndex(item=>item.start===prior.excerpt.start) === sections.findIndex(item=>item.start===current?.excerpt.start);
  const comparable = !!priorRevision && priorRevision.sequence === revision.sequence - 1 && samePosition && priorRevision.request === revision.request && priorRevision.serviceId === revision.serviceId && priorRevision.purpose === revision.purpose && JSON.stringify(priorRevision.criteria) === JSON.stringify(revision.criteria);
  return <section className={styles.review} aria-label="확정 원문">
    <h3>{revision.sequence}차 입력</h3>
    {revision.saved && <p className={styles.panelNote}>개발 계정 저장 버전 {revision.saved.version} · 확인한 원문</p>}
    <details className={styles.criteriaSnapshot}><summary>상담 요청</summary><p>{revision.request}</p></details>
    <p className={styles.panelNote}>{revision.criteria ? `적용 기준: ${revision.criteria.title}` : '별도 기준 없음 · 일반 검토 준비'}</p>
    {revision.criteria && <details className={styles.criteriaSnapshot}><summary>검토 기준 원문</summary><small>{revision.criteria.source}</small><p>{revision.criteria.text}</p></details>}
    {localReview && <p className={styles.panelNote}>로컬 문장 점검은 이 탭에서 협의와 계약 실적, 수요 검증, 제출 기준과 증빙 준비의 일부 표현을 확인합니다. 규칙에 없는 문제는 발견하지 못할 수 있습니다. AI 분석이나 사실·공고 적격 판정이 아니며 서버에 전송하거나 저장하지 않습니다. 별도 합성 AI 시험은 아래에서 관점과 전송을 따로 확인합니다.</p>}
    {material ? <>
      <div className={styles.sourceSelect}><label htmlFor="mentor-source">확인할 자료</label><select id="mentor-source" value={material.id} onChange={event => onSource(revision.sequence, event.target.value)}>{revision.materials.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></div>
      <div className={styles.sourceText} key={`${revision.sequence}-${material.id}`}>
        {sections.slice(0, visibleCount).map((item, index) => <section id={`source-${revision.sequence}-${material.id}-${item.start}`} key={item.start} tabIndex={-1}>
          <header><span>구간 {index + 1}</span><div><button className={styles.quiet} onClick={() => selectExcerpt(item.start, item.end, item.text)}>인용 선택</button>{localReview && <button className={styles.quiet} onClick={() => inspect(item.start, item.end, item.text)}>이 문단 점검</button>}</div></header><p>{item.text}</p>
        </section>)}
      </div>
      {sections.length > visibleCount && <button className={styles.outline} onClick={() => setVisibleCount(visibleCount + 50)}>원문 구간 더 보기 ({visibleCount} / {sections.length})</button>}
    </> : <p className={styles.panelNote}>확정한 자료가 없습니다. 작성 화면에서 계획서나 관련 기록을 추가하세요.</p>}
    {current && <section id="local-document-result" tabIndex={-1} className={styles.localDocumentResult} aria-label="로컬 문장 점검 결과" role="status">
      <h4>{current.opinion}</h4><p>{current.reason}</p>
      <dl><dt>확인한 원문 · {current.excerpt.sequence}차 입력</dt><dd className={styles.resultEvidence}>{current.excerpt.quote}</dd><dt>수정 제안</dt><dd className={styles.resultDraft}>{current.suggestion}</dd><dt className={styles.resultNext}>내부 확인</dt><dd>{current.next}</dd></dl>
      <button className={styles.outline} onClick={() => { const target=document.getElementById(`source-${current.excerpt.sequence}-${current.excerpt.materialId}-${current.excerpt.start}`);target?.scrollIntoView({block:'center'});target?.focus(); }}>확인한 원문으로 이동</button>
      {prior && (comparable ? <div className={styles.localDocumentComparison}><h5>수정 전후 점검</h5><p>같은 자료의 선택 문단을 나란히 보여 줍니다. 같은 근거인지 직접 확인해 주세요. 개선 효과나 사실 여부를 판정한 결과는 아닙니다.</p>
        {[prior,current].map(item=><div key={item.excerpt.sequence}><strong>{item.excerpt.sequence}차 입력</strong><p>{item.excerpt.quote}</p><p>{item.opinion}</p></div>)}</div>
        : <p className={styles.reviewWarning}>요청·업무·검토 기준이 달라졌거나 선택한 문단의 대응이 불명확해 이전 점검과 비교하지 않습니다.</p>)}
    </section>}
    {validExcerpts.length > 0 && <section className={styles.excerpts}><h4>선택한 원문</h4><p className={styles.panelNote}>선택한 인용이며, 사실 확인이나 AI 검토가 완료된 자료는 아닙니다.</p>{validExcerpts.map((item, index) => <blockquote key={`${item.sequence}-${item.materialId}-${item.start}`}>
      <p>{item.quote}</p><footer><button className={styles.quiet} onClick={() => {
        const targetText = revisions.find(value => value.sequence === item.sequence)?.materials.find(value => value.id === item.materialId)?.text ?? '';
        const targetIndex = paragraphs(targetText).findIndex(value => value.start === item.start);
        setVisibleCount(count => Math.max(count, targetIndex + 1));
        onSource(item.sequence, item.materialId);
        requestAnimationFrame(() => { const target = document.getElementById(`source-${item.sequence}-${item.materialId}-${item.start}`); target?.scrollIntoView({ block: 'center' }); target?.focus(); });
      }}>{item.sequence}차 원문 보기</button><button className={styles.quiet} aria-label={`선택한 인용 ${index + 1} 삭제`} onClick={() => onExcerpts(validExcerpts.filter((_, position) => position !== index))}>삭제</button></footer>
    </blockquote>)}</section>}
    {localReview && document16Mode && revision.serviceId==='ir' && validExcerpts.filter(item=>item.sequence===sourceSequence && item.materialId===material?.id && document16Input({request:revision.request,quote:item.quote,purpose:'투자유치',sequence:item.sequence,start:item.start,end:item.end})).map(item=>
      <Document16Trial key={`${item.sequence}-${item.materialId}-${item.start}-${item.end}`} request={revision.request} excerpt={item} mode={document16Mode} replay={document16Replay} />)}
  </section>;
}
