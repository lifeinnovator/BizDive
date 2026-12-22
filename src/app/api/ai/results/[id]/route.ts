import { reviewResult } from '@/lib/ai-mentor/http';
import { mentorDependencies } from '@/lib/ai-mentor/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return reviewResult((await context.params).id, mentorDependencies(), new URL(request.url).searchParams.get('source'));
}
