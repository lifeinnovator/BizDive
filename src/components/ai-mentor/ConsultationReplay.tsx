import { useEffect, useRef, useState } from 'react';
import { decisionCriteria, readRequest, type Proposal, type ReplayCase } from '@/lib/ai-mentor/consultation-advice';
import styles from './MentorWorkspace.module.css';
import ui from './BusinessIntake.module.css';

const digest = async (text:string) => {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
};

type State = 'loading'|'slow'|'cancelled'|'timeout'|'error'|'blocked'|Proposal;
const notices = {
  loading:'저장된 AI 답변을 불러오고 있습니다.',
  slow:'조회가 지연되고 있습니다. 취소해도 작성한 내용은 유지됩니다.',
  cancelled:'조회를 취소했습니다. 작성한 내용은 그대로입니다.',
  timeout:'응답 시간이 초과됐습니다. 작성한 내용을 유지했습니다.',
  error:'답변을 불러오지 못했습니다. 작성한 내용을 유지했습니다.',
  blocked:'선택한 상담과 답변이 일치하는지 확인할 수 없습니다. 결과 표시를 보류했습니다.',
};

// Only the public synthetic case ID goes to the loopback server. Never send the draft.
export default function ConsultationReplay({item,alternate,choose}:{
  item:ReplayCase; alternate:ReplayCase; choose:(next:ReplayCase)=>void;
}) {
  const [state,setState]=useState<State>('loading');
  const [attempt,setAttempt]=useState(0);
  const pending=useRef<AbortController|null>(null);
  const title=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    const controller=new AbortController();
    pending.current=controller;
    const {signal}=controller;
    title.current?.focus();
    const slow=setTimeout(()=>{if (!signal.aborted) setState('slow');},3000);
    const timeout=setTimeout(()=>{
      if (!signal.aborted) {controller.abort();setState('timeout');}
    },15000);
    const stop=()=>{clearTimeout(slow);clearTimeout(timeout);controller.abort();};
    async function load() {
      try {
        const res=await fetch('/ai-mentor/preview/advice?example='+encodeURIComponent(item.id),{
          cache:'no-store',credentials:'omit',redirect:'error',signal,
        });
        if (!res.ok) {
          if (!signal.aborted) setState(res.status>=500?'error':'blocked');
          return;
        }
        const data=await res.json();
        if (data?.mode!=='replay'||data.id!==item.id||typeof data.raw!=='string'||data.raw.length>4096||
          await digest(JSON.stringify(item.input)+'\n'+await digest(data.raw))!==item.digest) {
          if (!signal.aborted) setState('blocked');
          return;
        }
        if (!signal.aborted) setState(JSON.parse(data.raw));
      } catch {
        if (!signal.aborted) setState('error');
      } finally {
        stop();
      }
    }
    // Defer until the mounted effect is retained, including Strict Mode remounts.
    const start=setTimeout(()=>void load(),0);
    const hide=()=>{clearTimeout(start);stop();setState('cancelled');};
    window.addEventListener('pagehide',hide);
    return ()=>{clearTimeout(start);stop();window.removeEventListener('pagehide',hide);};
  },[item,attempt]);

  const values=Object.values(item.input.selected);
  const criteria=decisionCriteria(item.input.selected);
  const busy=state==='loading'||state==='slow';
  return <section className={ui.replay} aria-label="합성 상담 재생">
    <h3 ref={title} tabIndex={-1}>저장된 AI 답변 · 합성 사례</h3>
    <p>{item.input.request}</p>
    <small>{values.length?'기초진단 연결: '+values.join(' · '):'기초진단 미연결'}<br/>이전 시험 결과입니다. 새 분석이나 전송은 없습니다.</small>
    {typeof state==='string' ? <p role="status">{notices[state]}</p> : <>
      <div role="status"><strong>AI 실행 제안</strong><p>{state.action}</p>
        <strong>이유</strong><p>{state.reason}</p>
        {state.question && <><strong>확인 질문</strong><p>{state.question}</p><small>{state.questionReason}</small></>}
      </div>
      <aside><strong>BizDive 확인 기준</strong>
        <p>{criteria ?? (readRequest(item.input).some(row=>row.field==='topic' && row.value==='영업')
          ? '예산·승인·효과 검증은 가능한 원인입니다. 상대방이 실제로 확인한 조건만 다음 협의의 기준으로 삼으세요.'
          : '연락 인원과 통화 시간은 예시입니다. 실제로 연락할 수 있는 분부터 시작해 주세요.')}</p>
        {criteria && /\d+명/.test(state.action) && <small>인원과 시간은 예시입니다. 실제 후보 수에 맞춰 조정하세요.</small>}
      </aside>
    </>}
    <div className={ui.actions}>
      {busy && <button className={styles.outline} onClick={()=>{pending.current?.abort();setState('cancelled');}}>조회 취소</button>}
      {!busy && typeof state==='string' && <button className={styles.outline} onClick={()=>{setState('loading');setAttempt(n=>n+1);}}>다시 불러오기</button>}
      <button className={styles.outline} onClick={()=>choose(alternate)}>{values.length?'진단 없이 보기':'진단 연결 후 보기'}</button>
    </div>
  </section>;
}
