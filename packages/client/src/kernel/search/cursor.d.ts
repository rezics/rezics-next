import type { KeyRing } from '../tokens/seal.ts';
import type { PublicFilterConsumerJob, PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import type { SearchConsumedWindow, SearchFrontier, SearchWindowWork } from './useful-page.ts';
import type { RatingCursorContext } from './rating-cursor.ts';
import type { TypeCollectionRankContinuation } from './type-collection-rank.ts';
import type { SearchGeoObservation } from './geo-contract.ts';
import type { SearchObservation } from './search-context.ts';
export type SearchCursorBinding = {
    operation: string;
    request: unknown;
    principal: string;
};
export type SearchSortValue = string | number | null;
export type SearchCursorResult = {
    ok: true;
    generation: number;
    indexUuid?: string;
    after: SearchSortValue[];
} | {
    ok: false;
    reason: 'expired' | 'invalid';
};
export declare function encodeSearchCursor(ring: KeyRing, binding: SearchCursorBinding, cursor: {
    generation: number;
    indexUuid?: string;
    after: readonly SearchSortValue[];
}, now?: number): Promise<string>;
export declare function decodeSearchCursor(ring: KeyRing, binding: SearchCursorBinding, token: string, now?: number): Promise<SearchCursorResult>;
/** Confidential locator only. The producer revalidates it against its native retained state. */
export type RetainedSearchContinuation = Readonly<{
    queried: PublicFilterQueriedObservation;
    repair: PublicFilterConsumerJob;
    window: SearchConsumedWindow;
    work: SearchWindowWork;
    frontier: SearchFrontier;
    rating?: RatingCursorContext;
}>;
export declare function encodeRetainedSearchCursor(ring: KeyRing, binding: SearchCursorBinding, generation: number, continuation: RetainedSearchContinuation, now?: number, geo?: SearchGeoObservation): Promise<string>;
export declare function encodeTypeCollectionRankCursor(ring: KeyRing, binding: SearchCursorBinding, generation: number, continuation: TypeCollectionRankContinuation, release: string, now: number): Promise<string>;
export declare function typeCollectionRankContinuation(after: readonly SearchSortValue[]): (TypeCollectionRankContinuation & Readonly<{
    release: string;
}>) | null;
export declare function retainedSearchContinuation(after: readonly SearchSortValue[]): RetainedSearchContinuation | null;
/** A real retained observation locator, not a digest over mutable index state or an authority token. */
export type DiscoveryCursorState = {
    release: string;
    registry: string;
    queried: PublicFilterQueriedObservation;
    after: SearchSortValue[];
    retained?: {
        execution: string;
        consumed: number;
        kind?: 'complete-book-window';
        /** Display the original ranking time. Every page still needs current disclosure. */
        publication?: SearchObservation;
    };
    repair?: PublicFilterConsumerJob;
};
/** An ordinary signed PIT may already be at its size bound. In that case
 * leave the ordinary rank alone. The fixed public descriptor adds less
 * than 128 bytes including escaping in the outer list envelope. */
export declare function publishedBookCursor(state: DiscoveryCursorState, original: string, publication: SearchObservation): DiscoveryCursorState | undefined;
export declare function encodeDiscoveryCursor(ring: KeyRing, binding: SearchCursorBinding, state: DiscoveryCursorState, now?: number): Promise<string>;
export declare function decodeDiscoveryCursor(ring: KeyRing, binding: SearchCursorBinding, token: string, now?: number): Promise<{
    ok: true;
    state: DiscoveryCursorState;
} | {
    ok: false;
    reason: 'expired' | 'invalid';
}>;
