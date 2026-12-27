import { bookShelfFacet } from './book-filter-predicate.ts';
import type { DiscoveryConsumerCaptureInput } from './discovery-api.ts';

/** Internal markers in the existing keyword mapping, outside the released property identifier grammar. */
export const COMPLETE_BOOK_KEYWORDS = '@book-keywords-complete:v1';
export const COMPLETE_BOOK_GENRES = '@book-genres-complete:v1';

export type BookKeywordPruning = Readonly<{ keyword: string; basis: string }>;
export type BookShelfFacet = Readonly<NonNullable<ReturnType<typeof bookShelfFacet>>>;
export type BookShelfPruning = BookShelfFacet & Readonly<{ basis: string }>;

/** Bind the admitted request to the actual immutable operand, including on a cursor resume. */
export function matchesBookShelf(plan: DiscoveryConsumerCaptureInput, shelf: BookShelfFacet): boolean {
  if (
    plan.sort !== 'name' ||
    plan.text !== undefined ||
    plan.textField !== undefined ||
    plan.creditQualifiers !== undefined ||
    plan.boost !== undefined ||
    plan.query !== undefined ||
    plan.feedIntroductions !== undefined ||
    plan.populationCoverage !== undefined ||
    plan.after !== undefined ||
    plan.overflowProperties?.length !== 1 ||
    plan.overflowProperties[0] !== shelf.property
  )
    return false;
  const original = bookShelfFacet(plan.filterDocument);
  return original?.property === shelf.property && original.value === shelf.value;
}

export function pruneBookKeywordCandidates(query: Record<string, unknown>, keyword: string): Record<string, unknown> {
  return pruneBookShelfCandidates(query, { property: 'schema:keywords', value: keyword });
}

export function pruneBookShelfCandidates(
  query: Record<string, unknown>,
  { property, value }: BookShelfFacet,
): Record<string, unknown> {
  const complete = property === 'schema:keywords' ? COMPLETE_BOOK_KEYWORDS : COMPLETE_BOOK_GENRES;
  return {
    bool: {
      must: [query],
      filter: [
        {
          bool: {
            should: [
              { term: { statements: `${property}=${value}` } },
              { bool: { must_not: [{ term: { relation_facet_overflow: complete } }] } },
            ],
            minimum_should_match: 1,
          },
        },
      ],
    },
  };
}
