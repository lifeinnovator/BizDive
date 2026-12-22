import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const root=fileURLToPath(new URL('../',import.meta.url));
function load(file,imports={}){const exports={};const {outputText}=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});new Function('exports','require',outputText)(exports,key=>{assert.ok(Object.hasOwn(imports,key),`Unexpected import ${key}`);return imports[key]});return exports;}
const draft=load('src/lib/ai-mentor/draft.ts');
const core=load('src/lib/ai-mentor/server-input.ts',{'node:crypto':crypto,'./draft':draft});
const format=load('src/lib/ai-mentor/review-format.ts');
const check=load('src/lib/ai-mentor/source-check.ts',{'./review-format':format,'./server-input':core});
const knowledge=load('src/lib/ai-mentor/knowledge.ts',{'./server-input':core});
const examples=load('src/lib/ai-mentor/ir-examples.ts');
const trial=load('src/lib/ai-mentor/server-ir-trial.ts',{'./ir-examples':examples,'./server-input':core});
const loadWorkflow=(serverInput=core)=>load('src/lib/ai-mentor/server-workflow.ts',{'./server-ir-trial':trial,'node:crypto':crypto,'./server-input':serverInput,'./source-check':check,'./knowledge':knowledge});
const flow=loadWorkflow();
const copy=value=>structuredClone(value);
class MemoryFirestore {
 constructor(){this.data=new Map();this.commits=[];this.tail=Promise.resolve();this.retry=null;}
 collection(name){
  const path=name+'/',conditions=[],order=[];
  return {
   doc:id=>({path:path+id,id,get:async()=>({exists:this.data.has(path+id),data:()=>copy(this.data.get(path+id))})}),
   where(field,op,value){conditions.push([field,op,value]);return this},
   orderBy(field,direction){order.push([field,direction]);return this},
   startAfter(time,id){this.after=[time,id];return this},
   limit(size){this.size=size;return this},
   query:data=>{
    assert.equal(name,'ai_consultations');assert.deepEqual(order,[['lastOwnerActionAt','desc'],['__name__','desc']]);
    assert.equal(conditions[0][0],'ownerUid');assert.equal(conditions[1][0],'lifecycle');
    return [...data].filter(([key])=>key.startsWith(path)).map(([key,row])=>({id:key.slice(path.length),data:()=>copy(row)}))
     .filter(doc=>conditions.every(([field,op,value])=>op==='=='?doc.data()[field]===value:op==='>'?doc.data()[field]>value:doc.data()[field]<=value))
     .sort((a,b)=>b.data().lastOwnerActionAt-a.data().lastOwnerActionAt||(a.id<b.id?1:-1));
   },
  };
 }
 runTransaction(callback){
  const run=this.tail.then(async()=>{for(;;){const writes=[];const tx={
   get:async ref=>{
    assert.equal(writes.length,0,'Reads before writes');
    if(ref.query){
     if(this.failedRead==='query')throw Error('synthetic query failure');
     assert.ok(ref.size<=65);
     const docs=ref.query(this.data).filter(doc=>!ref.after||doc.data().lastOwnerActionAt<ref.after[0]||
       (doc.data().lastOwnerActionAt===ref.after[0]&&doc.id<ref.after[1])).slice(0,ref.size);
     return {docs,empty:!docs.length};
    }
    if(ref.path===this.failedRead)throw Error('synthetic read failure');
    return {exists:this.data.has(ref.path),data:()=>copy(this.data.get(ref.path))};
   },
   create:(ref,value)=>{assert.ok(!this.data.has(ref.path),'Immutable create');writes.push(['create',ref,copy(value)])},
   update:(ref,value)=>{assert.ok(this.data.has(ref.path));writes.push(['update',ref,copy(value)])},
   set:(ref,value)=>writes.push(['set',ref,copy(value)]),
  };const result=await callback(tx);if(this.retry){const change=this.retry;this.retry=null;change(this.data);continue;}
   for(const [kind,ref,value]of writes)this.data.set(ref.path,kind==='update'?{...this.data.get(ref.path),...value}:value);
   this.commits.push(writes);return result;}});
  this.tail=run.catch(()=>{});return run;
 }
}
const context={field:'mentoring',serviceId:'plan',purpose:'plan'};
const input=revision=>({expectedRevision:revision,discoveryContext:context,request:'합성 계획서 검토 요청',documents:[{title:'합성 계획서',text:'\u1100\u1161\r\n고객 주장 😀'}],criteria:[{title:'합성 기준',source:'직접 작성 테스트 기준',text:'주장과 근거 구분'}]});
const rejects=(fn,code)=>assert.rejects(fn,error=>error instanceof core.MentorError&&error.code===code);
function fixture(options={}){
 const db=new MemoryFirestore();let stamp=Date.parse('2026-12-10T00:00:00Z');const secret='synthetic-only-key-not-a-production-secret';
 const signer=core.operationKeys(secret),settings={persistenceAuthorized:true,mockReservationAuthorized:true,signingSecret:secret,consentNotice:{version:'synthetic-unit-notice-v1',hash:core.digest('synthetic unit notice')},now:()=>stamp,periods:now=>({day:new Date(now).toISOString().slice(0,10),month:new Date(now).toISOString().slice(0,7)}),...options};
 const service=flow.mentorWorkflow(db,settings);
 function consent(uid='owner'){db.data.set(`ai_consents/${core.digest(['owner',uid])}`,{schemaVersion:'bd-ai-record-v1',ownerUid:uid,revision:1,policyHash:core.AI_POLICY.hash,noticeVersion:settings.consentNotice?.version,noticeHash:settings.consentNotice?.hash,history:true,processing:true,ownOrPermissionedInputs:true,revoked:false})}
 consent();return {db,service,settings,consent,key:(action,parent='',uid='owner')=>signer.issue(uid,action,parent,stamp),advance:ms=>{stamp+=ms}};
}
async function ready(f=fixture()){
 const created=await f.service.create('owner',f.key('create'),{discoveryContext:context});const cid=created.consultationId;
 const saved=await f.service.saveInput('owner',cid,f.key('input',cid),input(0));
 const confirmed=await f.service.confirm('owner',cid,f.key('receipt',cid),{expectedRevision:1,manifestId:saved.manifestId,manifestDigest:saved.manifestDigest,requestedScope:'document_review',acknowledgedMissingEvidence:false});
 return {...f,cid,saved,confirmed,run:{expectedRevision:2,receiptId:confirmed.receiptId,manifestDigest:saved.manifestDigest}};
}

test('unselected service and profile: receipt, explicit consent, idempotency, ownership and two-run budget',async()=>{
 const profile=load('src/lib/ai-mentor/consultation-profile.ts');
 const advice=load('src/lib/ai-mentor/consultation-advice.ts',{'./consultation-profile':profile});
 const account=load('src/lib/ai-mentor/server-account-consultation.ts',{'server-only':{},'./consultation-advice':advice,'./server-input':core});
 let calls=0;
 const experiment={approvedInputs:[],generalInput:true,mode:'provider',bind:(current,selected,_allowed,choice)=>account.productionConsultationBinding(current,selected,choice),prepare:advice.prepareConsultation,
  execute:async()=>{calls++;return {raw:'합성 응답',proposal:{action:'연락 기준을 정해 주세요.',reason:'다음 행동을 고르기 위해서입니다.',question:'',questionReason:''},
   usage:account.productionUsageEstimate({input_tokens:10,output_tokens:1,total_tokens:11,input_tokens_details:{cached_tokens:0}})}}};
 const f=fixture({retentionDays:null,mockReservationAuthorized:false,accountAuthorized:true,accountExperiment:experiment,preserveResultsAfterReconsent:true,accountBudgetMicros:710000,accountAttemptLimit:{name:'bd-mentor-beta-two-v1',max:2}});
 const discoveryContext={field:null,serviceId:null,purpose:'consult'};
 const choice={storageAccepted:true,includedSequence:null,transferAccepted:true,recipient:'OpenAI',purpose:'consultation',notice:'bd-account-consultation-transfer-v1'};
 async function setup(request){
  const created=await f.service.create('owner',f.key('create'),{discoveryContext}),cid=created.consultationId;
  const saved=await f.service.saveInput('owner',cid,f.key('input',cid),{expectedRevision:0,discoveryContext,request,documents:[],criteria:[]});
  const receipt=await f.service.confirm('owner',cid,f.key('receipt',cid),{expectedRevision:1,manifestId:saved.manifestId,manifestDigest:saved.manifestDigest,requestedScope:'business_context',acknowledgedMissingEvidence:false});
  const body={expectedRevision:2,receiptId:receipt.receiptId,snapshot:null,choice};
  await rejects(()=>f.service.prepareAccountSelection('owner',cid,f.key('run',cid),{...body,receiptId:crypto.randomUUID()}),'RESOURCE_UNAVAILABLE');
  await rejects(()=>f.service.prepareAccountSelection('other',cid,f.key('run',cid,'other'),body),'RESOURCE_UNAVAILABLE');
  await rejects(()=>f.service.prepareAccountSelection('owner',cid,f.key('run',cid),{...body,choice:{...choice,transferAccepted:false}}),'POLICY_REQUIRED');
  const selection=await f.service.prepareAccountSelection('owner',cid,f.key('run',cid),body);
  return {cid,selection};
 }
 for(const request of ['이번 영업에서 어떤 고객에게 먼저 연락할까요?','첫 고객은 이번 주에 어떻게 확보할까요?']){
  const {cid,selection}=await setup(request), key=f.key('run',cid),body={expectedRevision:2,selectionId:selection.selectionId};
  const results=await Promise.all(Array.from({length:4},()=>f.service.reserveAccountRun('owner',cid,key,body)));
  assert.equal(new Set(results.map(value=>value.runId)).size,1);
  const run=results[0]; await f.service.executeAccountRun('owner',run.runId,{expectedRevision:0},cid);
  assert.equal((await f.service.readAccountResult('owner',cid)).proposal.action,'연락 기준을 정해 주세요.');
  await rejects(()=>f.service.readAccountResult('other',cid),'RESOURCE_UNAVAILABLE');
 }
 assert.equal(calls,2);
 const third=await setup('영업 미팅에서 어떤 조건을 확인할까요?');
 await rejects(()=>f.service.reserveAccountRun('owner',third.cid,f.key('run',third.cid),{expectedRevision:2,selectionId:third.selection.selectionId}),'LIMIT_REACHED');
 assert.equal(calls,2);
});

test('unselected service still rejects unrelated topics and rewritten mixed-business requests',()=>{
 const profile=load('src/lib/ai-mentor/consultation-profile.ts');
 const advice=load('src/lib/ai-mentor/consultation-advice.ts',{'./consultation-profile':profile});
 const account=load('src/lib/ai-mentor/server-account-consultation.ts',{'server-only':{},'./consultation-advice':advice,'./server-input':core});
 assert.equal(advice.prepareConsultation('세금 신고는 어떻게 해야 하나요?',undefined,null,'consult'),null);
 const request='기존 사업은 장비를 판매했지만 새로운 서비스의 첫 고객을 어떻게 확보할까요?';
 const prepared=advice.prepareConsultation(request,undefined,null,'consult');
 assert.ok(prepared);assert.notEqual(prepared.request,request);
 const current={ownerUid:'owner',consultationId:crypto.randomUUID(),manifestId:crypto.randomUUID(),manifestDigest:'a'.repeat(64),receiptId:crypto.randomUUID(),consentRevision:1,policyHash:core.AI_POLICY.hash,request,serviceId:null,purpose:'consult'};
 const choice={storageAccepted:true,includedSequence:null,transferAccepted:true,recipient:'OpenAI',purpose:'consultation',notice:'bd-account-consultation-transfer-v1'};
 assert.throws(()=>account.productionConsultationBinding(current,undefined,choice),error=>error.code==='INPUT_NOT_READY');
});

test('interview sample is allowed only as an explicit outreach proposal, not a reported fact',async()=>{
 const profile=load('src/lib/ai-mentor/consultation-profile.ts');
 const advice=load('src/lib/ai-mentor/consultation-advice.ts',{'./consultation-profile':profile});
 const {reviewProposal}=load('src/lib/ai-mentor/server-consultation-advice.ts',{'server-only':{},'zod':await import('zod'),'./consultation-advice':advice});
 const request='첫 고객을 찾고 있습니다.';
 const check=(action,reason='수요는 아직 검증되지 않았습니다.')=>reviewProposal(request,undefined,null,'consult',async()=>{
  const text=JSON.stringify({findings:[{field:'topic',value:'첫 고객',evidence:request}],ask:'none',action,reason,question:'',questionReason:''});
  return Response.json({status:'completed',error:null,incomplete_details:null,output:[{type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text}]}]});
 });
 const example='이번 주에 카페 운영자 5명과 15분씩 이야기해 보세요.';
 assert.equal((await check(example))?.proposal.action,example);
 for(const invalid of ['카페 운영자 5명이 구매했습니다.','이미 확보한 카페 운영자 5명과 15분씩 이야기해 보세요.',example+' 유료 고객이 5명입니다.',example.replace('5명','25명'),example.replace('5명','5곳')]){
  assert.equal(await check(invalid),null);
 }
 assert.equal(await check('먼저 운영자를 만나세요.',example),null);
 assert.equal(await check(example,example),null);
});
