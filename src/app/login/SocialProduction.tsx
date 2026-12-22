'use client';
import { useEffect, useRef, useState } from 'react';
import { afterSignup, serviceReturn } from '@/lib/service-return';
import Link from 'next/link';
import { GoogleAuthProvider, reauthenticateWithPopup, signInWithCustomToken, signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { confirmServerSession, recordRecentLogin, type LoginMethod } from '@/lib/auth-session-bridge';
import type { SocialIntent, SocialProvider } from '@/lib/social-types';
import styles from './login.module.css';

const names:Record<SocialProvider,string>={google:'구글',kakao:'카카오',naver:'네이버'};
const providerStyles:Record<SocialProvider,string>={google:styles.google,kakao:styles.kakao,naver:styles.naver};
const destinations:Record<SocialProvider,string>={google:'https://accounts.google.com/o/oauth2/v2/auth',kakao:'https://kauth.kakao.com/oauth/authorize',naver:'https://nid.naver.com/oauth2.0/authorize'};
export default function SocialProduction({recentLogin=null}:{recentLogin?:LoginMethod|null}={}) {
  const [providers,setProviders]=useState<SocialProvider[]>([]),[provider,setProvider]=useState<SocialProvider|null>(null);
  const [intent,setIntent]=useState<SocialIntent>('login'),[terms,setTerms]=useState(false),[privacy,setPrivacy]=useState(false);
  const [connect,setConnect]=useState(false),[needLogin,setNeedLogin]=useState(false),[agreed,setAgreed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [linkedReturn,setLinkedReturn]=useState<string | null>(null);
  const finishing=useRef(false);
  useEffect(()=>{
    void (async()=>{try{
    const response=await fetch('/api/auth/social/providers',{cache:'no-store'});if(!response.ok)return;
    const data:unknown=await response.json();
    if(!data||typeof data!=='object'||!('providers' in data)||!Array.isArray(data.providers))return;
    const enabled=data.providers.filter((value:unknown):value is SocialProvider=>typeof value==='string'&&Object.hasOwn(names,value));
    if(!enabled.length)return;setProviders(enabled);
    const query=new URLSearchParams(window.location.search),stage=query.get('social');
    if(stage==='connect-needed')setNeedLogin(true);
    if(stage==='connect')setConnect(true);
    if(stage==='linked')setMessage('기존 계정에서 연결 상태를 확인한 뒤 다시 로그인해 주세요.');
    if(stage==='failed'||stage==='cancelled')setMessage(stage==='cancelled'?'간편 인증이 취소되었습니다.':'간편 인증을 완료하지 못했습니다. 기존 로그인 방법을 확인하거나 고객 지원에 문의해 주세요.');
    if(stage!=='finish'||finishing.current)return;finishing.current=true;setBusy(true);
    void (async()=>{try{
      const response=await fetch('/api/auth/social/finish',{method:'POST',credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error();
      const data:unknown=await response.json();
      if(!data||typeof data!=='object'||!('token' in data)||typeof data.token!=='string'||!('provider' in data)||typeof data.provider!=='string'||!Object.hasOwn(names,data.provider)||!('intent' in data)||!['login','signup','reauth-google'].includes(String(data.intent)))throw Error();
      const user=await signInWithCustomToken(auth,data.token);await confirmServerSession(await user.user.getIdToken());
      if(data.intent!=='reauth-google')try{recordRecentLogin(localStorage,data.provider as SocialProvider)}catch{/* optional */}
      let next='/dashboard';
      if(data.intent!=='reauth-google')try{const saved=sessionStorage.getItem('bd-social-return');next=serviceReturn(saved);sessionStorage.removeItem('bd-social-return')}catch{/* optional */}
      window.location.replace(data.intent==='reauth-google'?'/login?social=connect':data.intent==='signup'?afterSignup(next):next);
    }catch{
      await signOut(auth).catch(()=>{});await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'}).catch(()=>{});
      setMessage('로그인 상태를 확인하지 못했습니다. 간편 로그인으로 다시 확인해 주세요.');window.history.replaceState(null,'','/login');
    }finally{setBusy(false)}})();
    }catch{/* Disabled or unavailable: do not process callback parameters. */}})();
  },[]);
  async function start(){
    if(!provider||busy||(intent==='signup'&&(!terms||!privacy))||(intent==='link'&&!agreed))return;
    setBusy(true);setMessage('');
    try{
      const next=new URLSearchParams(window.location.search).get('next');
      if(intent!=='link')try{sessionStorage.setItem('bd-social-return',serviceReturn(next))}catch{/* optional */}
      const response=await fetch('/api/auth/social/start',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider,intent,termsAccepted:intent==='signup'&&terms,privacyAccepted:intent==='signup'&&privacy,linkAccepted:intent==='link'&&agreed})});
      const data:unknown=await response.json();if(!response.ok||!data||typeof data!=='object'||!('authorization' in data)||typeof data.authorization!=='string')throw Error();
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
  if(!providers.length&&!message&&!needLogin&&!connect&&!busy)return null;
  return <section aria-label="간편 로그인" className={styles.previewChoices}>
    <h2>간편 로그인</h2>
    {needLogin&&<><p>기존 계정이 있다면 기존 로그인 방법으로 본인 확인을 마친 후 간편 로그인을 연결해 주세요. <Link href="/login?next=%2Flogin%3Fsocial%3Dconnect">이메일로 로그인</Link></p><button type="button" disabled={busy} onClick={()=>void confirmExistingGoogle()}>기존 구글 계정으로 본인 확인</button></>}
    {connect&&<><p>본인 확인한 기존 계정에 방금 인증한 간편 로그인 방법을 연결합니다.</p><label><input type="checkbox" checked={agreed} onChange={event=>setAgreed(event.target.checked)} disabled={busy}/> 현재 계정에 연결하는 데 동의합니다.</label><button type="button" disabled={!agreed||busy} onClick={()=>void link()}>기존 계정에 연결</button></>}
    {!needLogin&&!connect&&providers.length>0&&<>
      <div className={styles.providerList}>{providers.map(value=><button key={value} type="button" className={`${styles.providerButton} ${providerStyles[value]}`} disabled={busy} aria-pressed={provider===value} onClick={()=>{setProvider(value);setTerms(false);setPrivacy(false);setAgreed(false);setMessage('')}}><span>{names[value]}</span>{recentLogin===value&&<span className={styles.socialRecent}>최근 로그인</span>}</button>)}</div>
      {provider&&<><fieldset><legend>이용 방법</legend><label><input type="radio" name="social-intent" checked={intent==='login'} onChange={()=>{setIntent('login');setTerms(false);setPrivacy(false);setAgreed(false)}} disabled={busy}/> 간편 로그인</label><label><input type="radio" name="social-intent" checked={intent==='signup'} onChange={()=>{setIntent('signup');setTerms(false);setPrivacy(false);setAgreed(false)}} disabled={busy}/> 새 회원가입</label><label><input type="radio" name="social-intent" checked={intent==='link'} onChange={()=>{setIntent('link');setTerms(false);setPrivacy(false);setAgreed(false)}} disabled={busy}/> 로그인된 기존 계정에 연결</label></fieldset>
        {intent==='signup'&&<p>기존 회원은 기존 방법으로 로그인한 뒤 연결해 주세요. 새로 가입하면 기존 기록이 자동으로 연결되지 않습니다.</p>}
        {intent==='link'&&<label><input type="checkbox" checked={agreed} onChange={event=>setAgreed(event.target.checked)} disabled={busy}/> 현재 로그인한 계정에 연결합니다.</label>}
        {intent==='signup'&&<><label><input type="checkbox" checked={terms} onChange={event=>setTerms(event.target.checked)} disabled={busy}/> <Link href="/terms">이용약관</Link>에 동의합니다.</label><label><input type="checkbox" checked={privacy} onChange={event=>setPrivacy(event.target.checked)} disabled={busy}/> <Link href="/privacy">개인정보 처리</Link>에 동의합니다.</label></>}
        <button type="button" className={styles.socialSubmit} disabled={busy||(intent==='signup'&&(!terms||!privacy))||(intent==='link'&&!agreed)} onClick={()=>void start()}>{busy?'확인 중':intent==='link'?`${names[provider]} 연결`:`${names[provider]}로 ${intent==='signup'?'가입':'로그인'}`}</button></>}
    </>}
    {linkedReturn&&<Link href={linkedReturn}>연결한 계정으로 계속하기</Link>}
    {busy&&<p role="status">로그인 상태를 확인하고 있습니다.</p>}{message&&<p role="status">{message}</p>}
  </section>;
}
