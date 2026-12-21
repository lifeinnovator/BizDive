import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url),next=require('next/server');
const code=ts.transpileModule(fs.readFileSync('src/app/api/auth/login/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function route(adminAuth){const out={};new Function('exports','require',code)(out,name=>name==='next/server'?next:name==='@/lib/firebase-server'?{adminAuth}:(()=>{throw Error('unexpected')})());return out.POST}
const request=body=>new Request('https://synthetic.invalid/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
test('session creation failures return a generic message and never log or return SDK details',async()=>{
 const logs=[],original=console.error;console.error=(...args)=>logs.push(args.join(' '));
 try{
  const post=route({createSessionCookie:async()=>{throw Error('SYNTHETIC_TOKEN_OR_EMAIL')}});
  const response=await post(request({idToken:'synthetic'}));const body=await response.json();
  assert.equal(response.status,500);assert.equal(body.error,'로그인 세션을 확인하지 못했습니다.');
  assert.doesNotMatch(JSON.stringify({body,logs}),/SYNTHETIC_TOKEN_OR_EMAIL/);
  assert.equal((await post(request({}))).status,400);
 }finally{console.error=original}
});
test('successful session still emits the existing secure cookie and response',async()=>{
 const post=route({createSessionCookie:async()=> 'synthetic-session'}),response=await post(request({idToken:'synthetic'}));
 assert.equal(response.status,200);assert.equal((await response.json()).success,true);
 const cookie=response.headers.get('set-cookie');assert.match(cookie,/HttpOnly/i);assert.match(cookie,/Secure/i);assert.match(cookie,/SameSite=lax/i);
});
