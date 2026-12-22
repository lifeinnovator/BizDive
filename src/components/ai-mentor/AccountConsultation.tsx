'use client';

import { useEffect, useRef, useState } from 'react';
import { accountProfileSelection, matchingDraft, type SavedReview } from '@/lib/ai-mentor/account-storage';
import type { Draft } from '@/lib/ai-mentor/draft';
import type { ProfileSnapshot } from '@/lib/ai-mentor/consultation-profile';
import { prepareConsultation, type Proposal } from '@/lib/ai-mentor/consultation-advice';
import type { PreliminaryContext } from '@/lib/ai-mentor/preliminary-selection';
import styles from './BusinessIntake.module.css';
import workspaceStyles from './MentorWorkspace.module.css';

type Result = { runId?:string; status:string; revision?:number; providerMode?:'simulation'|'provider';
  proposal?:Proposal & {ask?:string;options?:string[]}; usage?:{ estimateMicroUsd:number; actualChargeConfirmed:false } };

export default function AccountConsultation({cid,revision,csrfToken,draft,linked,preliminary,version,mode,environment,canExecute=true}:{
  cid:string; revision:number; csrfToken:string; draft:Draft; linked?:ProfileSnapshot; preliminary?:PreliminaryContext; version?:'21'; mode:'simulation'|'provider';
  environment?:'beta'|'production'; canExecute?:boolean;
}) {
  const [storageAgree,setStorageAgree]=useState(false),[transferAgree,setTransferAgree]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [attempted,setAttempted]=useState(false);
  const [followup,setFollowup]=useState<{previousRunId:string;answer:string}|null>(null);
  const [skipped,setSkipped]=useState(false);
  const [result,setResult]=useState<Result|null>(null);
  const active=useRef<AbortController|null>(null), run=useRef<string|null>(null);
  const pending=useRef<{selectionKey?:string;runKey?:string;selectionId?:string}|null>(null);
  const identity=JSON.stringify([cid,revision,draft,linked,preliminary]);
  const selected=accountProfileSelection(linked,version==='21' ? preliminary : undefined) ?? null;
  const outbound=environment ? prepareConsultation(draft.request,selected ?? undefined,draft.serviceId,draft.purpose) : null;
  const transmissionReady=!environment || (!!outbound && outbound.request===draft.request);
  useEffect(()=>{
    setStorageAgree(false);setTransferAgree(false);setAttempted(false);setFollowup(null);setSkipped(false);setMessage('');setResult(null);run.current=null;pending.current=null;
    active.current?.abort();active.current=null;
    return ()=>{active.current?.abort();active.current=null};
  },[identity]);
  const base='/api/ai/consultations/'+encodeURIComponent(cid);
  async function get(path:string,signal?:AbortSignal) {
    const response=await fetch(path,{credentials:'same-origin',cache:'no-store',signal:signal??AbortSignal.timeout(15000)});
    const json=await response.json();
    if(!response.ok||!json.data)throw Error('조회할 수 없습니다.');
    return json.data;
  }
  async function post(path:string,body:unknown,key?:string,signal?:AbortSignal) {
    const response=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',signal:signal??AbortSignal.timeout(15000),
      headers:{'content-type':'application/json','x-csrf-token':csrfToken,...(key?{'idempotency-key':key}:{})},body:JSON.stringify(body)});
    const json=await response.json();
    if(!response.ok||!json.data)throw Error(json.error?.message||'처리 상태를 확인할 수 없습니다.');
    return json.data;
  }
  async function current(signal?:AbortSignal):Promise<SavedReview>{
    const saved=await get(base,signal) as SavedReview;
    if(saved.revision!==revision||!matchingDraft(saved,draft)||!saved.receiptId)
      throw Error('현재 작성 내용과 저장본·확정 상태를 먼저 확인해 주세요.');
    return saved;
  }
  async function lookup(){
    if(busy)return;
    setBusy(true);setMessage('저장 결과를 확인하고 있습니다.');setResult(null);
    try{
      await current();
      const data=await get(base+'/account-result') as Result;
      if(data.runId)run.current=data.runId;
      setFollowup(null);setSkipped(false);setResult(data);setMessage(data.status==='none'?'저장된 AI 상담 결과가 없습니다.':'');
    }catch{setMessage('저장 결과를 확인할 수 없습니다. 입력·동의·접근 상태를 확인해 주세요.');}
    finally{setBusy(false);}
  }
  async function execute(recover=false){
    if(!canExecute||!transmissionReady||busy||active.current||(attempted&&!recover)||!storageAgree||!transferAgree||(!selected&&version!=='21'&&!environment)||(run.current&&!followup)|| (recover && (!pending.current || !!run.current)))return;
    const controller=new AbortController();active.current=controller;setBusy(true);setResult(null);
    setAttempted(true);
    const attempt=pending.current ??= {};
    setMessage('입력과 동의를 확인하고 있습니다.');
    const slow=setTimeout(()=>{if(active.current===controller)setMessage('AI 응답을 기다리고 있습니다. 자동 재전송하지 않습니다.');},3000);
    try{
      const saved=await current(controller.signal);
      if(!attempt.selectionKey)attempt.selectionKey=String((await post('/api/ai/request-keys',{operation:'run',consultationId:cid},undefined,controller.signal)).key);
      const choice={storageAccepted:true,includedSequence:selected?.sequence ?? null,transferAccepted:true,
        recipient:'OpenAI',purpose:'consultation',notice:version==='21' ? 'bd-account-preliminary-v1' : 'bd-account-consultation-transfer-v1'};
      if(!attempt.selectionId){
        const selection=await post(base+'/account-selections',{expectedRevision:revision,receiptId:saved.receiptId,snapshot:selected,choice,...(followup ? {followup} : {})},attempt.selectionKey,controller.signal);
        attempt.selectionId=String(selection.selectionId);
      }
      if(!attempt.runKey)attempt.runKey=String((await post('/api/ai/request-keys',{operation:'run',consultationId:cid},undefined,controller.signal)).key);
      const reserved=await post(base+'/account-runs',{expectedRevision:revision,selectionId:attempt.selectionId},attempt.runKey,controller.signal);
      run.current=String(reserved.runId);
      pending.current=null;
      await post(base+'/account-runs/'+encodeURIComponent(run.current)+'/execute',{expectedRevision:0},undefined,controller.signal);
      if(active.current!==controller)return;
      const data=await get(base+'/account-result',controller.signal) as Result;
      if(active.current!==controller)return;
      setResult(data);setMessage(data.status==='succeeded'?'':'결과 상태를 확인해 주세요. 자동 재전송하지 않습니다.');
    }catch{
      if(active.current===controller)setMessage(run.current?'실행 상태를 확인할 수 없습니다. 새 실행을 만들지 말고 저장 결과를 확인해 주세요.':'예약 상태를 확인할 수 없습니다. 이 탭에서 기존 요청을 재확인해 주세요.');
    }finally{
      clearTimeout(slow);if(active.current===controller){active.current=null;setBusy(false);}
    }
  }
  async function cancel(){
    if(!run.current)return;
    try{
      const state=await get(base+'/account-result') as Result;
      if(state.runId===run.current && state.status==='accepted')
        await post(base+'/account-runs/'+encodeURIComponent(run.current)+'/cancel',{expectedRevision:state.revision});
    }catch{/* Unknown dispatch retains the reservation. */}
    active.current?.abort();active.current=null;setBusy(false);setResult(null);
    setMessage('취소를 요청했습니다. 이미 전송됐다면 예약이 유지될 수 있습니다. 저장 상태를 확인해 주세요.');
  }
  async function withdraw(){
    if(busy)return;
    setBusy(true);setResult(null);
    try{
      await post(base+'/account-profile-withdraw',{expectedRevision:revision});
      setMessage('이 상담의 기초정보 사본 사용을 철회했습니다. 관련 결과는 차단되며 저장 기록이 삭제된 것은 아닙니다.');
    }catch{setMessage('사본 사용 철회 상태를 확인할 수 없습니다.');}
    finally{setBusy(false);}
  }
  return <section className={styles.replay} aria-label={environment?'계정 AI 상담':'로컬 계정 AI 상담'}>
    <h3>{environment?'AI 상담':'로컬 합성 계정 AI 상담'}</h3>
    <p>{environment ? canExecute?'동의하면 상담 요청과 선택한 기초정보를 OpenAI GPT-6.2 Sol에 전송합니다. 실행당 최대 $0.355를 예약하며, 사용량에 따른 비용이 발생합니다.':'새 AI 상담 실행은 현재 사용할 수 없습니다. 저장된 결과는 확인할 수 있습니다.' : mode==='provider' ? version==='21' ? '승인된 합성 요청을 OpenAI GPT-6.2 Sol에 전송합니다. 건당 최대 $0.355, 조건부 후속을 포함해 전체 세 건 최대 $1.065입니다.' : '승인된 합성 요청을 OpenAI GPT-6.2 Sol에 한 번 전송합니다. 건당 최대 $0.355, 전체 두 건 최대 $0.71입니다.' : '로컬 모의 전송입니다. 실제 AI 호출과 과금은 없습니다.'}</p>
    <small>{environment?'상담 요청과 아래 선택한 기초정보만 전송합니다. 계정 식별자와 첨부자료는 보내지 않습니다. 결과와 사용량은 이 계정에 저장합니다.':'상담 요청과 아래 연결 항목만 전송합니다. 계정 식별자·첨부자료는 보내지 않습니다. 응답과 사용량은 이 로컬 시험 계정에 저장합니다.'}</small>
    {environment && canExecute && <p>이번 상담 요청: {draft.request}</p>}
    {environment ? <p>전송할 기초정보: {outbound && Object.values(outbound.selected).length ? Object.values(outbound.selected).join(' · ') : '없음'}</p> : selected ? <p>이번 상담에 포함: {Object.values(selected.facts).join(' · ')}</p> : <p>기초정보를 연결하지 않았거나 이 시험에서 사용할 수 없는 정보입니다.</p>}
    {environment && canExecute && !transmissionReady && <p>이 요청은 현재 영업·첫 고객 상담 범위에서 안전하게 처리할 수 없습니다. 작성 내용은 유지됩니다.</p>}
    {version==='21' && <div><strong>선택한 예비 답변</strong>{preliminary?.items.length ? preliminary.items.map(item=><p key={item.id}>{item.question}: {item.answer}</p>) : <p>포함하지 않음</p>}</div>}
    {canExecute && <><label><input type="checkbox" checked={storageAgree} disabled={busy} onChange={e=>setStorageAgree(e.target.checked)} /> {selected ? '저장 시 동의한 이 상담의 기초정보 사본을 확인했습니다.' : '표시된 상담문만 전송하며 첨부자료는 제외하는 것을 확인했습니다.'}</label>
    <label><input type="checkbox" checked={transferAgree} disabled={busy} onChange={e=>setTransferAgree(e.target.checked)} /> 위 범위의 이번 전송에 동의합니다.</label></>}
    {followup && <p>추가 답변: {followup.answer} · 새 동의 후 별도 실행하며 한도가 다시 예약됩니다.</p>}
    <div className={styles.actions}>{canExecute && <button className={workspaceStyles.outline} type="button" disabled={!transmissionReady||busy||attempted||!storageAgree||!transferAgree||(!selected&&version!=='21'&&!environment)||(!!run.current&&!followup)} onClick={()=>execute()}>{followup ? '새 동의로 답변 반영 실행' : '동의하고 상담 실행'}</button>}
      {canExecute && attempted && !busy && !run.current && pending.current && <button className={workspaceStyles.outline} type="button" onClick={()=>execute(true)}>기존 요청 상태 재확인</button>}
      <button className={workspaceStyles.primary} type="button" disabled={busy} onClick={lookup}>저장된 상담 결과 확인</button>
      {run.current&&(busy||result?.status==='accepted')&&<button className={workspaceStyles.outline} type="button" onClick={cancel}>결과 확인 취소</button>}
      {canExecute && selected && <button className={workspaceStyles.quiet} type="button" disabled={busy} onClick={withdraw}>기초정보 사본 사용 철회</button>}</div>
    <small>저장된 결과를 확인할 때는 새 AI 실행이나 비용이 발생하지 않습니다.</small>
    {message&&<p role="status">{message}</p>}
    {result?.status==='succeeded'&&result.proposal&&<div role="status">
      <strong>{result.providerMode==='provider'?(environment?'AI 상담 결과':'실제 AI 상담 결과 · 합성 시험'):'모의 상담 결과 · 실제 AI 아님'}</strong>
      <p style={{whiteSpace:'pre-line'}}>{result.proposal.action}</p><strong>이유</strong><p style={{whiteSpace:'pre-line'}}>{result.proposal.reason}</p>
      {result.proposal.question&&<><strong>추가 확인</strong><p>{version==='21' && result.proposal.ask==='meeting-time' ? '약속한 협의 시점이 지났습니까?' : result.proposal.question}</p><p>{result.proposal.questionReason}</p>
        {version==='21' && !skipped && !followup && <div className={styles.followupActions}>
          {result.runId && result.proposal.options?.map(option=><button className={workspaceStyles.outline} key={option} type="button" onClick={()=>{
            setFollowup({previousRunId:result.runId!,answer:option});setStorageAgree(false);setTransferAgree(false);setAttempted(false);pending.current=null;run.current=null;
          }}>{option}</button>)}
          <button className={workspaceStyles.outline} type="button" onClick={()=>setSkipped(true)}>건너뛰기</button>
        </div>}</>}
      <small>{result.providerMode==='provider'?'사용량 기준 추정 비용':'모의 추정 비용'}: ${((result.usage?.estimateMicroUsd??0)/1000000).toFixed(6)} · 실제 청구액 미확인</small>
    </div>}
    {result && result.status!=='succeeded' && result.status!=='none' && <p role="status">실행 상태: {result.status==='reconciling'?'확인 필요 · 다시 전송하지 마세요':result.status==='cancelled'?'취소됨':'접수됨 · 상태 확인 필요'}</p>}
  </section>;
}
