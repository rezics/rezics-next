/** Internal marker in the existing keyword mapping, outside the released property identifier grammar. */
export const COMPLETE_BOOK_KEYWORDS = '@book-keywords-complete:v1';

export type BookKeywordPruning = Readonly<{ keyword: string; basis: string }>;

export function pruneBookKeywordCandidates(query: Record<string, unknown>, keyword: string): Record<string, unknown> {
  return {
    bool: {
      must: [query],
      filter: [
        {
          bool: {
            should: [
              { term: { statements: `schema:keywords=${keyword}` } },
              { bool: { must_not: [{ term: { relation_facet_overflow: COMPLETE_BOOK_KEYWORDS } }] } },
            ],
            minimum_should_match: 1,
          },
        },
      ],
    },
  };
}
