import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError } from './unavailable.ts';
export declare const readLifetimeOptions: {
    deadlineError: () => AccessUnavailableError;
    mapError(error: unknown): unknown;
    isUncertainError: (error: unknown) => boolean;
    isUncertainSettledQueryError: (error: unknown) => boolean;
};
/** Only this executor's live checked-out RR clients qualify; a pool.query facade never does. */
export declare function currentReadSnapshot(pool: Pool): PoolClient | undefined;
/** One physical-pool snapshot across independently bound logical partition reads. */
export declare function withReadTransaction<T>(pool: Pool, read: (client: PoolClient) => Promise<T>, requestDeadline?: number, options?: {
    batchTransactionSetup?: boolean;
}): Promise<T>;
