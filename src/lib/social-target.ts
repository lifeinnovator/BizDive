export function socialTarget(env:Record<string,string|undefined>,host:string) {
  if(env.NODE_ENV!=='production'||env.BIZDIVE_SOCIAL_PRODUCTION!=='1'||env.BIZDIVE_SOCIAL_PREVIEW==='1'||env.NEXT_PUBLIC_BIZDIVE_E2E_006==='1'||
    Object.keys(env).some(key=>(key.endsWith('_EMULATOR_HOST')||key.startsWith('BIZDIVE_LOCAL_'))&&!!env[key]))return null;
  const projectId=env.BIZDIVE_SOCIAL_FIREBASE_PROJECT_ID;
  const publicId=env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim(),viteId=env.VITE_FIREBASE_PROJECT_ID?.trim();
  if((env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && !publicId)||(env.VITE_FIREBASE_PROJECT_ID && !viteId))return null;
  if(projectId!=='bizdive'||(!publicId&&!viteId)||(publicId&&publicId!==projectId)||(viteId&&viteId!==projectId))return null;
  if(env.BIZDIVE_SOCIAL_TARGET==='production'&&host==='www.bizdive.kr')return {mode:'production' as const,origin:'https://www.bizdive.kr',projectId};
  return null;
}
