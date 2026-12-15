import { type Pool, type PoolClient } from 'pg';
import { KERNEL_POOL_MAX, readPoolAcquireTimeoutMillis, type HttpPoolPolicy } from './pool-settings.ts';
import { type BoundedReadLifetimeOptions } from './bounded-read-lifetime.ts';
export { partitionReadClient, partitionReadClientObservation, partitionReadClients } from './read-snapshot.ts';
export { boundedReadWindow } from './bounded-read-window.ts';
export { BoundedReadDeadlineError, isPostgresTransactionAbort, RetiredReadClientError, type NativeReadQueryConfig, } from './bounded-read-lifetime.ts';
export { KERNEL_POOL_MAX, readPoolAcquireTimeoutMillis };
export declare class NestedPoolCheckoutError extends Error {
    constructor();
}
export declare function createPool(url: string, options?: {
    connectionTimeoutMillis?: number;
    idleTimeoutMillis?: number;
    min?: number;
    max?: number;
    pipeline?: boolean;
    httpPolicy?: HttpPoolPolicy;
}): Pool;
/** Direct pool queries and checked-out commands charge the same active owner meter. */
export declare function accountPoolQueries(pool: Pool): Pool;
/** Accounting only: the executor retains its original client and cleanup custody. */
export type QueryAccounting = Readonly<{
    query<T>(sql: string, operands: readonly unknown[], dispatch: () => Promise<T>): Promise<T>;
    connection<T>(dispatch: () => Promise<T>): Promise<T>;
}>;
export declare function withQueryAccounting<T>(accounting: QueryAccounting, run: () => Promise<T>): Promise<T>;
/** An owner can already admit each statement on its own Pool adapter. */
export declare function markQueryAccountedPool(pool: Pool): void;
export declare function hasQueryAccounting(pool: Pool): boolean;
/** An owner with its own query meter returns its measured cost to the caller. */
export declare function withoutQueryAccounting<T>(run: () => Promise<T>): Promise<T>;
/** Writers serialized by a native session lock can queue locally before reserving a pool slot. */
export declare function withConnection<T>(pool: Pool, work: (client: PoolClient) => Promise<T>, serializeOn?: string): Promise<T>;
type BoundedReadOptions = Omit<BoundedReadLifetimeOptions, 'transaction' | 'mode'>;
export declare function hasPretransactionReadSession(pool: Pool): boolean;
/** Before writer BEGIN, bounded native point reads on this exact pool may use
 * the already leased backend. Distinct pools keep their own checkout custody. */
export declare function withPretransactionReads<T>(pool: Pool, client: PoolClient, prepare: () => Promise<T>): Promise<T>;
/** Opt in to one finite physical checkout for native read work. */
export declare function withBoundedReadConnection<T>(pool: Pool, deadline: number, read: (client: PoolClient) => Promise<T>, options?: BoundedReadOptions): Promise<T>;
/** Lease one backend for successive, separately committed native read-only snapshots. */
export declare function withBoundedIndependentReads<T>(pool: Pool, deadline: number, read: () => Promise<T>, options?: BoundedReadOptions): Promise<T>;
/** Bound a native transaction without changing the identity of its original Pool. */
export declare function withBoundedCommandConnection<T>(pool: Pool, deadline: number, work: (client: PoolClient) => Promise<T>, options?: BoundedReadOptions): Promise<T>;
/** Opt in to a finite read-only repeatable-read transaction on one checkout. */
export declare function withBoundedReadOnlyTransaction<T>(pool: Pool, deadline: number, read: (client: PoolClient) => Promise<T>, options?: BoundedReadOptions & {
    batchTransactionSetup?: boolean;
}): Promise<T>;
export declare function discardConnection(client: PoolClient, error: Error): void;
/** Error-release closes an uncertain pg session while its original callback still drains. */
export declare function retireConnection(client: PoolClient, error: Error): void;
