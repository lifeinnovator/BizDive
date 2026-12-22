import { preliminaryQuestions } from './preliminary-diagnosis';
import type { ProfileForm } from './consultation-profile';

export type SelectedPreliminaryAnswer = { id: string; question: string; answer: '확인됨' | '확인되지 않음' | '판단 유보' | '해당 없음' };
export type PreliminaryContext = { version: 'bd-preliminary-v1'; items: SelectedPreliminaryAnswer[] };
const allowedAnswers = new Set(['확인됨', '확인되지 않음', '판단 유보', '해당 없음']);

// A submitted selection is data, not an attested fact. Unanswered items never enter it.
// Valid IDs are derived from the current business context, not from a previous summary.
export function validatePreliminarySelection(raw: unknown, form: ProfileForm): PreliminaryContext {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('INVALID_PRELIMINARY');
  const value = raw as Record<string, unknown>;
  if (Object.keys(value).length !== 2 || value.version !== 'bd-preliminary-v1' || !Array.isArray(value.items) || value.items.length > 17)
    throw Error('INVALID_PRELIMINARY');
  const questions = preliminaryQuestions(form);
  const validQuestions = new Map([...questions.basic, ...questions.optional].map(item => [item.id, item.text]));
  const seen = new Set<string>();
  const items = value.items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error('INVALID_PRELIMINARY');
    const entry = item as Record<string, unknown>;
    if (Object.keys(entry).length !== 3 || typeof entry.id !== 'string' || typeof entry.answer !== 'string' ||
        typeof entry.question !== 'string' || validQuestions.get(entry.id) !== entry.question ||
        seen.has(entry.id) || !allowedAnswers.has(entry.answer)) throw Error('INVALID_PRELIMINARY');
    seen.add(entry.id);
    return { id: entry.id, question:entry.question, answer: entry.answer as SelectedPreliminaryAnswer['answer'] };
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { version: 'bd-preliminary-v1', items };
}
