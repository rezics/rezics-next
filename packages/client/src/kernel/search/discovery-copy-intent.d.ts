import type { PoolClient } from 'pg';
import { type BookRankFilter } from './discovery-book-rank-filter.ts';
/** Called under physical writer custody after the Book delete is search-visible. */
export declare function settleDiscoveryBookWithdrawal(client: Pick<PoolClient, 'query'>, { route, id }: {
    route: number;
    id: string;
}, { prefix, generation, uuid, incarnation }: {
    prefix: string;
    generation: number;
    uuid: string;
    incarnation: string;
}, position: bigint): Promise<void>;
type CopyKey = {
    route: number;
    id: string;
    kind: string;
};
type CopyTarget = {
    prefix: string;
    generation: number;
};
type DiscoveryCopy = {
    retained: boolean;
    position: string;
    revision: string;
    settled: boolean;
    deleted: boolean;
    bookWriteAttempt: string | null;
};
/** Take the copy high water under the physical writer's existing custody. A refusal
 * returns the original row in the same statement so callers can grade replay exactly. */
export declare function retainDiscoveryCopyIntent(client: Pick<PoolClient, 'query'>, { route, id, kind }: CopyKey, { prefix, generation }: CopyTarget, { position, revision, deleted, repair, bookRankFilter, bookBirth, }: {
    position: bigint;
    revision: bigint;
    deleted: boolean;
    repair: boolean;
    bookRankFilter?: BookRankFilter;
    /** Only the original ordinary relay can nominate its matching source birth. */
    bookBirth?: true;
}): Promise<DiscoveryCopy | undefined>;
export type BookBirthIntent = {
    key: Pick<CopyKey, 'route' | 'id'>;
    position: bigint;
    rankFilter: BookRankFilter;
};
/** Insert first intents under the existing physical and home custody. Prior copies
 * need the ordinary high-water and exact replay checks, with zero group mutations. */
export declare function retainFreshDiscoveryBookBirths(client: Pick<PoolClient, 'query'>, { prefix, generation }: CopyTarget, births: readonly BookBirthIntent[]): Promise<ReadonlyMap<string, string> | undefined>;
/** The caller holds physical writer custody and has qualified the visible effect.
 * A later Book intent can reuse the external version, so match its exact attempt. */
export declare function settleDiscoveryCopyIntent(client: Pick<PoolClient, 'query'>, { route, id, kind }: CopyKey, { prefix, generation }: CopyTarget, position: bigint, bookWriteAttempt: string | null): Promise<boolean>;
export type BookCopySettlement = {
    key: Pick<CopyKey, 'route' | 'id'>;
    version: bigint;
    bookWriteAttempt: string | null;
    /** Present only when the acknowledged write is also the exact search-visible winner. */
    visibleWrite?: {
        sequence: number;
        primaryTerm: number;
        indexUuid: string;
        allocation: string;
    };
};
/** Settle each home only when all of its copies still have their original attempts.
 * The caller holds physical writer custody and has qualified the visible copies. */
export declare function settleDiscoveryBookCopyGroups(client: Pick<PoolClient, 'query'>, { prefix, generation }: CopyTarget, groups: readonly (readonly BookCopySettlement[])[]): Promise<ReadonlySet<number>>;
export declare function settleDiscoveryBookCopyIntents(client: Pick<PoolClient, 'query'>, target: CopyTarget, entries: readonly BookCopySettlement[]): Promise<boolean>;
export {};
