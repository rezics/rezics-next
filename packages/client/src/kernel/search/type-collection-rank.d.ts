import type { Pool, PoolClient } from 'pg';
import type { SearchHit } from './query.ts';
import { type ScopeCollectionsSortTuple } from './scope-ordered.ts';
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
    after: ScopeCollectionsSortTuple;
}>;
export declare function isTypeCollectionRankCurrent(pool: Pool, cut: TypeCollectionRankCut, deadline: number): Promise<boolean>;
type RankedHit = Omit<SearchHit, 'sort'> & {
    sort: [number, string | null, string];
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
    continuation?: TypeCollectionRankContinuation;
};
/** Only an exhausted first window can witness a whole type. The caller retains this
 * snapshot for the matching Subject anchors and independent identity mappings. */
export declare function readSingleTypePublication(client: PoolClient, target: string, incarnation: string, consumer: string, type: string, limit: number): Promise<{
    exhausted: false;
    examined: number;
    hits?: never;
    positions?: never;
    cut?: never;
} | {
    hits: RankedHit[];
    positions: Map<number, {
        epoch: number;
        position: bigint;
    }>;
    exhausted: true;
    examined: number;
    cut: {
        target: string;
        incarnation: string;
        type: string;
        job: string;
        revision: string;
        release: string;
        head: number;
        generation: string;
    };
} | undefined>;
/** Read the published candidate order. Current disclosure and release checks belong to serving. */
export declare function readTypeCollectionRank(pool: Pool, request: RankRequest): Promise<RankPage>;
export {};
