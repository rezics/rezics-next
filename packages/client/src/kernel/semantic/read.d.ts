import type { Pool, PoolClient } from 'pg';
import { CommandUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { withRequestDeadline } from '../request/deadline.ts';
export { CommandUnavailableError, requireAccessDeadline, throwAccessUnavailable };
export { withRequestDeadline };
/** Only this executor's live checked-out RR clients qualify; a pool.query facade never does. */
export declare function currentReadSnapshot(pool: Pool): PoolClient | undefined;
/** A single native SELECT has its own snapshot. Reuse a caller's repeatable-read snapshot when present. */
export declare function withReadStatement<T>(pool: Pool, read: (client: PoolClient) => Promise<T>, deadline?: number): Promise<T>;
/** Run a native read that normally needs one SELECT. Keep metered and
 * inherited work on its original snapshot path. If more evidence is needed,
 * release this checkout and repeat the whole observation in a fresh read-only
 * transaction under the same deadline. Neither attempt can feed the other. */
export declare function withSingleStatementObservation<T>(pool: Pool, read: (client: PoolClient) => Promise<T>, deadline?: number, expanded?: (client: PoolClient) => Promise<T>): Promise<T>;
/** Detail can supply a separate full reader for a cold release, redirect,
 * changed home or dependent cover. */
export declare const withBookDetailObservation: typeof withSingleStatementObservation;
/** Run one fixed, parameter-free SELECT with a local timeout in one Simple Query exchange. */
export declare function withStaticReadStatement<T>(pool: Pool, sql: string, decode: (rows: (string | null)[][]) => T, read: (client: PoolClient) => Promise<T>, deadline?: number): Promise<T>;
/** Release the opening checkout before checking current evidence within the remaining lifetime. */
export declare function withIndependentReadSnapshots<A, T>(initial: () => Promise<A>, recheck: (first: A) => Promise<T>): Promise<T>;
/** One physical-pool snapshot across independently bound logical partition reads. */
export declare function withReadTransaction<T>(pool: Pool, read: (client: PoolClient) => Promise<T>, requestDeadline?: number, options?: {
    batchTransactionSetup?: boolean;
}): Promise<T>;
