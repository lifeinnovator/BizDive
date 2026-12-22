import { runStatus } from '@/lib/ai-mentor/http';
import { mentorDependencies } from '@/lib/ai-mentor/server-auth';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return runStatus((await context.params).id, mentorDependencies());
}
