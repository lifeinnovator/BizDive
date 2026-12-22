import { mutation } from '@/lib/ai-mentor/http';
import { mentorDependencies } from '@/lib/ai-mentor/server-auth';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return mutation(request, [(await context.params).id], mentorDependencies(), 'cancel');
}
