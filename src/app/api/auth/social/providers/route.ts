import { configuredSocialProviders } from '@/lib/social-providers-server';

export async function GET(request:Request) {
  const providers = configuredSocialProviders(request.headers.get('host'));
  if(!providers)
    return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  return Response.json({providers},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
