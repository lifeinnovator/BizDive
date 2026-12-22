import { emptyIntake } from './business-intake';
import { prepareConsultation } from './consultation-advice';
import { validatePreliminarySelection } from './preliminary-selection';
import type { ProfileSnapshot } from './consultation-profile';

// Pure construction only. Callers must separately bind consent, ownership,
// immutable input version and the selected business to a transaction.
export function preparePreliminaryConsultation(request: string, profile: ProfileSnapshot | undefined,
  serviceId: string | null, purpose: string, selection: unknown) {
  const input = prepareConsultation(request, profile, serviceId, purpose);
  if (!input || input.request !== request || (profile && profile.metrics)) throw Error('INPUT_NOT_READY');
  const form = { ...emptyIntake, ...profile?.facts };
  const selected = validatePreliminarySelection(selection, form);
  if (selected.items.length && (!profile || profile.facts.scope !== '주력사업' ||
      (['topic', 'phase', 'buyer', 'revenue', 'sector'] as const).some(key => profile.facts[key] && input.selected[key] !== profile.facts[key])))
    throw Error('INPUT_NOT_READY');
  return { ...input, preliminary: selected.items };
}
