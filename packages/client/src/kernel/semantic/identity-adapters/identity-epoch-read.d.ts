import { identityRatingReviewEvidence, type IdentityMappingEvidence, type IdentityOwnerEvidence, type IdentitySourceEvidence, type IdentityPendingEvidence, type IdentityControlEvidence, type IdentityMappingRequest, type IdentityRatingControlLocator, type IdentityRatingNativeEvidence, type IdentityRatingReviewOperand, type IdentityRatingReviewResult, type IdentityRatingReviewUnavailableReason } from '../identity-core/index.ts';
import type { Pool, PoolClient } from 'pg';
import type { CommandTransaction } from '../../command/command.ts';
import type { Partition } from '../../partition/partition.ts';
import type { IdentityNativeReaders, NativeIdentityCapabilities } from '../identity-adapter-port.ts';
import type { IdentityIntent, IdentityJobRef, IdentityMapping } from './identity-epoch-contract.ts';
import { type IdentityScopeGroup, type IdentityScopeSubject } from '../identity-subject-scope-queries.ts';
export type { IdentityRatingControlLocator, IdentityRatingReviewOperand, IdentityRatingReviewResult, IdentityRatingReviewUnavailableReason, IdentityRatingNativeEvidence, };
type Queryable = Readonly<{
    query: (text: string, values?: unknown[]) => Promise<{
        rows: Record<string, unknown>[];
    }>;
}>;
export { identityRatingReviewEvidence };
/** One bounded reread on the caller's original command connection after its native home lock. */
export declare function readIdentityRatingEvidenceInTransaction(client: Queryable, input: Readonly<{
    sourceIdentities: readonly string[];
    commandHome: number;
}>): Promise<Readonly<{
    state: 'ready';
    evidence: IdentityRatingNativeEvidence;
}> | Readonly<{
    state: 'foreign-control';
}>>;
export declare const IDENTITY_RATING_REPAIR_MAX_ORIGINALS = 64;
export type IdentityRepairEvidence = Readonly<{
    state: 'empty';
}> | Readonly<{
    state: 'ready';
    requests: IdentityMappingRequest[];
    evidence: IdentityMappingEvidence;
}> | Readonly<{
    state: 'split';
    foreignHomes: readonly number[];
    local: Readonly<{
        requests: IdentityMappingRequest[];
        evidence: IdentityMappingEvidence;
    }> | null;
}>;
/** Repair evidence on the caller's locked command connection. Up to 64 originals. */
export declare function readIdentityRepairEvidenceInTransaction(client: Queryable, input: Readonly<{
    originals: readonly string[];
    commandHome: number;
}>): Promise<IdentityRepairEvidence>;
/** Pure classifier reused by the transaction participant after it has acquired the native owner fence. */
export declare function classifyIdentityRatingReviewEvidence(requestedOriginalId: string, canonicalTerminalId: string, sourceIdentities: readonly string[], sourceHomes: readonly number[], evidence: IdentityRatingNativeEvidence): IdentityRatingReviewResult;
/** The caller owns a physical pool serving all source and control homes for this read. */
export type IdentityMappingReadOptions = Readonly<{
    coLocatedHomes?: boolean;
}>;
/** The list owner has one physical read-only snapshot for these original and control homes. */
export declare function observeListIdentityMappingsInSnapshot(client: Pick<PoolClient, 'query'>, originals: readonly string[], capture?: (evidence: IdentityMappingEvidence) => void): Promise<{
    basis: string;
    mappings: IdentityMapping[];
} | {
    basis: null;
    mappings: IdentityMapping[];
}>;
/** Read the union once and return the same evidence each original group would have observed. */
export declare function observeListIdentityMappingGroupsInSnapshot(client: Pick<PoolClient, 'query'>, groups: readonly (readonly string[])[]): Promise<({
    basis: null;
    mappings: IdentityMapping[];
} | {
    basis: string;
    mappings: IdentityMapping[];
})[] | undefined>;
/** One observation for a caller that compares complete native evidence again before publication. */
export declare function observeIdentityMappingsForRecheck(pool: Pool, originals: readonly string[]): Promise<{
    basis: string;
    mappings: IdentityMapping[];
} | {
    basis: null;
    mappings: IdentityMapping[];
}>;
/** The caller owns one repeatable-read snapshot of the physical pool. Read the
 * same full native keys as ordinary mapping without opening another checkout
 * or admitting a pending job's unpublished mappings. Observed owners must have
 * been read in this same snapshot. */
export declare function readReleasedIdentityMappingsInSnapshot(client: Queryable, originals: readonly string[], observedOwners?: ReadonlyMap<number, Partition>): Promise<{
    mappings: IdentityMapping[];
    evidence: Readonly<{
        sourceOwners: readonly IdentityOwnerEvidence[];
        sourceRows: readonly IdentitySourceEvidence[];
        controlOwners: readonly IdentityOwnerEvidence[];
        pendingRows: readonly IdentityPendingEvidence[];
        currentRows: readonly IdentityControlEvidence[];
    }>;
}>;
/** The caller owns one snapshot of the physical pool that serves the source and control homes. */
export declare function readReleasedIdentityMappingPointInSnapshot(client: Pick<PoolClient, 'query'>, original: string, withDirectScope?: boolean): Promise<{
    evidence: Readonly<{
        sourceOwners: readonly IdentityOwnerEvidence[];
        sourceRows: readonly IdentitySourceEvidence[];
        controlOwners: readonly IdentityOwnerEvidence[];
        pendingRows: readonly IdentityPendingEvidence[];
        currentRows: readonly IdentityControlEvidence[];
    }>;
    mappings: IdentityMapping[];
    directScope?: {
        subjects: IdentityScopeSubject[];
        group: IdentityScopeGroup | null;
    };
}>;
/** Recheck the exact admitted job on the caller's same-Pool support snapshot. */
export declare function readIdentitySupportMappingsInSnapshot(client: Queryable, originals: readonly string[], job: IdentityJobRef, observedOwners?: ReadonlyMap<number, Partition>): Promise<IdentityMapping[]>;
type ReleasedIdentityMappingRow = {
    sources: Record<string, unknown>[];
    owners: IdentityOwnerEvidence[];
    groups: Record<string, unknown>[];
    direct_scope?: {
        subjects: IdentityScopeSubject[];
        group: IdentityScopeGroup | null;
    } | null;
};
/** Embed the same native point evidence in another read on the owner's snapshot. */
export declare function prepareReleasedIdentityScopePoint(original: string): {
    text: string;
    values: (string[] | number[])[];
    decode: (row: ReleasedIdentityMappingRow) => {
        evidence: Readonly<{
            sourceOwners: readonly IdentityOwnerEvidence[];
            sourceRows: readonly IdentitySourceEvidence[];
            controlOwners: readonly IdentityOwnerEvidence[];
            pendingRows: readonly IdentityPendingEvidence[];
            currentRows: readonly IdentityControlEvidence[];
        }>;
        mappings: IdentityMapping[];
        directScope?: {
            subjects: IdentityScopeSubject[];
            group: IdentityScopeGroup | null;
        };
    };
};
/** One keyed selection in the captured generation, independent of presentation visibility. */
export declare function selectIdentityEpochRemainder(tx: CommandTransaction, intent: IdentityIntent, input: {
    partition_no: number;
    terminal: string;
    generation: string;
}): Promise<string | null>;
/** Native structural tuple. Generation/pending remain Semantic's identity authority. */
export type HomeIdentity = Readonly<{
    partition: number;
    epoch: number;
    home: string;
    generation: bigint;
    pending: bigint;
}>;
export type IdentityBasis = Readonly<{
    digest: string;
}>;
export type BasisRead = {
    state: 'ready';
    basis: IdentityBasis;
} | {
    state: 'not_ready';
};
export declare function readIdentityHome(client: PoolClient, partition: number): Promise<HomeIdentity>;
export type IdentityBasisReadOptions = {
    deadline: number;
    freshSearch?: boolean;
};
/** Mapping, rating-review and basis readers closed over one native read capability. */
export declare function createIdentityReaders(capabilities: NativeIdentityCapabilities): IdentityNativeReaders;
export declare function readIdentityRatingReview(pool: Pool, input: Readonly<{
    requestedOriginalId: string;
    canonicalTerminalId: string;
    deadline: number;
}>): Promise<IdentityRatingReviewResult>;
export declare function readIdentityMappings(pool: Pool, originals: readonly string[], options?: IdentityMappingReadOptions): Promise<IdentityMapping[]>;
export declare function readIdentityBasis(pool: Pool, options: IdentityBasisReadOptions): Promise<BasisRead>;
/** One original through the same bounded producer and current native capability set. */
export declare function readIdentityMapping(pool: Pool, original: string): Promise<IdentityMapping>;
