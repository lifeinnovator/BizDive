'use client';
import { useState } from 'react';
import Link from 'next/link';
import styles from './MentorWorkspace.module.css';

export default function StorageConsentGate({notice,policyVersion,revision,csrfToken}:{notice:{version:string;text:string};policyVersion:string;revision:number;csrfToken:string}) {
  const [checks,setChecks]=useState([false,false,false]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function confirm(){
    if(busy||!checks.every(Boolean))return;setBusy(true);setMessage('');
    try{
      const response=await fetch('/api/ai/consents',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
        body:JSON.stringify({expectedRevision:revision,policyVersion,noticeVersion:notice.version,history:true,processing:true,ownOrPermissionedInputs:true}),signal:AbortSignal.timeout(15000)});
      const result:unknown=await response.json();
      if(!response.ok||!result||typeof result!=='object'||!('mode' in result)||result.mode!=='storage'||!('data' in result)||!result.data||typeof result.data!=='object'||!('active' in result.data)||result.data.active!==true)throw Error();
      window.location.reload();
    }catch{setMessage('동의 상태를 확인하지 못했습니다. 다시 확인해 주세요.');setBusy(false)}
  }
  return <main className={styles.gate}><section className={styles.storage} aria-labelledby="storage-consent-title">
    <h1 id="storage-consent-title">상담 저장 안내 확인</h1><p>{notice.text}</p>
    {['이 계정에 상담과 자료를 저장하는 데 동의합니다.','저장된 내용을 상담 제공을 위해 처리하는 데 동의합니다.','직접 소유하거나 사용할 권한이 있는 자료만 입력합니다.'].map((label,index)=><label className={styles.consentCheck} key={label}><input type="checkbox" checked={checks[index]} disabled={busy} onChange={event=>setChecks(checks.map((value,i)=>i===index?event.target.checked:value))}/>{label}</label>)}
    <button type="button" className={styles.primary} disabled={busy||!checks.every(Boolean)} onClick={()=>void confirm()}>{busy?'확인 중':'동의하고 계속'}</button>
    <p role="status">{message}</p><Link href="/dashboard">대시보드</Link>
  </section></main>;
}
