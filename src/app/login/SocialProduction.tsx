'use client';
import { useEffect, useRef, useState } from 'react';
import { afterSignup, loginReturn, serviceReturn } from '@/lib/service-return';
import Link from 'next/link';
import { GoogleAuthProvider, reauthenticateWithPopup, signInWithCustomToken, signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { confirmServerSession, recordRecentLogin, type LoginMethod } from '@/lib/auth-session-bridge';
import type { SocialIntent, SocialProvider } from '@/lib/social-types';
import styles from './login.module.css';

const names:Record<SocialProvider,string>={google:'구글',kakao:'카카오',naver:'네이버'};
const providerStyles:Record<SocialProvider,string>={google:styles.google,kakao:styles.kakao,naver:styles.naver};
const destinations:Record<SocialProvider,string>={google:'https://accounts.google.com/o/oauth2/v2/auth',kakao:'https://kauth.kakao.com/oauth/authorize',naver:'https://nid.naver.com/oauth2.0/authorize'};
function ProviderMark({name}:{name:SocialProvider}) {
  if(name==='google') return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 18 18">
    <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.909c1.702-1.567 2.683-3.874 2.683-6.614Z"/>
    <path fill="#34A853" d="M9 18c2.43 0 4.468-.806 5.957-2.181l-2.909-2.258c-.806.54-1.837.859-3.048.859-2.345 0-4.329-1.583-5.037-3.71H.957v2.332A9 9 0 0 0 9 18Z"/>
    <path fill="#FBBC05" d="M3.963 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.281-1.71V4.958H.957a9 9 0 0 0 0 8.084Z"/>
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.346l2.581-2.582C13.464.892 11.426 0 9 0A9 9 0 0 0 .957 4.958L3.963 7.29C4.671 5.163 6.655 3.58 9 3.58Z"/>
  </svg>;
  if(name==='kakao') return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
    <path fill="#000" d="M12 3C5.94 3 1 6.84 1 11.57c0 3.04 2.04 5.71 5.12 7.23l-1.04 3.85c-.1.36.3.65.6.45l4.57-3.07c.57.07 1.15.11 1.75.11 6.08 0 11-3.84 11-8.57S18.08 3 12 3Z"/>
  </svg>;
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
    <path fill="#fff" d="M0 0h6.1l5.8 9V0H18v18h-6.1L6.1 9v9H0Z"/>
  </svg>;
}

export default function SocialProduction({providers,recentLogin,stage}:{
  providers: SocialProvider[];
  recentLogin: LoginMethod | null;
  stage?: string;
}) {
  const resume=providers.find(value=>stage==='link-'+value)??null;
  const [provider,setProvider]=useState<SocialProvider|null>(resume);
  const [intent,setIntent]=useState<SocialIntent>(resume?'link':'login'),[terms,setTerms]=useState(false),[privacy,setPrivacy]=useState(false);
  const [connect,setConnect]=useState(stage==='connect'),[needLogin,setNeedLogin]=useState(stage==='connect-needed');
  const [agreed,setAgreed]=useState(false),[busy,setBusy]=useState(stage==='finish');
  const [reauthRequired,setReauthRequired]=useState(false);
  const [message,setMessage]=useState(stage==='cancelled'?'간편 인증이 취소되었습니다.'
    :stage==='failed'?'간편 인증을 완료하지 못했습니다. 기존 로그인 방법을 확인하거나 고객 지원에 문의해 주세요.':'');
  const [linkedReturn,setLinkedReturn]=useState<string | null>(null);
  const [sessionConflict,setSessionConflict]=useState<SocialProvider|null>(null);
  const finishing=useRef(false);
  useEffect(()=>{
    if(stage!=='finish'||finishing.current)return;
    finishing.current=true;
    void (async()=>{try{
      const response=await fetch('/api/auth/social/finish',{method:'POST',credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error();
      const data:unknown=await response.json();
      if(!data||typeof data!=='object'||!('token' in data)||typeof data.token!=='string'||!('provider' in data)||typeof data.provider!=='string'||!Object.hasOwn(names,data.provider)||!('intent' in data)||!['login','signup','reauth-google'].includes(String(data.intent)))throw Error();
      const user=await signInWithCustomToken(auth,data.token);await confirmServerSession(await user.user.getIdToken());
      if(data.intent!=='reauth-google')try{recordRecentLogin(localStorage,data.provider as SocialProvider)}catch{/* optional */}
      let next='/dashboard';
      if(data.intent!=='reauth-google')try{const saved=sessionStorage.getItem('bd-social-return');next=loginReturn(saved);sessionStorage.removeItem('bd-social-return')}catch{/* optional */}
      window.location.replace(data.intent==='reauth-google'?'/login?social=connect':data.intent==='signup'?afterSignup(next):next);
      return;
    }catch{
      await signOut(auth).catch(()=>{});await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'}).catch(()=>{});
      setMessage('로그인 상태를 확인하지 못했습니다. 간편 로그인으로 다시 확인해 주세요.');window.history.replaceState(null,'','/login');
      setBusy(false);
    }})();
  },[stage]);

  function choose(next:SocialIntent, selected:SocialProvider|null=null) {
    setSessionConflict(null);setReauthRequired(false);
    setIntent(next);setProvider(selected);setTerms(false);setPrivacy(false);setAgreed(false);setMessage('');
  }
  async function logoutToContinue(resumeLink=false){
    if(!sessionConflict||busy)return;
    setBusy(true);setMessage('');
    try{
      await signOut(auth);
      const response=await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error'});
      if(!response.ok||(await response.json())?.success!==true)throw Error();
      if(resumeLink){
        const next='/login?social=link-'+sessionConflict;
        window.location.replace('/login?next='+encodeURIComponent(next));
        return;
      }
      choose(intent,intent==='signup'?sessionConflict:null);
      setMessage(intent==='signup'?'로그아웃했습니다. 새 계정에 가입하려면 약관과 개인정보 처리 내용을 확인해 주세요.':'로그아웃했습니다. 로그인 방법을 선택해 주세요.');
    }catch{
      setMessage('로그아웃을 확인하지 못했습니다. MY BizDive에서 로그인 상태를 확인해 주세요.');
    }finally{setBusy(false)}
  }
  async function start(provider:SocialProvider){
    if(!provider||busy||(intent==='signup'&&(!terms||!privacy))||(intent==='link'&&!agreed))return;
    setBusy(true);setMessage('');
    try{
      const next=new URLSearchParams(window.location.search).get('next');
      if(intent!=='link')try{sessionStorage.setItem('bd-social-return',loginReturn(next))}catch{/* optional */}
      const response=await fetch('/api/auth/social/start',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider,intent,termsAccepted:intent==='signup'&&terms,privacyAccepted:intent==='signup'&&privacy,linkAccepted:intent==='link'&&agreed})});
      const data:unknown=await response.json();
      if(response.status===409&&intent!=='link'&&data&&typeof data==='object'&&'error' in data&&data.error==='already_signed_in'){
        setReauthRequired('reauthRequired' in data&&data.reauthRequired===true);
        setSessionConflict(provider);setBusy(false);return;
      }
      if(response.status===401&&intent==='link'&&data&&typeof data==='object'&&'error' in data&&data.error==='reauth_required'){
        setAgreed(false);setReauthRequired(true);setSessionConflict(provider);setBusy(false);return;
      }
      if(!response.ok||!data||typeof data!=='object'||!('authorization' in data)||typeof data.authorization!=='string')throw Error();
      const target=new URL(data.authorization),expected=new URL(destinations[provider]);if(target.origin!==expected.origin||target.pathname!==expected.pathname)throw Error();
      window.location.assign(target.href);
    }catch{setMessage('간편 인증을 시작하지 못했습니다. 잠시 후 다시 확인해 주세요.');setBusy(false)}
  }
  async function link(){
    if(!agreed||busy)return;setBusy(true);setMessage('');
    try{const response=await fetch('/api/auth/social/link',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({agreed:true})});const data:unknown=await response.json();
      if(!response.ok||!data||typeof data!=='object'||!('linked' in data)||data.linked!==true)throw Error();
      let destination='/dashboard';
      try {
        destination=serviceReturn(sessionStorage.getItem('bd-social-return'));
        sessionStorage.removeItem('bd-social-return');
      } catch { /* A missing return address must not undo a successful link. */ }
      setLinkedReturn(destination);
      setConnect(false);setNeedLogin(false);window.history.replaceState(null,'','/login');setMessage('현재 계정에 간편 로그인을 연결했습니다. 다음부터 연결한 방법으로 로그인할 수 있습니다.');
    }catch{setMessage('연결을 확인하지 못했습니다. 기존 계정의 로그인 상태를 확인하거나 고객 지원에 문의해 주세요.')}
    finally{setBusy(false)}
  }
  async function confirmExistingGoogle(){
    if(busy)return;setBusy(true);setMessage('');
    try{
      await auth.authStateReady();const current=auth.currentUser;
      if(!current||!current.providerData.some(item=>item.providerId==='google.com')){
        const response=await fetch('/api/auth/social/google-reauth',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});
        const data:unknown=await response.json();
        if(!response.ok||!data||typeof data!=='object'||!('authorization' in data)||typeof data.authorization!=='string')throw Error('REAUTH_UNAVAILABLE');
        const target=new URL(data.authorization),expected=new URL(destinations.google);
        if(target.origin!==expected.origin||target.pathname!==expected.pathname)throw Error('REAUTH_UNAVAILABLE');
        window.location.assign(target.href);return;
      }
      const uid=current.uid,verified=await reauthenticateWithPopup(current,new GoogleAuthProvider());
      if(verified.user.uid!==uid)throw Error('REAUTH_UNAVAILABLE');
      await confirmServerSession(await verified.user.getIdToken(true));
      setNeedLogin(false);setConnect(true);window.history.replaceState(null,'','/login?social=connect');
    }catch{setMessage('기존 구글 로그인 상태를 확인하지 못했습니다. 기존 로그인 방법으로 본인 확인을 진행해 주세요.')}
    finally{setBusy(false)}
  }
  if(stage==='finish'&&busy)return <section aria-label="간편 로그인" className={styles.previewChoices} data-flow="confirm">
    <h2 role="status" className={styles.progress}>로그인을 완료하고 있습니다</h2>
  </section>;
  if(!providers.length&&!message&&!needLogin&&!connect&&!busy)return null;
  return <section aria-label="간편 로그인" className={styles.previewChoices} data-flow={needLogin||connect||linkedReturn||sessionConflict?'confirm':intent}>
    {(needLogin||connect)&&<h2>기존 계정 확인</h2>}
    {needLogin&&<><p>기존 계정이 있다면 기존 로그인 방법으로 본인 확인을 마친 후 간편 로그인을 연결해 주세요. <Link href="/login?next=%2Flogin%3Fsocial%3Dconnect">이메일로 로그인</Link></p><button type="button" disabled={busy} onClick={()=>void confirmExistingGoogle()}>기존 구글 계정으로 본인 확인</button></>}
    {connect&&<><p>본인 확인한 기존 계정에 방금 인증한 간편 로그인 방법을 연결합니다.</p><label><input type="checkbox" checked={agreed} onChange={event=>setAgreed(event.target.checked)} disabled={busy}/> 현재 계정에 연결하는 데 동의합니다.</label><button type="button" disabled={!agreed||busy} onClick={()=>void link()}>기존 계정에 연결</button></>}
    {sessionConflict&&<>
      {reauthRequired?<><h2>{names[sessionConflict]} 연결을 위해 다시 로그인해 주세요</h2>
      <p role="status">기존 진단 기록이 있는 계정으로 로그인하면 {names[sessionConflict]} 연결 화면으로 돌아옵니다. 5분 안에 연결을 마쳐 주세요.</p>
      <button type="button" disabled={busy} onClick={()=>void logoutToContinue(true)}>로그아웃 후 기존 계정으로 다시 로그인</button>
      </>:<>
      <h2>이미 BizDive에 로그인되어 있습니다</h2>
      <p role="status">기존 진단 기록을 계속 보려면 현재 계정에 {names[sessionConflict]} 로그인을 연결하세요. {intent==='signup'?'새 계정에는 기존 기록이 표시되지 않습니다.':'다른 계정으로 로그인하려면 먼저 로그아웃하세요.'}</p>
      <button type="button" disabled={busy} onClick={()=>choose('link',sessionConflict)}>현재 계정에 {names[sessionConflict]} 로그인 연결하기</button>
      </>}
      <div className={styles.intentHeading}>
        <Link href="/dashboard" prefetch={false}>MY BizDive로 이동</Link>
        {intent!=='link'&&<button type="button" disabled={busy} onClick={()=>void logoutToContinue()}>{intent==='signup'?'로그아웃 후 새로 가입':'로그아웃 후 다른 계정으로 로그인'}</button>}
        {intent==='link'&&<button type="button" onClick={()=>choose('login')} disabled={busy}>로그인으로 돌아가기</button>}
      </div>
    </>}
    {!needLogin&&!connect&&!linkedReturn&&!sessionConflict&&providers.length>0&&<>
      {intent!=='login'&&<div className={styles.intentHeading}>
        <h2>{intent==='signup'?'회원가입':'기존 계정에 연결'}</h2>
        <button type="button" onClick={()=>choose('login')} disabled={busy}>로그인으로 돌아가기</button>
      </div>}
      {intent==='signup'&&<p>이미 가입했다면 이전 방법으로 로그인해 주세요. 새 계정에는 기존 기록이 표시되지 않습니다.</p>}
      {intent==='link'&&<p>{provider?'현재 계정에 '+names[provider]+' 로그인을 추가합니다. 기존 진단 기록은 그대로 유지됩니다.':'기존 계정으로 로그인한 상태에서 추가할 방법을 선택해 주세요.'}</p>}
      <div className={styles.providerList}>
        {providers.map(value=><button key={value} type="button"
          className={`${styles.providerButton} ${providerStyles[value]}`} disabled={busy}
          aria-pressed={intent==='login'?undefined:provider===value}
          onClick={()=>{if(intent==='login')void start(value);else choose(intent,value)}}>
          <ProviderMark name={value}/>
          <span>{value==='google'?'Google':names[value]}{intent==='login'?(value==='google'?'로 로그인':' 로그인'):intent==='signup'?'로 가입':' 연결'}</span>
          {intent==='login'&&recentLogin===value&&<span className={styles.socialRecent}>최근 로그인</span>}
        </button>)}
      </div>
      {provider&&intent!=='login'&&<div className={styles.permissions}>
        {intent==='link'?<label><input type="checkbox" checked={agreed} onChange={event=>setAgreed(event.target.checked)} disabled={busy}/>현재 로그인한 계정에 연결합니다.</label>:<>
          <label><input type="checkbox" checked={terms} onChange={event=>setTerms(event.target.checked)} disabled={busy}/><span><Link href="/terms">이용약관</Link>에 동의합니다.</span></label>
          <label><input type="checkbox" checked={privacy} onChange={event=>setPrivacy(event.target.checked)} disabled={busy}/><span><Link href="/privacy">개인정보 처리</Link>에 동의합니다.</span></label>
        </>}
        <button type="button" className={styles.socialSubmit} disabled={busy||(intent==='signup'?(!terms||!privacy):!agreed)} onClick={()=>void start(provider)}>
          {intent==='link'?'동의하고 연결하기':'동의하고 가입하기'}
        </button>
      </div>}
      {intent==='login'&&<div className={styles.alternatives}>
        <button type="button" disabled={busy} onClick={()=>choose('signup')}>회원가입</button>
        <button type="button" disabled={busy} onClick={()=>choose('link')}>기존 계정에 연결</button>
      </div>}
    </>}
    {linkedReturn&&<Link href={linkedReturn}>연결한 계정으로 계속하기</Link>}
    {busy&&<p role="status" className={styles.progress}>{sessionConflict?'로그아웃하고 있습니다.':'인증을 진행하고 있습니다.'}</p>}{message&&<p role="status">{message}</p>}
  </section>;
}
