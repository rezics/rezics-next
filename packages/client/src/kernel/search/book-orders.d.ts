import type { HostedChapterRelease, HostedChapterReleasePage } from '../content/index.ts';
import type { BookLifecycle, FirstBookListing } from '../semantic/book-lifecycle.ts';
import type { PublicFigureView } from '../rating/public-figure-http.ts';
import { type PublicRatingEpoch, type PublicRatingFigure } from './rating-source.ts';
/** A complete, bounded preparation. A prefix cannot stand in for a larger population. */
export declare const BOOK_ORDER_CAPACITY = 64;
export type BookOrder = 'new' | 'newSerials' | 'recentlyCompleted' | 'topRatedCompleted' | 'updated' | 'latestChapters';
export type BookOrderCandidate = {
    id: string;
    name?: string | null;
};
type SerialStart = {
    startedAt: string;
    startChapter?: HostedChapterRelease;
    chapterCount?: number;
};
type Day = NonNullable<BookLifecycle['completionDay']>;
type Lifecycle = Pick<BookLifecycle, 'work' | 'release' | 'context' | 'revision' | 'serialized' | 'status' | 'completionDay'>;
export type BookOrderRatings = {
    epoch: PublicRatingEpoch;
    figures: ReadonlyMap<string, PublicRatingFigure>;
    views: ReadonlyMap<string, {
        revision: string;
        figure: PublicFigureView;
    }>;
};
export type BookOrderSource = {
    listing?(id: string): Promise<Pick<FirstBookListing, 'work' | 'transactionId' | 'listedAt'> | null>;
    lifecycle?(id: string): Promise<Lifecycle | null>;
    /** Content alone can certify a first main-story occurrence and the disclosed count. */
    starts?(ids: readonly string[]): Promise<ReadonlyMap<string, SerialStart | null>>;
    releases?(ids: readonly string[], order: 'updated' | 'latestChapters', cursor?: string): Promise<HostedChapterReleasePage>;
    ratings?(ids: readonly string[]): Promise<BookOrderRatings>;
};
export type BookOrderEntry = {
    id: string;
    listedAt: string;
} | ({
    id: string;
} & SerialStart) | {
    id: string;
    completionDay: Day;
} | {
    id: string;
    rating: Pick<PublicFigureView, 'mean' | 'count' | 'scale'>;
} | {
    id: string;
    chapter: HostedChapterRelease;
};
type Request = {
    order: BookOrder;
    release: string;
    limit: number;
    candidates: readonly BookOrderCandidate[];
    exhausted: boolean;
};
/** Keep private evidence in the request. Reopen even excluded works before disclosing a preview. */
export declare function readBookOrder(request: Request, source: BookOrderSource): Promise<{
    entries: BookOrderEntry[];
    revalidate(): Promise<void>;
}>;
export {};
