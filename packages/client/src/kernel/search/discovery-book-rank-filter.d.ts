import type { SubjectDocument } from './document.ts';
import type { BookTermCounts } from './book-rank-terms.ts';
/** A missing dimension cannot prove exclusion. An empty dimension has no indexed values. */
export type BookRankFilter = Readonly<{
    terms?: BookTermCounts;
    termSlots?: readonly number[];
    keywords: readonly string[] | null;
    wordCount: readonly [number, number] | readonly [] | null;
}>;
export declare const absentBookRankFilter: BookRankFilter;
/** Candidate bounds come from the body that will be indexed. Numeric bounds
 * enclose all unit-one facts and may admit holes between the endpoints. */
export declare function discoveryBookRankFilter(document: Pick<SubjectDocument, 'statements' | 'facts' | 'relation_facet_overflow'>): BookRankFilter;
