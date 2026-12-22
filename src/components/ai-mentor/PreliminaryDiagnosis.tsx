'use client';

import { useState } from 'react';
import { preliminaryAnswers, preliminaryQuestions, type PreliminaryAnswer, type PreliminaryQuestion } from '@/lib/ai-mentor/preliminary-diagnosis';
import type { PreliminaryContext } from '@/lib/ai-mentor/preliminary-selection';
import type { ProfileForm } from '@/lib/ai-mentor/consultation-profile';
import ui from './BusinessIntake.module.css';
import styles from './MentorWorkspace.module.css';

const optionalLabels: Record<string, string> = { contract: '발주 조건', 'next-meeting': '다음 협의 시점', renewal: '구독 갱신', paid: '유료 조건에 대한 반응' };

export default function PreliminaryDiagnosis({ form, onSelection }: { form: ProfileForm; onSelection?: (context: PreliminaryContext) => void }) {
  const [open, setOpen] = useState(false), [showSummary, setShowSummary] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, PreliminaryAnswer>>({});
  const [included, setIncluded] = useState<string[]>([]);
  const { basic, optional } = preliminaryQuestions(form);
  const active = [...basic, ...optional.filter(question => selected.includes(question.id))];
  const answered = active.filter(item => !!answers[item.id]);
  const priority = (item: PreliminaryQuestion) => ['확인되지 않음', '판단 유보'].includes(answers[item.id]) ? 0 : answers[item.id] === '확인됨' ? 1 : 2;
  const ordered = [...answered].sort((a, b) => priority(a) - priority(b));
  function publish(ids: string[], values: Record<string, PreliminaryAnswer>) {
    onSelection?.({ version:'bd-preliminary-v1', items:ids.filter(id => !!values[id]).map(id => ({
      id, question:active.find(item => item.id === id)!.text, answer:values[id] as Exclude<PreliminaryAnswer, ''>,
    })) });
  }
  function question(item: PreliminaryQuestion) {
    return <div className={ui.preliminaryQuestion} key={item.id}><label>{item.text}
      <select aria-label={item.text} value={answers[item.id] ?? ''} onChange={event => {
        const next = { ...answers, [item.id]:event.target.value as PreliminaryAnswer };
        const ids = event.target.value ? included : included.filter(id => id !== item.id);
        setAnswers(next); setIncluded(ids); publish(ids,next);
      }}>{preliminaryAnswers.map(answer => <option key={answer} value={answer}>{answer || '미응답'}</option>)}</select>
    </label>{onSelection && answers[item.id] && <label className={ui.check}><input type="checkbox" checked={included.includes(item.id)} onChange={event => {
      const ids = event.target.checked ? [...included,item.id] : included.filter(id => id !== item.id);
      setIncluded(ids); publish(ids,answers);
    }} />이 답변을 이번 상담에 포함</label>}</div>;
  }
  return <section className={ui.intake} aria-label="예비 경영 점검">
    <button type="button" className={ui.toggle} aria-expanded={open} onClick={() => setOpen(!open)}><b>예비 경영 점검</b><span>선택 · {open ? '접기' : '열기'}</span></button>
    {open && <div className={ui.body}>
      <p>{onSelection ? '이 점검의 답변은 기본적으로 연결되지 않습니다. 선택한 답변만 별도 저장·전송 확인 후 이번 상담에 포함할 수 있습니다. 점수는 계산하지 않습니다.' : '선택한 사업 맥락을 참고하는 개발용 질문입니다. 이 탭에서만 유지되며 계정 저장·AI 전송·점수 계산은 하지 않습니다.'} 새 상담을 시작하거나 사업 조건을 바꾸면 답변이 삭제됩니다. 원하지 않으면 건너뛸 수 있습니다.</p>
      {Array.from(new Set(basic.map(item => item.area))).map(area => <fieldset className={ui.preliminaryGroup} key={area}>
        <legend>{area}</legend>{basic.filter(item => item.area === area).map(question)}
      </fieldset>)}
      {optional.length > 0 && <details><summary>관련 추가 질문 선택 ({optional.length}개)</summary>
        {optional.map(item => <div key={item.id}><label className={ui.check}><input type="checkbox" checked={selected.includes(item.id)} onChange={event => {
          setSelected(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id));
          const next = { ...answers }; delete next[item.id]; const ids = included.filter(id => id !== item.id);
          setAnswers(next); setIncluded(ids); publish(ids,next);
        }} />{optionalLabels[item.id]}</label>{selected.includes(item.id) && question(item)}</div>)}
      </details>}
      <div className={ui.actions}><button type="button" className={styles.outline} onClick={() => setShowSummary(true)}>부분 요약 보기</button>
        <button type="button" className={styles.quiet} onClick={() => { setAnswers({}); setSelected([]); setIncluded([]); publish([],{}); setShowSummary(false); setOpen(false); }}>중단하고 지우기</button></div>
      {showSummary && <section className={ui.summary} aria-label="예비 점검 부분 요약"><b>현재 답변 요약</b>
        <p>응답 {answered.length}개 · 확인이 필요한 항목을 먼저 표시합니다. 점수나 검증 결과가 아니며 답변은 위에서 수정할 수 있습니다.</p>
        {!answered.length && <p>아직 응답한 항목이 없습니다.</p>}
        {ordered.map(item => <p key={item.id}>{item.area} · {item.text} {answers[item.id]}</p>)}
      </section>}
    </div>}
  </section>;
}
