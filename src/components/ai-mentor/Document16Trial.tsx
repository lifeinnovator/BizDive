'use client';
import { useEffect, useRef, useState } from 'react';
import { document16Consent, document16Input, document16Purposes, type Document16Mode, type Document16Purpose } from '@/lib/ai-mentor/document16';
import type { Document16Proposal } from '@/lib/ai-mentor/server-document16';
import type { Excerpt } from '@/lib/ai-mentor/document-review';
import styles from './MentorWorkspace.module.css';

async function hash(value:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),item=>item.toString(16).padStart(2,'0')).join('')}
export default function Document16Trial({request,excerpt,mode,replay=false}:{request:string;excerpt:Excerpt;mode:Document16Mode;replay?:boolean}) {
  const [purpose,setPurpose]=useState<Document16Purpose|null>(null),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false);
  const [results,setResults]=useState<Partial<Record<Document16Purpose,{proposal:Document16Proposal;heldJudgment:boolean}>>>({}),[message,setMessage]=useState(''),[used,setUsed]=useState<Document16Purpose[]>([]);
  const active=useRef<AbortController|null>(null),heading=useRef<HTMLHeadingElement>(null),resultHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>()=>{active.current?.abort();active.current=null},[]);
  const saved=purpose?results[purpose]:undefined,result=saved?.proposal;
  useEffect(()=>{if(saved){resultHeading.current?.scrollIntoView({block:'start'});resultHeading.current?.focus()}},[saved]);
  function choose(value:Document16Purpose){if(value===purpose)return;active.current?.abort();active.current=null;setBusy(false);setPurpose(value);setAccepted(false);setMessage('')}
  async function submit(){
    if(!purpose||!accepted||busy||active.current||used.includes(purpose))return;
    const input={request,quote:excerpt.quote,purpose,sequence:excerpt.sequence,start:excerpt.start,end:excerpt.end};if(!document16Input(input))return;
    const controller=new AbortController();active.current=controller;setBusy(true);setUsed(previous=>[...previous,purpose]);setMessage('요청을 확인하고 있습니다.');
    const timer=setTimeout(()=>controller.abort(),120000);
    try{
      const binding=await hash(JSON.stringify(input));if(active.current!==controller)return;
      const response=await fetch('/ai-mentor/preview/document16',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
        headers:{'content-type':'application/json'},body:JSON.stringify(document16Consent(input,mode))});
      const data=await response.json();if(active.current!==controller||controller.signal.aborted)return;
      if(!response.ok||data.mode!==mode||data.binding!==binding||data.result?.purpose!==purpose||typeof data.heldJudgment!=='boolean'){setMessage(response.status===422?'결과가 검증 기준에 맞지 않아 표시를 보류했습니다.':'처리 상태를 확인할 수 없습니다. 같은 목적을 다시 보내지 않습니다.');return}
      setResults(previous=>({...previous,[purpose]:{proposal:data.result,heldJudgment:data.heldJudgment}}));setMessage('');
    }catch{if(active.current===controller)setMessage('요청이 취소되었거나 상태가 불명확합니다. 같은 목적을 다시 보내지 않습니다.')}
    finally{clearTimeout(timer);if(active.current===controller){active.current=null;setBusy(false);heading.current?.focus()}}
  }
  return <section className={styles.localDocumentResult} aria-label="목적별 합성 문단 검토">
    <h4 ref={heading} tabIndex={-1}>{replay?'저장된 AI 응답 재검증 · 새 전송 없음':mode==='simulation'?'목적별 모의 검토 · 실제 AI 호출 없음':'목적별 실제 AI 시험 · 합성 문단 전용'}</h4>
    <p>같은 요청과 선택한 문단을 어떤 관점에서 검토할지 선택해 주세요. 계정, 다른 문단, 기준과 이전 상담은 포함하지 않습니다.</p>
    <div className={styles.document16Purposes} role="group" aria-label="상담 관점">{document16Purposes.map(value=><button key={value} type="button" className={styles.outline} aria-pressed={purpose===value} onClick={()=>choose(value)}>{value}</button>)}</div>
    {purpose && <><p>선택한 관점: {purpose}</p><strong>상담 요청</strong><p>{request}</p><strong>선택한 문단</strong><p>{excerpt.quote}</p><p>{replay?'앞서 저장한 합성 시험 응답을 같은 요청과 문단으로 다시 검증합니다. 새 전송과 비용은 없습니다.':mode==='simulation'?'상담 요청과 선택한 문단, 검토 관점만 로컬 모의 서버에서 검토합니다. 외부 전송과 비용은 없습니다.':'상담 요청과 선택한 문단, 검토 관점만 OpenAI로 전송합니다. 건당 최대 $0.355, 세 목적 합계 최대 $1.065입니다. 시작 후 취소해도 비용이 발생할 수 있습니다.'}</p>
      <label><input type="checkbox" checked={accepted} disabled={busy||used.includes(purpose)} onChange={event=>setAccepted(event.target.checked)} /> {replay?'기존 응답의 로컬 재검증에 동의합니다.':mode==='simulation'?'이번 모의 검토에 동의합니다.':'이번 합성 문단의 전송과 비용에 동의합니다.'}</label>
      <div><button type="button" className={styles.primary} disabled={!accepted||busy||used.includes(purpose)} onClick={()=>void submit()}>{busy?'검토 중':'선택한 관점으로 검토'}</button>
        {busy && <button type="button" className={styles.outline} onClick={()=>{active.current?.abort();active.current=null;setBusy(false);setMessage('대기를 취소했습니다. 이미 시작된 요청은 다시 보내지 않습니다.')}}>대기 취소</button>}</div>
      {used.includes(purpose)&&!busy&&!result&&!message&&<p>이미 확인한 목적입니다. 다시 보내지 않습니다.</p>}
    </>}
    {message&&<p role="status">{message}</p>}
    {result&&<div role="status" className={styles.document16Result}><h4 ref={resultHeading} tabIndex={-1}>{saved?.heldJudgment?'우선 판단 검증 보류':'우선 판단'}</h4>{saved?.heldJudgment?<p className={styles.resultHold}>제시된 문단만으로 유료 고객 확보 여부는 확인할 수 없어 해당 판단을 표시하지 않습니다. 아래 항목은 원문 인용과 형식을 따로 검사했으며 사실 여부는 확인하지 않았습니다.</p>:<p className={styles.resultJudgment}>{result.judgment}</p>}<strong>이유</strong><p>{result.reason}</p><strong>선택 원문 근거</strong><p className={styles.resultEvidence}>{result.evidence}</p>
      {result.title&&<><strong>슬라이드 제목</strong><p>{result.title}</p></>}{result.message&&<><strong>핵심 메시지</strong><p>{result.message}</p></>}
      {result.hypothesis&&<><strong>우선 가설</strong><p>{result.hypothesis}</p><strong>우선 실행 과제</strong><p>{result.experiment}</p><strong>판단 기준</strong><p>{result.criterion}</p></>}
      <strong>활용할 문장</strong><p className={styles.resultDraft}>{result.revision}</p><strong className={styles.resultNext}>다음 행동</strong><p>{result.action}</p>{result.question&&<><strong>추가 확인</strong><p>{result.question}</p><p>{result.questionReason}</p></>}
      <small>원문의 사실 여부와 실제 계약·구매 여부는 확인하지 않았습니다.</small></div>}
  </section>;
}
