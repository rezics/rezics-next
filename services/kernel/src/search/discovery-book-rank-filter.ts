import type { SubjectDocument } from './document.ts';
import type { BookTermCounts } from './book-rank-terms.ts';
import { MAX_RELATION_FACET_VALUES } from './subject-candidates.ts';

const keywords = 'schema:keywords';
const wordCount = 'schema:wordCount';
const tagId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** A missing dimension cannot prove exclusion. An empty dimension has no indexed values. */
export type BookRankFilter = Readonly<{
  terms?: BookTermCounts;
  termSlots?: readonly number[];
  keywords: readonly string[] | null;
  wordCount: readonly [number, number] | readonly [] | null;
}>;

export const absentBookRankFilter: BookRankFilter = Object.freeze({
  keywords: Object.freeze([]),
  wordCount: Object.freeze([] as const),
});

/** Candidate bounds come from the body that will be indexed. Numeric bounds
 * enclose all unit-one facts and may admit holes between the endpoints. */
export function discoveryBookRankFilter(
  document: Pick<SubjectDocument, 'statements' | 'facts' | 'relation_facet_overflow'>,
): BookRankFilter {
  const tagValues = new Set<string>();
  const overflow = document.relation_facet_overflow;
  let malformedTag = false;
  let wordStatements = 0;
  for (const entry of document.statements) {
    if (entry.startsWith(wordCount + '=')) wordStatements++;
    if (!entry.startsWith(keywords + '=') || malformedTag || tagValues.size > MAX_RELATION_FACET_VALUES) continue;
    const id = entry.slice(keywords.length + 1);
    if (!tagId.test(id)) {
      malformedTag = true;
      continue;
    }
    tagValues.add(id);
  }
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  let wordFacts = 0;
  let incompleteWords = false;
  for (const fact of document.facts) {
    if (fact.property !== wordCount || !('amount' in fact)) continue;
    wordFacts++;
    if (fact.unit !== '1') continue;
    if (!Number.isFinite(fact.amount)) {
      incompleteWords = true;
      break;
    }
    low = Math.min(low, fact.amount);
    high = Math.max(high, fact.amount);
  }
  return {
    keywords:
      malformedTag || overflow?.includes(keywords) || tagValues.size > MAX_RELATION_FACET_VALUES
        ? null
        : [...tagValues].sort(),
    wordCount:
      incompleteWords || overflow?.includes(wordCount) || wordFacts < wordStatements
        ? null
        : low === Number.POSITIVE_INFINITY
          ? []
          : [low, high],
  };
}
