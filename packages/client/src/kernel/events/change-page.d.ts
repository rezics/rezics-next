import type { Pool, PoolClient } from 'pg';
import type { RelayIntake } from './log.ts';
import { type Envelope } from './validated-log.ts';
export declare const CHANGE_SCAN_LIMIT: number;
type Home = {
    partition_no: number;
    position: string | bigint;
};
export type ProjectionPage = {
    unaffected(envelopes: readonly Envelope[]): boolean;
    /** Allow an immediate individual grant to consume its own complete native read. */
    intake?: RelayIntake;
    /** Sources not fully described by events must also prove their directory empty. */
    pending?(client: PoolClient, cuts: readonly Home[]): Promise<ReadonlySet<number>>;
    receive?(sources: ReadonlyMap<number, readonly Envelope[]>): Promise<ReadonlySet<number>>;
};
type Work = {
    consumer: string;
    projection: ProjectionPage;
    homes: readonly Home[];
};
export type Opening = <T>(start: () => T) => T;
export declare function takeOpening(pool: Pool, consumer: string, partition: number, intake: RelayIntake, limit: number): {
    checkpoint: {
        epoch: number | null;
        position: bigint;
    };
    envelopes: Envelope[];
    rows: never[];
} | undefined;
/** Only original, validated home ranges accepted by the actual receiver may
 * advance. A lost acknowledgement repeats the owner's idempotent operation. */
export declare function settleChangePage(pool: Pool, work: readonly Work[]): Promise<Map<string, Set<number>>>;
export declare function settleReadyChanges(pool: Pool, consumer: string, projection: ProjectionPage, ready: readonly Home[], closed: () => boolean): Promise<{
    accepted: Set<number>;
    openings: Map<number, Opening>;
} | undefined>;
export {};
