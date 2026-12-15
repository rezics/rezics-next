import { type IndexAction, type SubjectDocument } from './document.ts';
import type { DiscoveryKey, DiscoveryRegistry, DiscoveryIndexAction } from './discovery.ts';
import type { SubjectListingSource } from './source.ts';
import { type DiscoveryTarget } from './account-discovery.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
import type { BookCandidateCoverage, DiscoveryCandidateRegistration } from './discovery-candidate-coverage.ts';
import { type DiscoveryFinalizationTrace } from './discovery-finalization-trace.ts';
import type { Pool, PoolClient } from 'pg';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers } from './discovery-api.ts';
import type { DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';
import { observedWrite } from './indices.ts';
import { type OpenSearch } from './opensearch.ts';
export { DiscoveryPopulationCutChangedError, DiscoveryProducerCoverageError } from './discovery-errors.ts';
export { discoveryCapabilityWitnesses, SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
export type { DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';
export { observedWrite };
import type { SubjectSource } from './source.ts';
export { discoveryConsumer } from './consumer-name.ts';
export { MAX_SUBJECT_GENERATIONS } from './generation-limit.ts';
export type RebuildReason = 'timeout' | 'mismatch' | 'busy' | 'running' | 'limit';
export type PartitionCount = {
    partition: number;
    indexed: number;
    source: number;
};
/** Absolute admission deadline, including time spent waiting for the supervisor. */
export type SearchTurnContext = Readonly<{
    deadline?: number;
    signal?: AbortSignal;
}>;
export type SearchTurn = ReturnType<typeof admitSearchTurn>;
/** Admission belongs to the caller, before queueing. Closing a turn never renews its deadline. */
export declare function admitSearchTurn(context?: SearchTurnContext): {
    deadline: number;
    signal: AbortSignal;
    outside: <T>(work: () => T) => T;
    check: () => void;
    call: <T>(work: () => Promise<T>) => Promise<T>;
    search(search: OpenSearch): OpenSearch;
    close(): void;
};
export declare function runSearchTurn<T>(turn: SearchTurn, work: () => Promise<T>): Promise<T>;
/** Relays own their lifetime; do not capture a maintenance deadline in their asynchronous scans. */
export declare function outsideSearchTurn<T>(work: () => T): T;
export declare function withSearchTurn<T>(context: SearchTurnContext | undefined, work: (turn: SearchTurn) => Promise<T>): Promise<T>;
/** Check native boundaries without changing the Pool identity or pretending to cancel an unsupported owner. */
export declare function searchTurnCall<T>(work: () => Promise<T>): Promise<T>;
/** Long-lived transports use the current turn only while maintenance is actually calling them. */
export declare function searchForTurn(search: OpenSearch): OpenSearch;
/** A producer may outlive this turn when installed in a relay. Resolve the context at each call. */
export declare function searchTurnMetadataProducers(producers: DiscoveryMetadataProducers, purpose?: 'population'): DiscoveryMetadataProducers;
/** Only local SQL uses a bounded client. Every native owner still receives the original Pool. */
export declare function withSearchConnection<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T>;
export declare class RebuildError extends Error {
    readonly reason: RebuildReason;
    readonly generation: number;
    readonly partitions: PartitionCount[];
    constructor(reason: RebuildReason, generation: number, partitions?: PartitionCount[]);
}
export declare function rebuildSubjects(options: {
    pool: Pool;
    search: OpenSearch;
    source: SubjectSource;
    prefix: string;
    primaryShards?: number;
    runner: {
        refresh(context?: SearchTurnContext): Promise<void>;
    };
    /** The real default worker owns identified reconciliation and alias activation. */
    publication?: 'native';
    pollMs?: number;
    rounds?: number;
    timeoutMs?: number;
}): Promise<{
    generation: number;
    previous: number | null;
}>;
export type DiscoveryCapabilityBinding = Readonly<{
    physicalTarget: string;
    uuid: string;
    incarnation: string;
    witnesses: DiscoveryCapabilityWitnesses;
}>;
export type DiscoveryGeneration = DiscoveryTarget & {
    state: string;
    kinds: string[];
    capability: DiscoveryCapabilityBinding | null;
    bookRetained?: boolean;
};
export declare function discoveryCapabilityMatches(target: DiscoveryTarget, binding: DiscoveryCapabilityBinding | null | undefined, witnesses: DiscoveryCapabilityBinding['witnesses']): boolean;
/** Used before and after native work, including final disclosure on a retained physical target. */
export declare function assertDiscoveryCapabilityBinding(pool: Pool, target: DiscoveryTarget & Partial<Pick<DiscoveryGeneration, 'capability'>>, producers: DiscoveryMetadataProducers, bookPage?: boolean): Promise<void>;
export type DiscoveryProducerRegistration = Readonly<{
    kind: string;
    owner: string;
}>;
/** Validate readiness before allocation can create a physical target or population rows. */
export declare function assertDiscoveryProducerCoverage(registrations: readonly DiscoveryProducerRegistration[], requiredKinds?: readonly string[], producerKinds?: readonly string[]): void;
/** Descending primary-key seek for the historical high water, independent of retired-row count. */
export declare const DISCOVERY_GENERATION_HIGH_WATER_SQL = "SELECT generation::text FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 ORDER BY partition_no DESC, prefix DESC, generation DESC LIMIT 1";
/** Partial live index plus overflow LIMIT; a fourth live row is corrupt evidence. */
export declare const DISCOVERY_LIVE_GENERATIONS_SQL = "SELECT prefix,generation::float8 AS generation,index_uuid AS uuid,\n    incarnation::text,state,kinds,capability,\n    CASE WHEN state='retiring' THEN search.discovery_book_view_bound(prefix,generation,index_uuid,incarnation)\n      ELSE false END AS \"bookRetained\"\n    FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 AND state <> 'retired' ORDER BY partition_no, prefix, generation LIMIT 4";
export declare function discoveryGenerations(pool: Pool, prefix: string, context?: SearchTurnContext): Promise<DiscoveryGeneration[]>;
/** Short allocation transaction registers replay before any native population observation. */
export declare function allocateDiscovery(pool: Pool, prefix: string, registry: DiscoveryRegistry, requiredKinds?: readonly string[], producerKinds?: readonly string[], context?: SearchTurnContext): Promise<void>;
export declare function discoveryAliasMatches(search: OpenSearch, target: DiscoveryTarget, mode?: 'current' | 'historical'): Promise<boolean>;
export type DiscoveryCut = {
    partition: number;
    position: string;
    revision: string;
    claim_revision: string;
    head: string;
    semantic_position: string;
    semantic_revision: string;
    semantic_claim_revision: string;
    collection_position: string | null;
    collection_epoch: number | null;
    review_position: string | null;
    realm_position: string | null;
    template_position: string | null;
};
export declare function readDiscoveryCuts(pool: Pool, prefix: string, generation: number, limit?: number): Promise<DiscoveryCut[]>;
type MaintenanceObservation = {
    positions: Partial<Record<DiscoveryMetadataKind, bigint>>;
    witnessCurrent: boolean;
    refusal?: {
        kind: DiscoveryMetadataKind;
        error: unknown;
    };
};
export declare function checkDiscoveryCutBatch(pool: Pool, chunk: readonly DiscoveryCut[], metadataProducers: DiscoveryMetadataProducers, requiredKinds: readonly string[], trace?: DiscoveryFinalizationTrace, maintenance?: ReadonlyMap<DiscoveryCut, MaintenanceObservation>): Promise<({
    state: 'retire';
    partition: number;
    kind: "collection";
} | {
    kind?: never;
    state: 'moving';
    partition: number;
} | {
    kind?: never;
    partition?: never;
    state: 'current';
} | {
    state: 'metadata';
    partition: number;
    kind: DiscoveryMetadataKind;
    changed?: {
        accountPosition: boolean;
        semanticPosition: boolean;
        accountRevision: boolean;
        claimRevision: boolean;
        semanticWitness?: boolean;
    };
} | {
    state: 'native';
    partition: number;
    changed: {
        accountPosition: boolean;
        semanticPosition: boolean;
        accountRevision: boolean;
        claimRevision: boolean;
        semanticWitness?: boolean;
    };
})[]>;
type AdvanceDiscoveryOptions = SearchTurnContext & {
    provisionBookRank?: true;
    primaryShards?: number;
    pool: Pool;
    search: OpenSearch;
    prefix: string;
    registry: DiscoveryRegistry;
    listing: SubjectListingSource;
    requiredKinds?: readonly string[];
    metadataProducers?: DiscoveryMetadataProducers;
    capabilityWitnesses?: DiscoveryCapabilityWitnesses;
    activeCoverage?: ReturnType<typeof createDiscoveryActiveCoverage>;
    enqueueShardRepair?: (job: PublicFilterConsumerJob, deadline: number) => Promise<void>;
    resolveDefaultHomeRegistration?: (target: DiscoveryTarget, registry: DiscoveryRegistry, deadline: number) => Promise<DiscoveryCandidateRegistration | undefined>;
    readBookCandidateCoverage?: (target: DiscoveryTarget, deadline: number) => Promise<BookCandidateCoverage | undefined>;
    publishBookView?: (target: DiscoveryTarget, deadline: number) => Promise<boolean>;
};
/** The runner owns one inventory proof for its active target. Certification can
 * reopen immediately, so every turn still checks the pending indexes. */
export declare function createDiscoveryActiveCoverage(pool: Pool, now?: () => number): (target: DiscoveryGeneration, kinds: readonly string[]) => Promise<boolean>;
/** One bounded maintenance step; failed external work leaves its actual frontier replayable. */
export declare function advanceDiscovery(options: AdvanceDiscoveryOptions): Promise<void | "waiting-for-replay" | "waiting-for-review-invalidation">;
/** Shared native keyed observations for publication; no census or prepared output is completeness evidence. */
export declare function nativeGenerationActions(options: {
    pool: Pool;
    search: OpenSearch;
    index: string;
    partition: number;
    ids: readonly string[];
    obligation: bigint;
    registry?: DiscoveryRegistry;
    keys?: readonly DiscoveryKey[];
}): Promise<readonly (DiscoveryIndexAction | IndexAction<SubjectDocument>)[]>;
export declare class GenerationReconciliationMismatch extends Error {
    constructor();
}
/** Search-visible keyed evidence shared by ordinary and mixed physical generations.
 * Ordinary bodies belong to the supplied native writer (including foreign fences and rating decoration);
 * native mixed producers additionally provide their exact full projection for comparison here.
 */
export declare function assertNativeGenerationActionsVisible(search: OpenSearch, index: string, actions: readonly (DiscoveryIndexAction | IndexAction<SubjectDocument>)[], wholePartition?: number): Promise<number>;
