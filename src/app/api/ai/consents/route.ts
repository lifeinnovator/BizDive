import { mutation } from '@/lib/ai-mentor/http';
import { mentorDependencies } from '@/lib/ai-mentor/server-auth';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) { return mutation(request, [], mentorDependencies(), 'consent'); }
