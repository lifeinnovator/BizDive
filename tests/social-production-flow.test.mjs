import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import * as crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
function load(file, imports={}) {
  const exports={};
  const {outputText}=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  new Function('exports','require',outputText)(exports,key=>{assert.ok(Object.hasOwn(imports,key),key);return imports[key]});
  return exports;
}
const provider=load('src/lib/social-provider-server.ts',{'server-only':{},'node:crypto':crypto});
const targetModule=load('src/lib/social-target.ts');
const keyModule=load('src/lib/social-mapping-key.ts',{'server-only':{},'node:crypto':crypto});
const flowModule=load('src/lib/social-flow-server.ts',{'server-only':{},'node:crypto':crypto,'firebase-admin/firestore':{getFirestore:app=>app.db},'./ai-mentor/development-config':{developmentConfig:()=>null},'./social-provider-server':provider,'./social-target':targetModule,'./social-mapping-key':keyModule});
const ticketModule=load('src/lib/social-session-ticket.ts',{'server-only':{},'node:crypto':crypto});
const httpModule=load('src/lib/social-production-http.ts',{'server-only':{}});

function memoryDb() {
  let records=new Map(),chain=Promise.resolve(),directReads=0;
  const snapshot=(store,key)=>({exists:store.has(key),data:()=>store.get(key)});
  const db={projectId:'bizdive',seed:(name,id,value)=>{const key=`${name}/${id}`;if(value===null)records.delete(key);else records.set(key,value)},readCount:()=>directReads,collection:name=>({doc:id=>({id,key:`${name}/${id}`,
      create:async value=>db.runTransaction(tx=>tx.create({key:`${name}/${id}`},value)),get:async()=>{directReads++;return snapshot(records,`${name}/${id}`)}})}),
    runTransaction:async fn=>{
      const run=chain.then(async()=>{
        const next=new Map(records);
        const tx={get:async ref=>snapshot(next,ref.key),create:(ref,value)=>{if(next.has(ref.key))throw Error('CONFLICT');next.set(ref.key,value)},update:(ref,value)=>{if(!next.has(ref.key))throw Error('MISSING');next.set(ref.key,{...next.get(ref.key),...value})}};
        const value=await fn(tx);records=next;return value;
      });
      chain=run.catch(()=>{});return run;
    }};
  return db;
}
function fixture() {
  const db=memoryDb(),users=new Set(['existing-a','existing-b']),created=[];
  let now=1000000,failCreate=false,failMint=false,counter=0;
  const config=Object.fromEntries(['google','kakao','naver'].map(p=>[p,{clientId:`synthetic-${p}`,clientSecret:'synthetic',redirectUri:`https://www.bizdive.kr/api/auth/social/callback/${p}`}])) ;
  const dependencies={db,env:{NODE_ENV:'production',BIZDIVE_SOCIAL_PRODUCTION:'1',BIZDIVE_SOCIAL_TARGET:'production',BIZDIVE_SOCIAL_FIREBASE_PROJECT_ID:'bizdive',NEXT_PUBLIC_FIREBASE_PROJECT_ID:'bizdive'},host:'www.bizdive.kr',config,
    now:()=>now,eligible:async uid=>users.has(uid),freshUid:async()=>`new-${++counter}`,
    nativeGoogleOwner:async()=>null,
    findGoogleUid:async subject=>{if(subject!=='subject-google')throw Error('DENIED');return 'existing-a'},
    createFreshUser:async uid=>{if(failCreate)throw Error('CREATE_UNCERTAIN');if(users.has(uid))throw Error('CONFLICT');users.add(uid);created.push(uid)},
    mint:async uid=>{if(failMint)throw Error('MINT_FAILED');return `token-for-${uid}`},
    transport:async(url,init)=>({ok:true,json:async()=>init.method==='POST'?{access_token:'synthetic-token'}:url.includes('googleapis')?{sub:'subject-google'}:url.includes('kakao')?{id:12345}:{resultcode:'00',response:{id:'subject-naver'}}})};
  const runtime={app:{options:{projectId:'bizdive'},db},mappingKey:'K'.repeat(43)};
  db.seed('bd_social_configuration','mapping-key-v1',{schema:'bd-social-mapping-key-v1',projectId:'bizdive',proof:keyModule.socialMappingKeyProof('bizdive',runtime.mappingKey)});
  const flow=flowModule.productionSocialFlow(dependencies,runtime);
  const identity=uid=>({uid,authTime:now,sessionBinding:'a'.repeat(64)});
  return {flow,db,dependencies,runtime,identity,created,advance:ms=>{now+=ms},failCreate:()=>{failCreate=true},failMint:value=>{failMint=value}};
}
async function complete(flow,p,intent,identity=null,agreed=false) {
  const s=await flow.start(p,intent,identity,agreed);
  return flow.complete(p,s.state,s.binding,'synthetic-code',identity);
}

test('production boundary is closed for missing enablement, host, key, project or emulator mix',()=>{
  const f=fixture();
  for(const overrides of [{env:{NODE_ENV:'production'}},{env:{NODE_ENV:'development',BIZDIVE_SOCIAL_PRODUCTION:'1'}},{host:'127.0.0.1:43752'},{env:{...f.dependencies.env,FIRESTORE_EMULATOR_HOST:'127.0.0.1:1'}}])
    assert.throws(()=>flowModule.productionSocialFlow({...f.dependencies,...overrides},f.runtime));
  assert.throws(()=>flowModule.productionSocialFlow(f.dependencies,{...f.runtime,app:{...f.runtime.app,db:memoryDb()}}));
  assert.throws(()=>flowModule.productionSocialFlow(f.dependencies,{...f.runtime,app:{...f.runtime.app,options:{projectId:'demo-test'}}}));
  assert.throws(()=>flowModule.productionSocialFlow(f.dependencies,{...f.runtime,mappingKey:'short'}));
});
test('only fixed production project and hostname pass, including existing VITE configuration',()=>{
  const env=fixture().dependencies.env;
  assert.equal(targetModule.socialTarget(env,'www.bizdive.kr').projectId,'bizdive');
  assert.equal(targetModule.socialTarget({...env,NEXT_PUBLIC_FIREBASE_PROJECT_ID:undefined,VITE_FIREBASE_PROJECT_ID:'bizdive'},'www.bizdive.kr').projectId,'bizdive');
  for(const changed of [{...env,VITE_FIREBASE_PROJECT_ID:'other'},{...env,NEXT_PUBLIC_FIREBASE_PROJECT_ID:'other'},{...env,BIZDIVE_SOCIAL_FIREBASE_PROJECT_ID:'other'},
    {...env,BIZDIVE_SOCIAL_TARGET:'beta'},{...env,NEXT_PUBLIC_FIREBASE_PROJECT_ID:undefined,VITE_FIREBASE_PROJECT_ID:undefined}])
    assert.equal(targetModule.socialTarget(changed,'www.bizdive.kr'),null);
  assert.equal(targetModule.socialTarget(env,'bizdive.kr'),null);
  assert.equal(targetModule.socialTarget(env,'bizdive-closed-beta.vercel.app'),null);
});
test('native Google subject already held by an account cannot create a second UID',async()=>{
  for(const available of [async()=> 'existing-a',async()=>{throw Error('uncertain')}]){
    const f=fixture();f.dependencies.nativeGoogleOwner=available;
    const flow=flowModule.productionSocialFlow(f.dependencies,f.runtime);
    const attempt=await flow.start('google','signup',null,true);
    await assert.rejects(()=>flow.complete('google',attempt.state,attempt.binding,'synthetic-code',null));
    assert.equal(f.created.length,0);
  }
});
test('native Google ownership is enforced for direct and continuation links',async()=>{
  for(const intent of ['link','login']){
    const f=fixture();f.dependencies.nativeGoogleOwner=async()=> 'existing-a';
    const flow=flowModule.productionSocialFlow(f.dependencies,f.runtime);
    if(intent==='link'){
      await assert.rejects(complete(flow,'google','link',f.identity('existing-b'),true));
      assert.equal((await complete(flow,'google','link',f.identity('existing-a'),true)).kind,'linked');
    }else{
      const attempt=await flow.start('google','login',null,false);
      const pending=await flow.complete('google',attempt.state,attempt.binding,'synthetic-code',null);
      await assert.rejects(flow.linkContinuation(pending.continuation,attempt.binding,f.identity('existing-b'),true));
      assert.equal((await flow.linkContinuation(pending.continuation,attempt.binding,f.identity('existing-a'),true)).kind,'linked');
    }
  }
});
test('a previously linked social account can explicitly link another provider with the same UID',async()=>{
  for(const initial of ['kakao','naver']){
    const f=fixture(),created=await complete(f.flow,initial,'signup',null,true),owner=f.identity(created.uid);
    const next=initial==='kakao'?'naver':'kakao';
    assert.equal((await complete(f.flow,next,'link',owner,true)).kind,'linked');
    assert.equal((await complete(f.flow,next,'login')).uid,created.uid);
  }
});
test('mapping key marker must already exist and match; authentication adds one direct guard read',async()=>{
  const f=fixture(),name='bd_social_configuration',id='mapping-key-v1';
  f.db.seed(name,id,null);await assert.rejects(f.flow.start('google','login',null,false));
  assert.equal((await f.db.collection(name).doc(id).get()).exists,false);
  const oldProof=keyModule.socialMappingKeyProof('bizdive','X'.repeat(43));
  f.db.seed(name,id,{schema:'bd-social-mapping-key-v1',projectId:'bizdive',proof:oldProof});
  await assert.rejects(f.flow.start('google','login',null,false));
  assert.equal((await f.db.collection(name).doc(id).get()).data().proof,oldProof);
  f.db.seed(name,id,{schema:'bd-social-mapping-key-v1',projectId:'bizdive',proof:keyModule.socialMappingKeyProof('bizdive',f.runtime.mappingKey)});
  const before=f.db.readCount();await f.flow.start('google','login',null,false);assert.equal(f.db.readCount()-before,1);
});
test('three providers create distinct accounts and reopen the same UID',async()=>{
  const f=fixture();
  for(const p of ['google','kakao','naver']){
    const signup=await complete(f.flow,p,'signup',null,true);
    const login=await complete(f.flow,p,'login');
    assert.equal(login.uid,signup.uid);
  }
  assert.equal(new Set(f.created).size,3);
});
test('existing account requires fresh verified identity and cannot be linked to another UID',async()=>{
  const f=fixture(),a=f.identity('existing-a'),b=f.identity('existing-b');
  await assert.rejects(f.flow.start('google','link',a,false));
  await assert.rejects(f.flow.start('google','link',{...a,authTime:a.authTime-300001},true));
  await assert.rejects(f.flow.start('google','link',f.identity('missing'),true));
  assert.equal((await complete(f.flow,'google','link',a,true)).kind,'linked');
  assert.equal((await complete(f.flow,'google','login')).uid,'existing-a');
  await assert.rejects(complete(f.flow,'google','link',b,true));
});
test('one-time attempts reject wrong binding, provider, expiry, cancellation and concurrent completion',async()=>{
  const f=fixture();
  let s=await f.flow.start('google','signup',null,true);
  await assert.rejects(f.flow.complete('google',s.state,'x'.repeat(43),'code',null));
  await assert.rejects(f.flow.complete('kakao',s.state,s.binding,'code',null));
  const results=await Promise.allSettled([f.flow.complete('google',s.state,s.binding,'code',null),f.flow.complete('google',s.state,s.binding,'code',null)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(f.created.length,1);
  s=await f.flow.start('kakao','signup',null,true);await f.flow.cancel('kakao',s.state,s.binding,null);
  await assert.rejects(f.flow.complete('kakao',s.state,s.binding,'code',null));
  s=await f.flow.start('naver','signup',null,true);f.advance(300001);
  await assert.rejects(f.flow.complete('naver',s.state,s.binding,'code',null));
});
test('link completion rejects a changed session or expired reauthentication and changed provider settings',async()=>{
  const f=fixture(),a=f.identity('existing-a');
  let s=await f.flow.start('google','link',a,true);
  await assert.rejects(f.flow.complete('google',s.state,s.binding,'code',{...a,sessionBinding:'b'.repeat(64)}));
  s=await f.flow.start('kakao','link',a,true);f.advance(300001);
  await assert.rejects(f.flow.complete('kakao',s.state,s.binding,'code',a));
  const g=fixture();s=await g.flow.start('naver','signup',null,true);
  g.dependencies.config.naver.clientId='changed-client';
  await assert.rejects(g.flow.complete('naver',s.state,s.binding,'code',null));
  assert.equal(g.created.length,0);
});
test('concurrent attempts to bind one provider subject to different accounts allow only one owner',async()=>{
  const f=fixture(),a=f.identity('existing-a'),b=f.identity('existing-b');
  const first=await f.flow.start('naver','link',a,true),second=await f.flow.start('naver','link',b,true);
  const results=await Promise.allSettled([f.flow.complete('naver',first.state,first.binding,'code',a),f.flow.complete('naver',second.state,second.binding,'code',b)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const login=await complete(f.flow,'naver','login');
  assert.ok(['existing-a','existing-b'].includes(login.uid));
});
test('unlinked provider can continue only with the same browser and a recently authenticated consenting owner',async()=>{
  const f=fixture(),s=await f.flow.start('google','login',null,false);
  const result=await f.flow.complete('google',s.state,s.binding,'code',null);
  assert.equal(result.kind,'unlinked');assert.equal(f.created.length,0);
  const owner=f.identity('existing-a');
  await assert.rejects(f.flow.linkContinuation(result.continuation,s.binding,owner,false));
  await assert.rejects(f.flow.linkContinuation(result.continuation,'x'.repeat(43),owner,true));
  await assert.rejects(f.flow.linkContinuation(result.continuation,s.binding,{...owner,authTime:owner.authTime-300001},true));
  await assert.rejects(f.flow.linkContinuation(result.continuation,s.binding,f.identity('missing'),true));
  const linked=await f.flow.linkContinuation(result.continuation,s.binding,owner,true);
  assert.equal(linked.kind,'linked');
  await assert.rejects(f.flow.linkContinuation(result.continuation,s.binding,owner,true));
  assert.equal((await complete(f.flow,'google','login')).uid,'existing-a');
});
test('continuation cannot take a provider already connected to a different owner',async()=>{
  const f=fixture(),s=await f.flow.start('kakao','login',null,false);
  const result=await f.flow.complete('kakao',s.state,s.binding,'code',null);
  await complete(f.flow,'kakao','link',f.identity('existing-b'),true);
  await assert.rejects(f.flow.linkContinuation(result.continuation,s.binding,f.identity('existing-a'),true));
  assert.equal((await complete(f.flow,'kakao','login')).uid,'existing-b');
});
test('continuation expires and cannot be consumed twice concurrently',async()=>{
  const f=fixture(),s=await f.flow.start('naver','login',null,false);
  const result=await f.flow.complete('naver',s.state,s.binding,'code',null);
  const owner=f.identity('existing-a');
  const attempts=await Promise.allSettled([f.flow.linkContinuation(result.continuation,s.binding,owner,true),f.flow.linkContinuation(result.continuation,s.binding,owner,true)]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
  const g=fixture(),next=await g.flow.start('google','login',null,false);
  const pending=await g.flow.complete('google',next.state,next.binding,'code',null);
  g.advance(300001);
  await assert.rejects(g.flow.linkContinuation(pending.continuation,next.binding,g.identity('existing-a'),true));
  assert.equal((await complete(g.flow,'google','login')).kind,'unlinked');
});
test('session ticket is bound, one-use and fails closed if account or mint changes',async()=>{
  const db=memoryDb(),binding='b'.repeat(43);let eligible=true,now=2000000,mints=0,failMint=false;
  const tickets=ticketModule.socialSessionTicket({db,now:()=>now,eligible:async()=>eligible,mint:async uid=>{mints++;if(failMint)throw Error('MINT_FAILED');return `token-for-${uid}`}});
  let ticket=await tickets.issue('existing-a','google',binding,'login');
  await assert.rejects(tickets.consume(ticket,'x'.repeat(43)));
  const results=await Promise.allSettled([tickets.consume(ticket,binding),tickets.consume(ticket,binding)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(mints,1);
  ticket=await tickets.issue('existing-a','kakao',binding,'login');now+=60000;
  await assert.rejects(tickets.consume(ticket,binding));assert.equal(mints,1);
  ticket=await tickets.issue('existing-a','naver',binding,'login');eligible=false;
  await assert.rejects(tickets.consume(ticket,binding));eligible=true;
  await assert.rejects(tickets.consume(ticket,binding));assert.equal(mints,1);
  ticket=await tickets.issue('existing-a','google',binding,'login');failMint=true;
  await assert.rejects(tickets.consume(ticket,binding));failMint=false;
  await assert.rejects(tickets.consume(ticket,binding));assert.equal(mints,2);
});
test('new temporary records carry timestamp TTL fields and clear one-time values after use',async()=>{
  const f=fixture(),hash=value=>crypto.createHash('sha256').update(value).digest('hex');
  const attempt=await f.flow.start('google','login',null,false),attemptRef=f.db.collection('bd_social_attempts').doc(hash(attempt.state));
  let saved=(await attemptRef.get()).data();assert(saved.ttlAt instanceof Date);assert.equal(saved.ttlAt.getTime(),saved.expiresAt);assert.equal(typeof saved.verifier,'string');
  const pending=await f.flow.complete('google',attempt.state,attempt.binding,'code',null);saved=(await attemptRef.get()).data();
  assert.equal(saved.used,true);assert.equal(saved.verifier,null);assert.equal(saved.bindingHash,null);assert.equal(saved.uid,null);
  const continuationRef=f.db.collection('bd_social_continuations').doc(hash(pending.continuation));
  saved=(await continuationRef.get()).data();assert(saved.ttlAt instanceof Date);assert.equal(saved.ttlAt.getTime(),saved.expiresAt);
  await f.flow.linkContinuation(pending.continuation,attempt.binding,f.identity('existing-a'),true);saved=(await continuationRef.get()).data();
  assert.equal(saved.used,true);assert.equal(saved.mappingId,null);assert.equal(saved.bindingHash,null);
  const tickets=ticketModule.socialSessionTicket({db:f.db,now:()=>2000000,eligible:async()=>true,mint:async()=> 'synthetic'}),binding='b'.repeat(43);
  const ticket=await tickets.issue('existing-a','google',binding,'login'),ticketRef=f.db.collection('bd_social_session_tickets').doc(hash(ticket));
  saved=(await ticketRef.get()).data();assert(saved.ttlAt instanceof Date);assert.equal(saved.ttlAt.getTime(),saved.expiresAt);
  await tickets.consume(ticket,binding);saved=(await ticketRef.get()).data();assert.equal(saved.used,true);assert.equal(saved.uid,null);assert.equal(saved.bindingHash,null);
});
test('HTTP boundary connects an unlinked provider after explicit same-browser reauthentication',async()=>{
 for(const providerName of ['google','kakao','naver']){
  const f=fixture();
  const tickets=ticketModule.socialSessionTicket({db:f.db,eligible:async uid=>uid==='existing-a',mint:async uid=>`synthetic-token-for-${uid}`});
  const handlers=httpModule.socialProductionHttp({runtime:async(host,session)=>host==='www.bizdive.kr'?{flow:f.flow,tickets,identity:session?f.identity(session):null}:null});
  const host='www.bizdive.kr',origin='https://www.bizdive.kr';
  const post=(path,body,cookie='',from=origin)=>new Request(origin+path,{method:'POST',headers:{host,origin:from,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const cookieValue=(response,name)=>{const match=(response.headers.get('set-cookie')??'').match(new RegExp(name+'=([^;]+)'));assert.ok(match);return match[1]};
  const startBody={provider:providerName,intent:'login',termsAccepted:false,privacyAccepted:false,linkAccepted:false};
  assert.equal((await handlers.start(post('/start',startBody,'','https://other.example'))).status,403);
  let response=await handlers.start(post('/start',startBody));assert.equal(response.status,200);
  assert.match(response.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
  const binding=cookieValue(response,'__Host-bd-social-binding');
  const state=new URL((await response.json()).authorization).searchParams.get('state');
  response=await handlers.callback(new Request(origin+'/callback?state='+state+'&code=synthetic-code',{headers:{host,cookie:`__Host-bd-social-binding=${binding}`}}),providerName);
  assert.equal(response.status,303);assert.equal(response.headers.get('location'),origin+'/login?social=connect-needed');
  const continuation=cookieValue(response,'__Host-bd-social-continuation');
  const cookies=`__Host-bd-social-binding=${binding}; __Host-bd-social-continuation=${continuation}`;
  assert.equal((await handlers.link(post('/link',{agreed:true},cookies))).status,400);
  assert.equal((await handlers.link(post('/link',{agreed:true},cookies+'; bizdive-session=existing-a'))).status,200);
  assert.equal((await handlers.link(post('/link',{agreed:true},cookies+'; bizdive-session=existing-a'))).status,400);
  response=await handlers.start(post('/start',startBody));const binding2=cookieValue(response,'__Host-bd-social-binding');
  const state2=new URL((await response.json()).authorization).searchParams.get('state');
  response=await handlers.callback(new Request(origin+'/callback?state='+state2+'&code=synthetic-code',{headers:{host,cookie:`__Host-bd-social-binding=${binding2}`}}),providerName);
  assert.equal(response.headers.get('location'),origin+'/login?social=finish');
  const ticket=cookieValue(response,'__Host-bd-social-ticket');
  const finishCookies=`__Host-bd-social-binding=${binding2}; __Host-bd-social-ticket=${ticket}`;
  response=await handlers.finish(post('/finish',{},finishCookies));assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal((await response.json()).token,'synthetic-token-for-existing-a');
  assert.equal((await handlers.finish(post('/finish',{},finishCookies))).status,400);
 }
});
test('Google reauthentication without a client session restores only an existing Firebase UID before linking',async()=>{
  const f=fixture(),tickets=ticketModule.socialSessionTicket({db:f.db,eligible:async uid=>['existing-a','existing-b'].includes(uid),mint:async uid=>`synthetic-token-for-${uid}`});
  const handlers=httpModule.socialProductionHttp({runtime:async(host,session)=>host==='www.bizdive.kr'?{flow:f.flow,tickets,identity:session?f.identity(session):null}:null});
  const host='www.bizdive.kr',origin='https://www.bizdive.kr';
  const post=(path,body,cookie='')=>new Request(origin+path,{method:'POST',headers:{host,origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const value=(response,name)=>{const match=(response.headers.get('set-cookie')??'').match(new RegExp(name+'=([^;]+)'));assert.ok(match);return match[1]};
  let response=await handlers.start(post('/start',{provider:'kakao',intent:'login',termsAccepted:false,privacyAccepted:false,linkAccepted:false}));
  const binding=value(response,'__Host-bd-social-binding'),state=new URL((await response.json()).authorization).searchParams.get('state');
  response=await handlers.callback(new Request(origin+'/callback?state='+state+'&code=synthetic-code',{headers:{host,cookie:`__Host-bd-social-binding=${binding}`}}),'kakao');
  const continuation=value(response,'__Host-bd-social-continuation'),original=`__Host-bd-social-binding=${binding}; __Host-bd-social-continuation=${continuation}`;
  assert.equal((await handlers.googleReauth(post('/google-reauth',{},''))).status,400);
  response=await handlers.googleReauth(post('/google-reauth',{},original));assert.equal(response.status,200);
  const googleBinding=value(response,'__Host-bd-social-google-binding'),googleState=new URL((await response.json()).authorization).searchParams.get('state');
  response=await handlers.callback(new Request(origin+'/callback?state='+googleState+'&code=synthetic-code',{headers:{host,cookie:`${original}; __Host-bd-social-google-binding=${googleBinding}`}}),'google');
  assert.equal(response.headers.get('location'),origin+'/login?social=finish');
  const ticket=value(response,'__Host-bd-social-google-ticket');
  response=await handlers.finish(post('/finish',{},`${original}; __Host-bd-social-google-binding=${googleBinding}; __Host-bd-social-google-ticket=${ticket}`));
  const data=await response.json();assert.equal(data.intent,'reauth-google');assert.equal(data.token,'synthetic-token-for-existing-a');
  assert.equal(f.created.length,0);
  response=await handlers.link(post('/link',{agreed:true},`${original}; bizdive-session=existing-a`));assert.equal(response.status,200);
  assert.equal((await complete(f.flow,'kakao','login')).uid,'existing-a');
});
test('stale and missing sessions require reauthentication before linking, fresh links go to MY BizDive',async()=>{
  const host='www.bizdive.kr',origin='https://'+host;
  for(const provider of ['kakao','naver','google']){
    const f=fixture();
    let identity=null;
    const handlers=httpModule.socialProductionHttp({runtime:async()=>({flow:f.flow,identity})});
    const start=(intent='link')=>handlers.start(new Request(origin+'/api/auth/social/start',{method:'POST',
      headers:{host,origin,'content-type':'application/json'},
      body:JSON.stringify({provider,intent,termsAccepted:false,privacyAccepted:false,linkAccepted:intent==='link'})}));
    for(const account of [null,f.identity('existing-a')]){
      identity=account;f.advance(300001);
      const blocked=await start();
      assert.equal(blocked.status,401);
      assert.deepEqual(await blocked.json(),{error:'reauth_required'});
      assert.equal(blocked.headers.get('set-cookie'),null);
    }
    assert.deepEqual(await (await start('login')).json(),{error:'already_signed_in',reauthRequired:true});
    identity=f.identity('existing-a');
    const ok=await start();assert.equal(ok.status,200);
    const binding=ok.headers.get('set-cookie').match(/__Host-bd-social-binding=([^;]+)/)[1];
    const state=new URL((await ok.json()).authorization).searchParams.get('state');
    const callback=()=>handlers.callback(new Request(origin+'/callback?state='+state+'&code=synthetic-code',
      {headers:{host,cookie:'__Host-bd-social-binding='+binding}}),provider);
    const result=await callback();
    assert.equal(result.status,303);
    assert.equal(result.headers.get('location'),origin+'/dashboard');
    assert.ok(result.headers.get('set-cookie').includes('__Host-bd-social-binding=; Path=/; Max-Age=0'));
    assert.equal((await callback()).headers.get('location'),origin+'/login?social=failed');
    assert.equal((await complete(f.flow,provider,'login')).uid,'existing-a');
    assert.deepEqual(f.created,[]);
  }
});
test('a signed-in browser must choose link or logout before a new signup or login',async()=>{
  const f=fixture();
  const handlers=httpModule.socialProductionHttp({runtime:async(_host,session)=>({
    flow:f.flow,identity:session?f.identity('existing-a'):null
  })});
  const host='www.bizdive.kr',origin='https://www.bizdive.kr';
  function post(provider,intent,signedIn=true){
    return handlers.start(new Request(origin+'/api/auth/social/start',{method:'POST',
      headers:{host,origin,'content-type':'application/json',cookie:signedIn?'bizdive-session=synthetic':''},
      body:JSON.stringify({provider,intent,termsAccepted:intent==='signup',privacyAccepted:intent==='signup',linkAccepted:intent==='link'})}));
  }
  for(const provider of ['google','kakao','naver']){
    for(const intent of ['signup','login']){
      const blocked=await post(provider,intent);
      assert.equal(blocked.status,409);
      assert.deepEqual(await blocked.json(),{error:'already_signed_in'});
      assert.equal(blocked.headers.get('set-cookie'),null);
      assert.equal(blocked.headers.get('cache-control'),'no-store');
    }
    assert.equal((await post(provider,'link')).status,200);
    assert.equal((await post(provider,'signup',false)).status,200);
  }
  assert.deepEqual(f.created,[]);
});

test('HTTP signup requires consent and creates a one-time session ticket for each provider',async()=>{
 for(const providerName of ['google','kakao','naver']){
  const f=fixture(),tickets=ticketModule.socialSessionTicket({db:f.db,eligible:async uid=>f.created.includes(uid),mint:async uid=>`synthetic-token-for-${uid}`});
  const handlers=httpModule.socialProductionHttp({runtime:async(host,session)=>host==='www.bizdive.kr'?{flow:f.flow,tickets,identity:session?f.identity(session):null}:null});
  const host='www.bizdive.kr',origin='https://www.bizdive.kr';
  const post=(body,cookie='')=>new Request(origin+'/start',{method:'POST',headers:{host,origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const signup={provider:providerName,intent:'signup',termsAccepted:true,privacyAccepted:true,linkAccepted:false};
  assert.equal((await handlers.start(post({...signup,privacyAccepted:false}))).status,400);
  let response=await handlers.start(post(signup));const match=(response.headers.get('set-cookie')??'').match(/__Host-bd-social-binding=([^;]+)/);assert.ok(match);
  const binding=match[1],state=new URL((await response.json()).authorization).searchParams.get('state');
  response=await handlers.callback(new Request(origin+'/callback?state='+state+'&code=synthetic-code',{headers:{host,cookie:`__Host-bd-social-binding=${binding}`}}),providerName);
  assert.equal(response.headers.get('location'),origin+'/login?social=finish');
  const found=(response.headers.get('set-cookie')??'').match(/__Host-bd-social-ticket=([^;]+)/);assert.ok(found);
  const request=new Request(origin+'/finish',{method:'POST',headers:{host,origin,cookie:`__Host-bd-social-binding=${binding}; __Host-bd-social-ticket=${found[1]}`}});
  const data=await (await handlers.finish(request)).json();assert.equal(data.intent,'signup');assert.equal(data.token,'synthetic-token-for-new-1');
  assert.equal(f.created.length,1);
 }
});
test('Google reauthentication without an existing verified account does not create or link one',async()=>{
  const f=fixture();f.dependencies.findGoogleUid=async()=>{throw Error('not-found')};
  const original=await f.flow.start('naver','login',null,false),pending=await f.flow.complete('naver',original.state,original.binding,'code',null);
  const google=await f.flow.startGoogleReauth(pending.continuation,original.binding);
  await assert.rejects(f.flow.completeGoogleReauth(google.state,google.binding,pending.continuation,original.binding,'code'));
  assert.equal(f.created.length,0);
  await assert.rejects(f.flow.completeGoogleReauth(google.state,google.binding,pending.continuation,original.binding,'code'));
  assert.equal((await complete(f.flow,'naver','login')).kind,'unlinked');
});
test('Google reauthentication never substitutes a different existing UID',async()=>{
  const f=fixture();f.dependencies.findGoogleUid=async()=> 'existing-b';
  const original=await f.flow.start('kakao','login',null,false),pending=await f.flow.complete('kakao',original.state,original.binding,'code',null);
  const google=await f.flow.startGoogleReauth(pending.continuation,original.binding);
  const reauthenticated=await f.flow.completeGoogleReauth(google.state,google.binding,pending.continuation,original.binding,'code');
  assert.equal(reauthenticated.uid,'existing-b');assert.equal(f.created.length,0);
  await f.flow.linkContinuation(pending.continuation,original.binding,f.identity(reauthenticated.uid),true);
  assert.equal((await complete(f.flow,'kakao','login')).uid,'existing-b');
});
test('uncertain user creation stays pending, while successful creation reuses active UID',async()=>{
  const f=fixture();f.failCreate();
  await assert.rejects(complete(f.flow,'google','signup',null,true));
  await assert.rejects(complete(f.flow,'google','signup',null,true));
  await assert.rejects(complete(f.flow,'google','login'));
  const g=fixture();
  assert.equal((await complete(g.flow,'kakao','signup',null,true)).uid,'new-1');
  assert.equal(g.created.length,1);
  assert.equal((await complete(g.flow,'kakao','login')).uid,'new-1');
  assert.equal(g.created.length,1);
});
