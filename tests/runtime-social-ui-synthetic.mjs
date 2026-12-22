import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import {spawn} from 'node:child_process';

const modules=path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const {chromium}=createRequire(path.join(modules,'package.json'))('playwright');
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const env={};for(const name of ['SystemRoot','WINDIR','TEMP','TMP','COMSPEC','PATHEXT'])if(process.env[name])env[name]=process.env[name];
Object.assign(env,{PATH:path.dirname(process.execPath),NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'});
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','pipe','pipe']});
let ready=false,log='';for(const stream of [child.stdout,child.stderr])stream.on('data',data=>{log=(log+data).slice(-2000);if(log.includes('Ready in'))ready=true});
let browser;
try{
 for(let i=0;i<120&&!ready;i++){assert.equal(child.exitCode,null);await new Promise(resolve=>setTimeout(resolve,250))}assert(ready);
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 let outside=0,starts=0;const checks=[],outsideHosts=new Set();
 const base=path.join(process.env.LOCALAPPDATA,'BizDive','BD05-009-DV');fs.mkdirSync(base,{recursive:true});const evidence=fs.mkdtempSync(path.join(base,'capture-'));
 {
  const context=await browser.newContext({serviceWorkers:'block'});let unsafeRequests=0;
  await context.route('**/*',async route=>{const url=new URL(route.request().url());
   if(url.hostname!=='127.0.0.1'){outside++;outsideHosts.add(url.hostname);return route.abort()}
   if(url.pathname==='/api/auth/social/providers')return route.fulfill({status:404,body:''});
   if(url.pathname==='/api/auth/social/finish'||url.pathname==='/api/auth/logout'){unsafeRequests++;return route.abort()}
   return route.continue();});
  const page=await context.newPage();await page.goto(`http://127.0.0.1:${port}/login?social=finish`,{waitUntil:'networkidle'});
  assert.equal(unsafeRequests,0);assert.equal(await page.getByRole('region',{name:'간편 로그인'}).count(),0);await context.close();
 }
 for(const width of [1440,320]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let sent,logouts=0;
  await context.addInitScript(method=>localStorage.setItem('bizdive_recent_login_method',method),width===320?'email':'kakao');
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.hostname!=='127.0.0.1'){outside++;outsideHosts.add(url.hostname);return route.abort()}
   if(url.pathname==='/api/auth/social/providers')return route.fulfill({json:{providers:['google','kakao','naver']}});
   if(url.pathname==='/api/auth/logout'){
    logouts++;return route.fulfill({json:{success:logouts===2}});
   }
   if(url.pathname==='/api/auth/social/start'){
    starts++;sent=JSON.parse(req.postData()??'{}');
    if(sent.intent==='signup'&&!logouts)return route.fulfill({status:409,json:{error:'already_signed_in'}});
    return route.fulfill({status:400,json:{error:'synthetic'}});
   }
   return route.continue();
  });
  const page=await context.newPage();await page.goto(`http://127.0.0.1:${port}/login?next=%2Freport%2Fpreview`);
  for(const name of ['Google','카카오','네이버'])await page.locator('button').filter({hasText:name}).waitFor();
  assert.equal(await page.getByText('최근 로그인',{exact:true}).count(),1);
  await page.screenshot({path:path.join(evidence,`login-${width}.png`),fullPage:true});
  const kakao=page.getByRole('button',{name:/카카오 로그인/});
  await kakao.focus();await page.keyboard.press('Enter');
  await page.getByRole('status').filter({hasText:'간편 인증을 시작하지 못했습니다.'}).waitFor();
  assert.equal(sent.provider,'kakao');assert.equal(sent.intent,'login');assert.equal(sent.linkAccepted,false);
  await page.getByRole('button',{name:'회원가입',exact:true}).click();
  await page.getByRole('button',{name:'네이버로 가입'}).click();
  const signup=page.getByRole('button',{name:'동의하고 가입하기'});
  assert(await signup.isDisabled());
  await page.getByLabel('이용약관에 동의합니다.').check();
  assert(await signup.isDisabled());
  await page.getByLabel('개인정보 처리에 동의합니다.').check();
  await signup.click();await page.getByText('이미 BizDive에 로그인되어 있습니다').waitFor();
  assert.equal(sent.intent,'signup');assert.equal(sent.termsAccepted&&sent.privacyAccepted,true);
  assert.equal(logouts,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:path.join(evidence,`signed-in-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'현재 계정에 네이버 로그인 연결하기'}).click();
  assert.equal(await page.getByLabel('현재 로그인한 계정에 연결합니다.').isChecked(),false);
  assert.equal(logouts,0);
  await page.getByRole('button',{name:'로그인으로 돌아가기'}).click();
  await page.getByRole('button',{name:'회원가입',exact:true}).click();
  await page.getByRole('button',{name:/카카오로 가입/}).click();
  await page.getByLabel('이용약관에 동의합니다.').check();
  await page.getByLabel('개인정보 처리에 동의합니다.').check();
  await signup.click();
  const logout=page.getByRole('button',{name:'로그아웃 후 새로 가입'});
  await logout.click();
  await page.getByText(/로그아웃을 확인하지 못했습니다/).waitFor();
  await logout.click();
  await page.getByText(/로그아웃했습니다/).waitFor();
  assert.equal(logouts,2);
  assert.equal(await page.getByLabel('이용약관에 동의합니다.').isChecked(),false);
  assert.equal(await page.getByLabel('개인정보 처리에 동의합니다.').isChecked(),false);
  assert(await signup.isDisabled());
  await page.getByLabel('이용약관에 동의합니다.').check();
  await page.getByLabel('개인정보 처리에 동의합니다.').check();
  await signup.click();await page.getByText('간편 인증을 시작하지 못했습니다.').waitFor();
  assert.equal(sent.provider,'kakao');assert.equal(sent.intent,'signup');
  await page.getByRole('button',{name:'로그인으로 돌아가기'}).click();
  await page.getByRole('button',{name:'기존 계정에 연결',exact:true}).click();
  const choose=page.getByRole('button',{name:'카카오 연결',exact:true});
  await choose.click();
  await page.getByLabel('현재 로그인한 계정에 연결합니다.').check();
  await page.getByRole('button',{name:'네이버 연결'}).click();await choose.click();
  assert.equal(await page.getByLabel('현재 로그인한 계정에 연결합니다.').isChecked(),false);
  await page.getByLabel('현재 로그인한 계정에 연결합니다.').check();
  await page.screenshot({path:path.join(evidence,`link-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'동의하고 연결하기',exact:true}).click();await page.getByText('간편 인증을 시작하지 못했습니다.').waitFor();
  assert.equal(sent.provider,'kakao');assert.equal(sent.intent,'link');assert.equal(sent.linkAccepted,true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  checks.push({width,providers:3,linkIntent:true});await context.close();
 }
 assert.equal(starts,10);console.log(JSON.stringify({passed:true,checks,evidence,blockedExternalAttempts:outside,blockedHosts:[...outsideHosts]}));
}finally{
 await browser?.close();if(child.exitCode===null)await new Promise(resolve=>spawn('C:/Windows/System32/taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).once('exit',resolve));
}
