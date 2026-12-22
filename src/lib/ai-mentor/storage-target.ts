export function storageTarget(env:Record<string,string|undefined>,host:string) {
  if(env.NODE_ENV!=='production'||env.BIZDIVE_MENTOR_STORAGE_ENABLED!=='1'||env.NEXT_PUBLIC_BIZDIVE_E2E_006==='1'||
    Object.keys(env).some(key=>(key.endsWith('_EMULATOR_HOST')||key.startsWith('BIZDIVE_LOCAL_'))&&!!env[key]))return null;
  const projectId=env.BIZDIVE_MENTOR_FIREBASE_PROJECT_ID;
  if(!projectId||projectId.startsWith('demo-')||env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!==projectId)return null;
  if(env.BIZDIVE_MENTOR_STORAGE_TARGET==='beta'&&host==='bizdive-closed-beta.vercel.app'&&projectId==='bizdive-closed-beta')return {mode:'beta' as const,projectId};
  return null;
}

export function invitedBetaUid(raw:string|undefined, uid:string):boolean {
  if (!raw || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;
  const entries=raw.split(',').map(value=>value.trim());
  return entries.length>0 && entries.every(value=>/^[A-Za-z0-9_-]{1,128}$/.test(value)) && new Set(entries).size===entries.length && entries.includes(uid);
}

export function betaExecutionMode(env:Record<string,string|undefined>):'interactive'|'approved'|'off'|'invalid' {
  const flag=env.BIZDIVE_MENTOR_BETA_INTERACTIVE, approved=env.BIZDIVE_MENTOR_BETA_APPROVED_INPUTS;
  if(flag && flag!=='1')return 'invalid';
  if(flag==='1')return approved ? 'invalid' : 'interactive';
  if(!approved)return 'off';
  try {
    const entries:unknown=JSON.parse(approved);
    return Array.isArray(entries) && entries.length===2 && entries.every(item=>typeof item==='string'&&/^[a-f0-9]{64}$/.test(item)) && new Set(entries).size===2 ? 'approved' : 'invalid';
  } catch { return 'invalid'; }
}
