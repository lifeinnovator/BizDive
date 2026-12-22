import { accountResult, consultationInput, consultationList, deletionStatus, mutation } from '@/lib/ai-mentor/http';
import { mentorDependencies } from '@/lib/ai-mentor/server-auth';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ segments?: string[] }> }) {
  const deps = mentorDependencies();
  const segments = (await context.params).segments ?? [];
  if (!deps.localDevelopment?.mockAvailable || segments.length !== 2 || !['receipts', 'runs'].includes(segments[1]))
    return mutation(request, segments, deps);
  const [{ localTrial }, { simulateExample }] = await Promise.all([
    import('@/lib/ai-mentor/beta-access'), import('@/lib/ai-mentor/server-ir-example'),
  ]);
  return mutation(request, segments, {
    ...deps, irTrial: { invited: uid => localTrial(request.headers.get('host'), uid), simulate: simulateExample },
  });
}
export async function GET(request: Request, context: { params: Promise<{ segments?: string[] }> }) {
  const segments = (await context.params).segments ?? [];
  if (!segments.length) return consultationList(request, mentorDependencies());
  if (segments.length === 2 && segments[1] === 'deletion') return deletionStatus(segments[0], mentorDependencies());
  if (segments.length === 2 && segments[1] === 'account-result') return accountResult(segments[0], mentorDependencies());
  if (segments.length !== 1) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return consultationInput(segments[0], mentorDependencies());
}
