import { socialTarget } from '@/lib/social-target';

export async function GET(request:Request) {
  const host=request.headers.get('host');
  if(!host||!socialTarget(process.env,host)||
    !/^[A-Za-z0-9_-]{43,128}$/.test(process.env.BIZDIVE_SOCIAL_MAPPING_KEY??''))
    return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  const providers=(['google','kakao','naver'] as const).filter(provider=>{
    const name=provider.toUpperCase();return !!process.env[`BIZDIVE_SOCIAL_${name}_CLIENT_ID`]&&!!process.env[`BIZDIVE_SOCIAL_${name}_CLIENT_SECRET`];
  });
  return Response.json({providers},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
