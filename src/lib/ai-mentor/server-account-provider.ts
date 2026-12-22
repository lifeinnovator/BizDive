import 'server-only';
import { reviewProposal } from './server-consultation-advice';
import { accountUsageEstimate, productionUsageEstimate } from './server-account-consultation';
import type { ProfileSnapshot } from './consultation-profile';

// No credentials or default network sender. A local-only server injects its
// approved, one-shot transport. Only the reviewed request and selected values
// are put in the provider request by reviewProposal.
export async function accountProviderReview(
  request: string, snapshot: ProfileSnapshot | undefined, serviceId: string,
  transport: (request: Request) => Promise<Response>,
) {
  return providerReview(request, snapshot, serviceId, transport, accountUsageEstimate);
}

// No default sender or credentials: a future authorized server path must
// explicitly provide a constrained transport after its atomic reservation.
export async function productionAccountProviderReview(
  request: string, snapshot: ProfileSnapshot | undefined, serviceId: string,
  transport: (request: Request) => Promise<Response>,
) {
  return providerReview(request, snapshot, serviceId, transport, productionUsageEstimate);
}

async function providerReview(
  request: string, snapshot: ProfileSnapshot | undefined, serviceId: string,
  transport: (request: Request) => Promise<Response>,
  estimate: typeof accountUsageEstimate,
) {
  let provider: Record<string, unknown> | null = null;
  const reviewed = await reviewProposal(request, snapshot, serviceId, 'consult', async outbound => {
    const response = await transport(outbound);
    if (response.status === 200 && !response.redirected) {
      const copy = await response.clone().text();
      if (Buffer.byteLength(copy) <= 65536) provider = JSON.parse(copy);
    }
    return response;
  });
  if (!reviewed || !provider) return null;
  const response = provider as Record<string, unknown>;
  if (response.model !== 'gpt-6.2-sol' || response.service_tier !== 'default') return null;
  try {
    const usage = estimate(response.usage);
    return { raw: reviewed.raw, proposal: reviewed.proposal, usage };
  } catch { return null; }
}
