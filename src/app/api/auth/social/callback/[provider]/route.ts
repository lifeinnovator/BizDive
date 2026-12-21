import type { SocialProvider } from '@/lib/social-types';
import { socialProductionHttp } from '@/lib/social-production-http';
import { socialProductionRuntime } from '@/lib/social-production-runtime';

export async function GET(request:Request,{params}:{params:Promise<{provider:string}>}) {
  if(process.env.NODE_ENV!=='production'||process.env.BIZDIVE_SOCIAL_PRODUCTION!=='1')return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  return socialProductionHttp({runtime:socialProductionRuntime}).callback(request,(await params).provider as SocialProvider);
}
