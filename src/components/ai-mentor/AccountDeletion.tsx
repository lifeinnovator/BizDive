'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from './MentorWorkspace.module.css';

type Phase='accepted'|'cleaning'|'primary_removed';
async function post(path:string,csrfToken:string,body:unknown){
  const response=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{'content-type':'application/json','x-csrf-token':csrfToken},body:JSON.stringify(body)});
  const value=await response.json();
  if(!response.ok || value.mode!=='storage' || !value.data)throw Error(value.error?.code==='DATA_UNAVAILABLE'?'삭제 처리 상태를 확인할 수 없습니다. 기존 요청으로 다시 확인해 주세요.':value.error?.message || '삭제 처리 상태를 확인할 수 없습니다.');
  return value.data as {phase:Phase};
}

export function AccountDeletion({cid,revision,csrfToken,disabled}:{cid:string;revision:number;csrfToken:string;disabled:boolean}){
  const router=useRouter();
  const dialog=useRef<HTMLDialogElement>(null),locked=useRef(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function request(){
    if(locked.current)return;locked.current=true;setBusy(true);setMessage('');
    try{
      const result=await post(`/api/ai/consultations/${encodeURIComponent(cid)}/deletion`,csrfToken,{expectedRevision:revision});
      if(!['accepted','cleaning','primary_removed'].includes(result.phase))throw Error('이전에 보류된 삭제 요청은 자동으로 이어갈 수 없습니다. 처리 상태를 확인해 주세요.');
      router.replace(`/ai-mentor?deletion=${encodeURIComponent(cid)}`);
    }catch(error){setMessage(error instanceof Error ? error.message : '삭제 요청 상태를 확인할 수 없습니다.');locked.current=false;setBusy(false)}
  }
  return <>
    <button type="button" className={styles.quiet} disabled={disabled||busy} onClick={()=>dialog.current?.showModal()}>이 상담 삭제</button>
    <dialog ref={dialog} className={styles.discardDialog} aria-labelledby="account-delete-title" onCancel={event=>{if(busy)event.preventDefault()}}>
      <h2 id="account-delete-title">이 상담을 삭제하시겠습니까?</h2>
      <p>저장된 상담 원문, 선택 정보와 결과를 삭제합니다. 삭제는 되돌릴 수 없습니다. 회계·한도 집계와 삭제 확인 기록은 남으며, 백업은 별도로 관리될 수 있습니다.</p>
      <p role="status">{message}</p>
      <button type="button" className={styles.outline} disabled={busy} onClick={()=>dialog.current?.close()}>취소</button>
      <button type="button" className={styles.primary} disabled={busy} onClick={()=>void request()}>{busy?'요청 확인 중':'삭제 요청'}</button>
    </dialog>
  </>;
}

export function DeletionProgress({cid,csrfToken,initialPhase}:{cid:string;csrfToken:string;initialPhase:Phase}){
  const [phase,setPhase]=useState(initialPhase),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const locked=useRef(false),started=useRef(false);
  async function advance(){
    if(locked.current || phase==='primary_removed')return;locked.current=true;setBusy(true);setMessage('');
    try{
      let current:Phase=phase;
      for(let step=0;step<40 && current!=='primary_removed';step++){
        const result=await post(`/api/ai/consultations/${encodeURIComponent(cid)}/deletion/step`,csrfToken,{});
        if(!['accepted','cleaning','primary_removed'].includes(result.phase))throw Error('삭제 처리 상태를 확인할 수 없습니다.');
        current=result.phase;setPhase(current);
      }
      if(current!=='primary_removed')setMessage('일부 처리가 남았습니다. 계속 처리해 주세요.');
    }catch(error){setMessage(error instanceof Error ? error.message : '삭제 처리 상태를 확인할 수 없습니다.')}
    finally{locked.current=false;setBusy(false)}
  }
  useEffect(()=>{if(!started.current && initialPhase!=='primary_removed'){started.current=true;void advance()}},[]); // eslint-disable-line react-hooks/exhaustive-deps
  return <main className={styles.app}><section className={styles.storage} aria-labelledby="deletion-progress-title">
    <h1 id="deletion-progress-title">상담 삭제 상태</h1>
    {phase==='primary_removed' ? <p role="status">이 앱이 식별한 기본 저장소의 상담 원문, 선택 정보와 결과를 삭제했습니다. 회계·한도 집계와 삭제 확인 기록은 남으며, 기존 백업이나 다른 경로의 기록은 별도로 확인해야 합니다.</p>
      : <p role="status">{busy?'상담에 연결된 기록을 삭제하고 있습니다.':'삭제 처리가 완료되지 않았습니다.'} 이 페이지를 다시 열어 이어서 처리할 수 있습니다.</p>}
    {message&&<p role="alert">{message}</p>}
    {phase!=='primary_removed'&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void advance()}>삭제 처리 계속</button>}
    <p><Link href="/ai-mentor">상담으로 돌아가기</Link> · <Link href="/dashboard">대시보드</Link></p>
  </section></main>;
}
