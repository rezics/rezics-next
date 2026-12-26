import type { Pool } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
import type { WorkAllowance } from '../library/contract/work-dimensions.ts';
import type { NativeSourceFrontier, NativeSourceIdentity } from '../library/native-source-custody.ts';
import type { IdentityJobRef, IdentityNativeReceipt } from './identity-adapters/identity-epoch-contract.ts';
export type PendingLibrarySourceLocator = Readonly<{
    job: IdentityJobRef;
    sourceIdentity: NativeSourceIdentity;
    scope: string;
    key: string;
    registration: string;
    captureId: string;
}>;
export type PendingLibraryMappingInput = Readonly<{
    home: number;
    terminal: string;
    generation: string;
    version: string;
    ownerEpoch: number;
}>;
declare const pendingSourceClaim: unique symbol;
/** Released cross-home evidence for a private planner seed. The Source owner must hold it again before writing. */
export type PendingLibrarySourceClaim = Readonly<{
    [pendingSourceClaim]: true;
}>;
export declare function readPendingLibrarySourceClaim(pool: Pool, input: PendingLibrarySourceLocator & Readonly<{
    attempt: IdentityNativeReceipt;
    allowance: WorkAllowance;
    deadline: number;
}>): Promise<{
    claim: Readonly<{
        [pendingSourceClaim]: true;
    }> | null;
    work: import("../library/access-capabilities.ts").WorkReceipt;
}>;
export declare function pendingLibraryMappingInputs(pool: Pool, claim: PendingLibrarySourceClaim, input: PendingLibrarySourceLocator & {
    deadline: number;
}): {
    scopeDigest: string;
    inputs: readonly Readonly<{
        home: number;
        terminal: string;
        generation: string;
        version: string;
        ownerEpoch: number;
    }>[];
} | null;
export declare function recheckPendingLibrarySourceClaim(pool: Pool, claim: PendingLibrarySourceClaim, input: PendingLibrarySourceLocator & {
    deadline: number;
}): Promise<boolean>;
export declare function recheckPendingLibrarySourceWithWork(pool: Pool, claim: PendingLibrarySourceClaim, input: PendingLibrarySourceLocator & {
    deadline: number;
    allowance: WorkAllowance;
}): Promise<{
    current: boolean;
    work: import("../library/access-capabilities.ts").WorkReceipt;
}>;
export declare function retainPendingLibrarySourceClaim(tx: CommandTransaction, claim: PendingLibrarySourceClaim, input: PendingLibrarySourceLocator & {
    deadline: number;
    basis: {
        frontier: NativeSourceFrontier;
        collectionFence: string;
        accountFence: string;
    };
    canRetain: boolean;
}): Promise<{
    status: 'retained' | 'unavailable';
} | {
    status: 'current';
    transaction_id: string;
    scope_digest: string;
    writer_fence: unknown;
}>;
export {};
