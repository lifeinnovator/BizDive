'use client';

import { useEffect, useRef, useState } from 'react';
import { decisionCriteria, type Input, type Proposal } from '@/lib/ai-mentor/consultation-advice';
import { allowedInputs, consentBody, type TrialMode } from '@/lib/ai-mentor/consultation-transfer';
import ui from './BusinessIntake.module.css';
import styles from './MentorWorkspace.module.css';

async function digest(serialized:string) {
  const data=new TextEncoder().encode(serialized);
  const bytes=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

export default function ConsultationTransfer({input,mode,fallback}:{
  input:Input; mode:TrialMode; fallback:React.ReactNode;
}) {
  const [hash,setHash]=useState('');
  const [accepted,setAccepted]=useState(false);
  const [message,setMessage]=useState('');
  const [waiting,setWaiting]=useState(false);
  const [result,setResult]=useState<Proposal|null>(null);
  const active=useRef<AbortController|null>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const provider=mode==='provider';
  const recovery=mode==='recovery';
  const {selected}=input;
  const serialized=JSON.stringify(input);
  const criteria=decisionCriteria(selected) ?? (selected.phase==='반복 거래·지속 운영' && selected.revenue==='제품 판매'
    ? '평소 재주문 주기와 마지막 주문일을 대조하고, 다음 발주 일정과 구매 조건이 달라졌는지 확인해 주세요.' : null);

  function cancel() {
    active.current?.abort();
    active.current=null;
    setWaiting(false);
    setMessage('결과 확인을 취소했습니다. 이미 시작한 요청은 비용이 발생할 수 있어 다시 보내지 않습니다.');
  }
  useEffect(()=>{
    let current=true;
    digest(serialized).then(value=>{if(current && allowedInputs.some(h=>h===value))setHash(value)});
    const leave=()=>{if(active.current)cancel()};
    window.addEventListener('pagehide',leave);
    return ()=>{current=false;window.removeEventListener('pagehide',leave);active.current?.abort();active.current=null};
  },[serialized]);

  async function submit(){
    if(!accepted||!hash||active.current||message||result)return;
    const controller=new AbortController();
    active.current=controller;
    setWaiting(true);
    setMessage('상담 요청을 처리하고 있습니다.');
    const slow=setTimeout(()=>active.current===controller&&setMessage('응답을 기다리고 있습니다. 결과 확인을 취소해도 작성 내용은 유지됩니다.'),3000);
    const deadline=setTimeout(()=>controller.abort(),120000);
    try{
      const response=await fetch('/ai-mentor/preview/consult',{method:'POST',cache:'no-store',redirect:'error',
        credentials:'same-origin',signal:controller.signal,headers:{'content-type':'application/json'},
        body:JSON.stringify(consentBody(input,mode))});
      const data=await response.json();
      if(active.current!==controller||controller.signal.aborted)return;
      if(!response.ok||data.mode!==mode||data.inputHash!==hash||!data.proposal?.action||!data.proposal?.reason){
        setMessage(response.status===422?'응답이 검토 기준을 충족하지 않아 표시를 보류했습니다.':
          response.status===409?'이미 접수한 요청입니다. 다시 보내지 않습니다.':'응답을 확인할 수 없습니다. 자동으로 다시 보내지 않습니다.');
        return;
      }
      setMessage('');
      setResult(data.proposal);
    }catch{
      if(active.current===controller)setMessage(controller.signal.aborted?'응답 대기 시간이 지났습니다. 자동으로 다시 보내지 않습니다.':'처리 여부를 확인할 수 없습니다. 자동으로 다시 보내지 않습니다.');
    }finally{
      clearTimeout(slow);clearTimeout(deadline);
      if(active.current===controller){
        active.current=null;
        setWaiting(false);
        heading.current?.focus();
      }
    }
  }
  if(!hash)return fallback;
  return <section className={ui.replay} aria-label="합성 상담 시험">
    <h3 ref={heading} tabIndex={-1}>{recovery?'저장된 AI 응답 재검증 · 외부 재전송 없음':provider?'실제 AI 상담 시험 · 합성 입력':'모의 상담 시험 · 실제 AI 호출 없음'}</h3>
    <small>입력한 내용 · 사실 여부는 별도로 확인하지 않았습니다.</small>
    <p>{input.request}</p>
    <small>{[selected.topic,selected.sector,selected.phase,selected.buyer,selected.revenue].join(' · ')}</small>
    {!message&&!result&&<>
      <p>{recovery?'로컬에 보관된 합성 시험 응답을 같은 요청과 대조합니다. 새 요청이나 비용은 발생하지 않습니다.':provider?'OpenAI GPT-6.2 Sol에 위 요청과 기초정보 5개만 보내 실행안과 근거를 검토합니다. 건당 최대 $0.355, 두 건 합계 최대 $0.71입니다.':'위 요청과 기초정보 5개만 로컬 시험 서버로 보냅니다. 외부 전송과 비용은 없습니다.'}</p>
      {!recovery&&<small>합성 시험 결과는 로컬에 기록합니다. 계정 저장과 별개이며 전송 후 취소해도 이미 시작한 처리는 되돌릴 수 없습니다.</small>}
      <label><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} /> {recovery?'기존 응답의 로컬 대조에 동의합니다.':provider?'이번 요청의 외부 전송과 비용에 동의합니다.':'이번 모의 전송에 동의합니다.'}</label>
      <button type="button" className={styles.primary} disabled={!accepted} onClick={submit}>{recovery?'응답 다시 확인':provider?'한 번 전송하고 검토하기':'모의 검토 실행'}</button>
    </>}
    <div role="status" className={ui.transferText}>{message}{result&&<>
      <strong>실행 제안</strong><p>{result.action}</p>
      <strong>제안 이유</strong><p>{result.reason}</p>
      {result.question&&<><strong>추가 확인</strong><p>{result.question}</p><p>{result.questionReason}</p></>}
      <small>제안에 포함된 가정은 실제 상황과 대조해 주세요.</small>
      {criteria&&<aside><strong>BizDive 보완 기준</strong>{criteria}</aside>}
    </>}</div>
    {waiting&&<button type="button" className={styles.quiet} onClick={cancel}>결과 확인 취소</button>}
  </section>;
}
