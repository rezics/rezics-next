import type { BookOrderSource } from '../search/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { ZoneSourceDependencies } from './membership.ts';
import type { ZoneReviewWindow } from './page-position.ts';
import type { ZoneActor } from './resource-access-port.ts';

type Dependencies = ZoneSourceDependencies & { tokens: KeyRing };
type Context = { actor: ZoneActor; deadline: number };
type Stream = { workId: string; editionId: null; language: null };
type Releases = NonNullable<BookOrderSource['releases']>;

export type RecentReviewCandidate = Readonly<ZoneReviewWindow['retained'][number]>;
export type RecentReviewKey = Pick<RecentReviewCandidate, 'publishedAt' | 'threadId'>;
type Review = RecentReviewCandidate & { authorId: string; excerpt: string };
export type RecentReviewSource = {
  recentCandidates(after: RecentReviewKey | null, limit: number): Promise<readonly RecentReviewCandidate[]>;
  hydrateRecent(candidates: readonly RecentReviewCandidate[]): Promise<readonly Review[]>;
};

/** Only the hosted facts and anonymous review observations used by a Zone Book feed. */
export type ZoneBookContentPort = Readonly<{
  starts(
    dependencies: Dependencies,
    works: readonly Stream[],
    context: Context,
  ): ReturnType<NonNullable<BookOrderSource['starts']>>;
  releases(
    dependencies: Dependencies,
    query: { source: string; works: readonly Stream[]; order: Parameters<Releases>[1]; limit: number; cursor?: string },
    context: Context,
  ): Promise<{ value: Awaited<ReturnType<Releases>> }>;
  reviewBounds: Readonly<{ maxPageCandidates: number; candidatesPerResult: number }>;
  reviews(
    dependencies: Dependencies,
    context: () => { actor: { kind: 'anonymous' }; deadline: number },
  ): RecentReviewSource;
  isReviewSourceError(error: unknown): boolean;
}>;
