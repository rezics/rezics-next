import type { WorkModule } from '../work/registry.ts';
import type { Pool } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
export { ERASURE_PARTICIPANTS } from './contract/erasure.ts';
export declare const ERASURE_PARTICIPANT_VERSION = 1;
/** Owners register every effect that writes cross-partition erasure locators here. */
export declare const ERASURE_LOCATOR_EFFECTS: ReadonlySet<string>;
export declare class SharedHistoryIncompleteError extends Error {
    constructor();
}
export type ErasureOutcome = 'erased' | 'none';
export type RetentionException = {
    store: string;
    fields: readonly string[];
    purpose: string;
    expiresAt: Date;
};
type StoredException = Omit<RetentionException, 'expiresAt'> & {
    expiresAt: string;
};
export type ErasureStatus = {
    state: 'pending' | 'retention-outstanding' | 'complete';
    version: number;
    at: string;
    participants: Record<string, {
        outcome: ErasureOutcome | 'pending';
        retained: (StoredException & {
            resolvedAt: string | null;
            overdue: boolean;
        })[];
    }>;
    outstanding: {
        lateItems: boolean;
        effectsFrontier: boolean;
    };
    completedAt: string | null;
};
/** Internal platform work, called only after the owner's final purge transaction commits.
 * The acknowledgement itself is the permanent idempotency record, independent of receipts and DBOS history.
 */
export declare function acknowledgeErasure(deps: {
    pool: Pool;
    clock?: () => Date;
    deadline?: number;
    /** The participant may lock its native completion evidence in the receiving transaction. */
    verify?: (tx: CommandTransaction) => Promise<void>;
}, input: {
    accountId: string;
    participant: string;
    outcome: ErasureOutcome;
    retained?: readonly RetentionException[];
}): Promise<import("../command/command.ts").CommandOutcome<{
    accountId: string;
    participant: string;
    outcome: ErasureOutcome;
}>>;
/** The owner calls this in a separate platform command after its expiry purge commits. */
export declare function resolveRetention(deps: {
    pool: Pool;
    clock?: () => Date;
}, input: {
    accountId: string;
    participant: string;
    store: string;
}): Promise<import("../command/command.ts").CommandOutcome<{
    accountId: string;
    participant: string;
    store: string;
}>>;
/** Internal/test read. One snapshot covers both the record and its bounded acknowledgement range. */
export declare function readErasureStatus(client: AccessClient, accountId: string): Promise<ErasureStatus | null>;
type LateErasureItem = {
    accountId: string;
    participant: string;
    locator: string;
};
/** Call with the live home command holding the participant's locator fence. Ids only, never personal payload. */
export declare function recordLateErasureItem(tx: CommandTransaction, input: LateErasureItem): Promise<void>;
/** Internal platform command, only after the copy's minimization or purge commits. */
export declare function resolveLateErasureItem(deps: {
    pool: Pool;
    clock?: () => Date;
}, input: LateErasureItem): Promise<import("../command/command.ts").CommandOutcome<LateErasureItem>>;
/** One durable terminal-work step; requests never drive completion. */
export declare function advanceErasureCompletion(deps: {
    pool: Pool;
    clock?: () => Date;
}, accountId: string): Promise<{
    value: boolean;
    partition: number;
    epoch: number;
    position: bigint;
    transactionId: string;
    replayed: boolean;
}>;
/** The terminal workflow survives retries and completion is independent of retained DBOS history. */
export declare const erasureWorkModule: WorkModule;
/** Commit the locator batch before the relay enqueues any workflow. */
export declare function openLocatorWork(pool: Pick<Pool, 'query'>, rows: readonly {
    workflow_id: string;
    effect: string;
}[]): Promise<void>;
export declare function completeLocatorWork(pool: Pool, workflowId: string): Promise<void>;
/** Explicit platform resolution, after the owner has handled the copy. The caller emits its command event. */
export declare function resolveLocatorWork(tx: CommandTransaction, workflowId: string): Promise<void>;
