import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

test('existing Google reauthentication uses the current UID and confirms the server session',async()=>{
  const code=ts.transpileModule(fs.readFileSync('src/app/login/SocialProduction.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  for(const scenario of ['success','missing','different-uid','session-failure']){
    const state=[];let index=0,effect,reauthCalls=0,confirmed=0;
    const react={useState(initial){const i=index++;if(!(i in state))state[i]=initial;return [state[i],value=>{state[i]=typeof value==='function'?value(state[i]):value}]},useRef(){return {current:false}},useEffect(fn){effect=fn}};
    const jsx=(type,props)=>({type,props:props??{}});
    const user={uid:'synthetic-owner',providerData:[{providerId:'google.com'}],getIdToken:async()=> 'synthetic-token'};
    const auth={authStateReady:async()=>{},currentUser:scenario==='missing'?null:user};
    const module={exports:{}};
    const sandbox={module,exports:module.exports,URL,URLSearchParams,localStorage:{},window:{location:{search:'?social=connect-needed'},history:{replaceState(){}}},fetch:async url=>url==='/api/auth/social/providers'?({ok:true,json:async()=>({providers:['google']})}):({ok:false}),require(name){
      if(name==='react')return react;
      if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'fragment'};
      if(name==='next/link')return {default:'a'};
      if(name==='firebase/auth')return {GoogleAuthProvider:class{},reauthenticateWithPopup:async()=>{reauthCalls++;return {user:scenario==='different-uid'?{...user,uid:'other'}:user}},signInWithCustomToken:async()=>{},signOut:async()=>{}};
      if(name==='@/lib/service-return')return {serviceReturn(){throw Error('no navigation during reauthentication')}};
      if(name==='@/lib/firebase')return {auth};
      if(name==='@/lib/auth-session-bridge')return {confirmServerSession:async()=>{confirmed++;if(scenario==='session-failure')throw Error('failed')},recordRecentLogin(){throw Error('must not record during reauthentication')}};
      if(name.endsWith('.css'))return {default:{}};
      throw Error('unexpected dependency');
    }};
    vm.runInNewContext(code,sandbox);
    const render=()=>{index=0;return module.exports.default()};
    const nodes=node=>node&&typeof node==='object'?[node,...Object.values(node.props??{}).flatMap(value=>Array.isArray(value)?value.flatMap(nodes):nodes(value))]:[];
    render();effect();await new Promise(resolve=>setImmediate(resolve));
    let tree=render(),button=nodes(tree).find(node=>node.type==='button'&&node.props.children==='기존 구글 계정으로 본인 확인');
    await button.props.onClick();await new Promise(resolve=>setImmediate(resolve));tree=render();
    const text=JSON.stringify(tree);
    assert.equal(reauthCalls,scenario==='missing'?0:1);
    assert.equal(confirmed,['success','session-failure'].includes(scenario)?1:0);
    assert.equal(text.includes('현재 계정에 연결하는 데 동의합니다.'),scenario==='success');
  }
});
