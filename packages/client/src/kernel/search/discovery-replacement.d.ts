import type { Pool, PoolClient } from 'pg';
import { type DiscoveryCandidateRegistration, readDiscoveryCandidateCoverage } from './discovery-candidate-coverage.ts';
import type { DiscoveryGeneration } from './generations.ts';
import { type OpenSearch } from './opensearch.ts';
import { type CheckDiscoveryShardCheckpoint, type OpenDiscoveryShardCheckpoint } from './discovery-shard-custody.ts';
type ReplacementCopy = Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>;
type BookViewRenewal = {
    releaseHead: number;
    releaseDigest: string;
    bootstrap: string;
};
type BookViewPublicationPin = BookViewRenewal & {
    settledRegistration?: string;
    restoreReceiverReceipt?: string;
};
type BookViewWrite = 'waiting' | 'rank-writer-busy' | 'superseded' | 'current' | 'changed';
type BookViewPublishedProof = NonNullable<Awaited<ReturnType<typeof readDiscoveryCandidateCoverage>>>;
export type BookRankPublicationProof = Pick<BookViewPublishedProof, 'definition' | 'registration' | 'bootstrap' | 'release_head' | 'release_digest' | 'receiver_receipt' | 'engine_checkpoint' | 'can_replay' | 'retention_current'>;
type ReadBookRankProof = (client: PoolClient) => Promise<BookRankPublicationProof | undefined>;
export type ReserveBookRank<T> = (client: PoolClient, proof: Readonly<{
    target: ReplacementCopy;
    named: DiscoveryCandidateRegistration;
    published: BookRankPublicationProof;
}>) => Promise<T | undefined>;
type BookViewRank<T> = Readonly<{
    prepare: () => Promise<ReserveBookRank<T> | undefined>;
}> | Readonly<{
    reserve: ReserveBookRank<T>;
    reattest?: true;
    readProof?: ReadBookRankProof;
}>;
type ReplacementAttempt = {
    attempt: string;
    generation: number;
    index_uuid: string;
    incarnation: string;
    previous_generation: number;
    previous_uuid: string;
    previous_incarnation: string;
    release_head: number | null;
    release_digest: string | null;
    privacy_revision: string | null;
    registration: string | null;
    consumer: string | null;
    bootstrap: string | null;
    definition: string | null;
    enrollment_root: string | null;
    receiver_generation: string | null;
    receiver_receipt: string | null;
};
/** The older bounded publication owner uses the same Discovery alias lock. */
export declare function lockDiscoveryReplacement(client: PoolClient, prefix: string): Promise<void>;
export declare function readDiscoveryReplacement(client: PoolClient, prefix: string): Promise<ReplacementAttempt | undefined>;
export declare function requireDiscoveryReplacement(attempt: ReplacementAttempt, target: ReplacementCopy, previous: ReplacementCopy | undefined): void;
export declare function requireUnclaimedDiscoveryPublication(client: PoolClient, prefix: string): Promise<void>;
/** Report whether the Book pointer was written or confirmed under the live copy fences. */
export declare function publishDiscoveryBookView(client: PoolClient, target: ReplacementCopy, named: DiscoveryCandidateRegistration, openCheckpoint: OpenDiscoveryShardCheckpoint, pin?: BookViewPublicationPin, confirmRank?: ReserveBookRank<void>, rankOnly?: boolean, readRankProof?: ReadBookRankProof): Promise<BookViewWrite>;
/** Keep checkpoint repair and rank reservations private until publication commits. */
export declare function publishBookViewAtCheckpoint<Rank = never>(pool: Pool, search: OpenSearch, target: ReplacementCopy, named: DiscoveryCandidateRegistration, deadline: number, pin?: BookViewPublicationPin, rankRequest?: BookViewRank<Rank>): Promise<{
    published: boolean;
    changed: boolean;
    superseded: boolean;
    rankWriterBusy: boolean;
    repair: Readonly<{
        consumer: import("../semantic/public-filter-source-contract.ts").PublicFilterConsumer;
        job: string;
    }> | undefined;
    rank: Rank | undefined;
}>;
/** Reattest the same Book pointer for rank issuance without changing ordinary publication. */
export declare function reservePublishedBookRankAtCheckpoint<Rank>(pool: Pool, search: OpenSearch, target: ReplacementCopy, named: DiscoveryCandidateRegistration, deadline: number, reserve: ReserveBookRank<Rank>, readRankProof?: ReadBookRankProof): Promise<{
    published: boolean;
    changed: boolean;
    superseded: boolean;
    rankWriterBusy: boolean;
    repair: Readonly<{
        consumer: import("../semantic/public-filter-source-contract.ts").PublicFilterConsumer;
        job: string;
    }> | undefined;
    rank: Rank | undefined;
}>;
/** The caller owns the alias transaction lock. Read and retain Source evidence in this exact reservation. */
export declare function reserveDiscoveryReplacement(client: PoolClient, target: ReplacementCopy, previous: ReplacementCopy, previousAliasMatches: boolean, registration: DiscoveryCandidateRegistration | undefined): Promise<{
    readonly pending: true;
    readonly token?: never;
    readonly hasCoverage?: never;
} | {
    readonly pending: false;
    readonly token: string;
    readonly hasCoverage: boolean;
} | undefined>;
/** Keep both physical copies reserved while a fresh Home cut replaces stale owner evidence. */
export declare function currentDiscoveryReplacementCoverage(client: PoolClient, target: ReplacementCopy, attempt: ReplacementAttempt, registration: DiscoveryCandidateRegistration | undefined, phase: 'before-alias' | 'settle', checkShardCheckpoint?: CheckDiscoveryShardCheckpoint): Promise<boolean>;
export declare function completeDiscoveryReplacement(client: PoolClient, prefix: string, attempt: string): Promise<void>;
export {};
