import type { Pool } from 'pg';
import type { SearchHit } from './query.ts';
import { type ScopeNameSortTuple, type ScopeCollectionsSortTuple } from './scope-ordered.ts';
export type TypeCollectionRankCut = Readonly<{
    physicalTarget: string;
    incarnation: string;
    types: readonly Readonly<{
        type: string;
        revision: string;
    }>[];
}>;
export type TypeCollectionRankContinuation = Readonly<{
    cut: TypeCollectionRankCut;
    /** Last raw tuple consumed by the caller, excluding unused lookahead. */
    after: ScopeCollectionsSortTuple | ScopeNameSortTuple;
}>;
export declare function isTypeCollectionRankCurrent(pool: Pool, cut: TypeCollectionRankCut, deadline: number): Promise<boolean>;
type RankedHit = Omit<SearchHit, 'sort'> & {
    sort: [number, string | null, string] | [string | null, string];
};
type RankPage = {
    state: 'changed' | 'unavailable';
} | {
    state: 'ready';
    cut: TypeCollectionRankCut;
    hits: RankedHit[];
    exhausted: boolean;
    examined: number;
};
type RankRequest = {
    physicalTarget: string;
    incarnation: string;
    types: readonly string[];
    limit: number;
    deadline: number;
    order?: 'name' | 'collections';
    continuation?: TypeCollectionRankContinuation;
};
/** Read the published candidate order. Current disclosure and release checks belong to serving. */
export declare function readTypeCollectionRank(pool: Pool, request: RankRequest): Promise<RankPage>;
export {};
