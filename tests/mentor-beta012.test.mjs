import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as crypto from 'node:crypto'
import ts from 'typescript'

function load(file, imports={}) {
  const exports={}
  const js=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  new Function('exports','require',js)(exports, key=>{if (!(key in imports)) throw Error(`unexpected import ${key}`);return imports[key]})
  return exports
}
const target=load('src/lib/ai-mentor/storage-target.ts')
const env={NODE_ENV:'production',BIZDIVE_MENTOR_STORAGE_ENABLED:'1',BIZDIVE_MENTOR_STORAGE_TARGET:'beta',BIZDIVE_MENTOR_FIREBASE_PROJECT_ID:'bizdive-closed-beta',NEXT_PUBLIC_FIREBASE_PROJECT_ID:'bizdive-closed-beta'}
const host='bizdive-closed-beta.vercel.app'
const approved=JSON.stringify(['a'.repeat(64),'b'.repeat(64)])

test('only the fixed beta host and project are accepted',()=>{
  assert.equal(target.storageTarget(env,host).mode,'beta')
  for(const [e,h] of [[env,'www.bizdive.kr'],[{...env,BIZDIVE_MENTOR_STORAGE_TARGET:'production'},host],[{...env,BIZDIVE_MENTOR_FIREBASE_PROJECT_ID:'other'},host],[{...env,FIRESTORE_EMULATOR_HOST:'localhost:1'},host],[{...env,NODE_ENV:'development'},host]]) assert.equal(target.storageTarget(e,h),null)
})
test('only an explicit, well formed invite list admits its verified UID',()=>{
  assert.equal(target.invitedBetaUid('owner-a, owner-b','owner-b'),true)
  for(const raw of [undefined,'','*','owner-a,','owner-a,owner-a','owner-a,invalid value']) assert.equal(target.invitedBetaUid(raw,'owner-a'),false)
  assert.equal(target.invitedBetaUid('owner-a','owner-b'),false)
})
test('approved and interactive modes are distinct and never mixed',()=>{
  assert.equal(target.betaExecutionMode({}),'off')
  assert.equal(target.betaExecutionMode({BIZDIVE_MENTOR_BETA_APPROVED_INPUTS:approved}),'approved')
  assert.equal(target.betaExecutionMode({BIZDIVE_MENTOR_BETA_INTERACTIVE:'1'}),'interactive')
  for(const config of [{BIZDIVE_MENTOR_BETA_INTERACTIVE:'1',BIZDIVE_MENTOR_BETA_APPROVED_INPUTS:approved},{BIZDIVE_MENTOR_BETA_INTERACTIVE:'yes'},{BIZDIVE_MENTOR_BETA_APPROVED_INPUTS:'[]'}]) assert.equal(target.betaExecutionMode(config),'invalid')
})
test('runtime keeps two-attempt budget and validates base project before accessing storage',async()=>{
  let baseProject='bizdive-closed-beta',credentialProject='bizdive-closed-beta',reads=0,workflowOptions,providerArgs
  const secret='s'.repeat(40),proof=crypto.createHmac('sha256',secret).update(JSON.stringify(['bd-mentor-storage-key-v1','bizdive-closed-beta'])).digest('hex')
  const marker={schema:'bd-mentor-storage-key-v1',projectId:'bizdive-closed-beta',proof}
  const db={collection:()=>({doc:()=>({get:async()=>{reads++;return {data:()=>marker}}})})}
  const base=()=>({options:{projectId:baseProject,credential:{projectId:credentialProject}}})
  const runtime=load('src/lib/ai-mentor/storage-runtime.ts',{'server-only':{},'node:crypto':crypto,
    'firebase-admin/app':{getApp:base,getApps:()=>[],initializeApp:options=>({options})},'firebase-admin/firestore':{getFirestore:()=>db},
    './server-input':{digest:()=> 'digest'},'./server-workflow':{mentorWorkflow:(_db,options)=>{workflowOptions=options;return {}}},
    './storage-target':target,'./server-production-account':{productionAccountReader:()=>({reader:true}),productionAccountExperiment:(...args)=>{providerArgs=args;return {provider:true}}},
    './server-account-deletion':{accountDeletionWorker:()=>({})},'@/lib/firebase-server':{adminAuth:{}}})
  const common={...env,BIZDIVE_MENTOR_STORAGE_SECRET:secret,BIZDIVE_MENTOR_AI_ENABLED:'1',OPENAI_API_KEY:'synthetic-only'}
  let result=await runtime.verifiedStorageRuntime(host,{...common,BIZDIVE_MENTOR_BETA_INTERACTIVE:'1'})
  assert.equal(result.interactive,true); assert.equal(result.aiAvailable,true); assert.equal(providerArgs[2],undefined)
  assert.equal(workflowOptions.accountBudgetMicros,710000); assert.deepEqual(workflowOptions.accountAttemptLimit,{name:'bd-mentor-beta-two-v1',max:2})
  result=await runtime.verifiedStorageRuntime(host,{...common,BIZDIVE_MENTOR_BETA_APPROVED_INPUTS:approved})
  assert.equal(result.interactive,false); assert.deepEqual(providerArgs[2],JSON.parse(approved))
  result=await runtime.verifiedStorageRuntime(host,{...common,BIZDIVE_MENTOR_AI_ENABLED:'0'})
  assert.equal(result.aiAvailable,false); assert.equal(result.service instanceof Object,true)
  assert.equal(await runtime.verifiedStorageRuntime(host,{...common,BIZDIVE_MENTOR_BETA_INTERACTIVE:'1',BIZDIVE_MENTOR_BETA_APPROVED_INPUTS:approved}),null)
  const before=reads;baseProject='wrong';assert.equal(await runtime.verifiedStorageRuntime(host,common),null);assert.equal(reads,before)
  baseProject='bizdive-closed-beta';credentialProject='wrong';assert.equal(await runtime.verifiedStorageRuntime(host,common),null);assert.equal(reads,before)
  credentialProject=undefined;assert.equal(await runtime.verifiedStorageRuntime(host,common),null);assert.equal(reads,before)
})

test('request resolver rejects non-invited or wrong-host users before runtime access',async()=>{
  let uid='not-invited', currentHost=host, calls=0, enabled=false
  const exports={}
  const js=ts.transpileModule(readFileSync('src/lib/ai-mentor/server-auth.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const imports={'server-only':{},'node:crypto':crypto,'next/headers':{cookies:async()=>({get:()=>({value:'synthetic-session'})}),headers:async()=>({get:()=>currentHost})},
    './development-runtime':{developmentRuntime:()=>null},'./storage-target':target,
    '@/lib/supabase-server':{createClient:async()=>({auth:{getUser:async()=>({data:{user:{id:uid}},error:null})}})},
    './storage-runtime':{verifiedStorageRuntime:async()=>{calls++;return {mode:'beta',service:{},notice:{version:'v',text:'notice'},aiAvailable:enabled,interactive:enabled}}}}
  new Function('exports','require','process',js)(exports,key=>{if(!(key in imports))throw Error(key);return imports[key]},{env:{...env,BIZDIVE_MENTOR_BETA_UIDS:'invited'}})
  let deps=exports.mentorDependencies();assert.equal(await deps.identity(),null);assert.equal(calls,0)
  uid='invited';currentHost='www.bizdive.kr';deps=exports.mentorDependencies();assert.equal(await deps.identity(),null);assert.equal(calls,0)
  currentHost=host;deps=exports.mentorDependencies();assert.equal((await deps.identity()).uid,'invited');assert.equal(deps.storageContext.aiAvailable,false)
  enabled=true;deps=exports.mentorDependencies();assert.equal((await deps.identity()).uid,'invited');assert.equal(deps.storageContext.interactive,true)
})
