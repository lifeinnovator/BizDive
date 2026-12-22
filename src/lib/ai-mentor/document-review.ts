import type { Revision } from './draft';

// Tab-local input references, not server manifest IDs or verified AI citations.
export type Excerpt = Readonly<{ sequence: number; materialId: string; start: number; end: number; quote: string }>;
export type Paragraph = Readonly<{ start: number; end: number; text: string }>;

export function paragraphs(text: string): Paragraph[] {
  return Array.from(text.matchAll(/[^\r\n]+/g), match => ({ start: match.index, end: match.index + match[0].length, text: match[0] })).filter(item => item.text.trim());
}

export function excerptMatches(revisions: readonly Revision[], excerpt: Excerpt): boolean {
  const material = revisions.find(item => item.sequence === excerpt.sequence)?.materials.find(item => item.id === excerpt.materialId);
  if (!material || !Number.isInteger(excerpt.start) || !Number.isInteger(excerpt.end) || excerpt.start < 0 || excerpt.end <= excerpt.start || excerpt.end > material.text.length) return false;
  const boundary = (offset: number) => !(offset > 0 && offset < material.text.length && /[\uD800-\uDBFF]/.test(material.text[offset - 1]) && /[\uDC00-\uDFFF]/.test(material.text[offset]));
  return boundary(excerpt.start) && boundary(excerpt.end) && material.text.slice(excerpt.start, excerpt.end) === excerpt.quote;
}

export function compareRevisions(before: Revision, after: Revision) {
  const ids = [...new Set([...before.materials, ...after.materials].map(item => item.id))];
  return {
    criteriaChanged: JSON.stringify(before.criteria) !== JSON.stringify(after.criteria),
    contextChanged: before.request !== after.request || before.purpose !== after.purpose || before.serviceId !== after.serviceId,
    documents: ids.map(id => {
      const left = before.materials.find(item => item.id === id), right = after.materials.find(item => item.id === id);
      const state: 'added' | 'removed' | 'modified' | 'unchanged' = !left ? 'added' : !right ? 'removed' : left.text !== right.text || left.title !== right.title ? 'modified' : 'unchanged';
      return { id, before: left, after: right, state };
    }),
  };
}

// Mark the exact single changed span, without quadratic paragraph diffing.
// It may include unchanged text between multiple edits; it is not an improvement score.
export function changedSpan(before: string, after: string) {
  let start = 0, leftEnd = before.length, rightEnd = after.length;
  while (start < leftEnd && start < rightEnd && before[start] === after[start]) start++;
  if (start && /[\uD800-\uDBFF]/.test(before[start - 1] ?? '') && (/[\uDC00-\uDFFF]/.test(before[start] ?? '') || /[\uDC00-\uDFFF]/.test(after[start] ?? ''))) start--;
  while (leftEnd > start && rightEnd > start && before[leftEnd - 1] === after[rightEnd - 1]) { leftEnd--; rightEnd--; }
  if (/[\uD800-\uDBFF]/.test(before[leftEnd - 1] ?? '') && /[\uDC00-\uDFFF]/.test(before[leftEnd] ?? '')) { leftEnd++; rightEnd++; }
  return { start, leftEnd, rightEnd };
}
