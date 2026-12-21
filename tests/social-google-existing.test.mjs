import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

test('native Google lookup accepts only the existing verified provider subject',async()=>{
  const exports={},code=ts.transpileModule(fs.readFileSync('src/lib/social-google-existing.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  new Function('exports','require',code)(exports,key=>{if(key==='server-only')return {};throw Error('unexpected')});
  const user={uid:'existing-owner',disabled:false,providerData:[{providerId:'google.com',uid:'verified-subject'}]};
  let calls=0;const lookup=async(provider,subject)=>{calls++;assert.equal(provider,'google.com');assert.equal(subject,'verified-subject');return user};
  assert.equal(await exports.existingGoogleUid('verified-subject',lookup),'existing-owner');assert.equal(calls,1);
  for(const change of [{disabled:true},{providerData:[]},{providerData:[{providerId:'google.com',uid:'other'}]},{uid:''}])
    await assert.rejects(exports.existingGoogleUid('verified-subject',async()=>({...user,...change})));
  await assert.rejects(exports.existingGoogleUid('verified-subject',async()=>{throw Error('not-found')}));
  await assert.rejects(exports.existingGoogleUid(' bad ',lookup));assert.equal(calls,1);
});
