import { useEffect, useRef, useState } from 'react';
import { respond, type Advice } from '@/lib/ai-mentor/consultation-advice';
import { labels } from '@/lib/ai-mentor/consultation-profile';
import styles from './MentorWorkspace.module.css';
import ui from './BusinessIntake.module.css';

export default function ConsultationAdvice({ initial }: {initial: Advice}) {
  const [result,setResult] = useState(initial);
  const [other,setOther] = useState('');
  const [note,setNote] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const {action,followUp,facts} = result;
  useEffect(() => { title.current?.focus(); }, [result]);
  function answer(value?: string) {
    const next = respond(result,value);
    setResult(next);
    setOther('');
    setNote(!value ? '추가 답변 없이 기존 제안을 유지했습니다.'
      : next.facts === result.facts ? '답변만으로 판단하기 어려워 기존 제안을 유지했습니다.'
      : next.action === action ? '답변을 반영했습니다. 기존 제안이 유효합니다.' : '답변을 반영해 실행 제안을 조정했습니다.');
  }
  return <section className={ui.consultation} aria-label="첫 상담 제안">
    <h3 ref={title} tabIndex={-1}>실행 제안</h3>
    <p aria-live="polite">{action}</p>
    {result.unresolved && <small>{result.unresolved}</small>}
    <small>{Object.entries(facts).map(([key,value])=>labels[key as keyof typeof labels]+': '+value).join(' · ')}</small>
    {followUp && <fieldset>
      <legend>{followUp.question}</legend>
      <small>{followUp.reason}</small>
      <div className={ui.actions}>
        {followUp.options.map(option=><button key={option} type="button" className={styles.outline} onClick={()=>answer(option)}>{option}</button>)}
        <button type="button" className={styles.quiet} onClick={()=>answer()}>건너뛰기</button>
      </div>
      <details>
        <summary>기타 직접 입력</summary>
        <form onSubmit={event=>{event.preventDefault(); if (other.trim()) answer(other.trim());}}>
          <input aria-label="추가 답변" maxLength={100} value={other} onChange={event=>setOther(event.target.value)} />
          <button className={styles.primary} disabled={!other.trim()}>답변 반영</button>
        </form>
      </details>
    </fieldset>}
    {note && <small role="status">{note}</small>}
    <small>이 탭에서만 제공하는 규칙 기반 미리보기입니다. AI 전송이나 저장은 없습니다.</small>
  </section>;
}
