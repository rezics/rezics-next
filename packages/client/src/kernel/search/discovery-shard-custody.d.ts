import type { DiscoveryTarget } from './account-discovery.ts';
import type { DiscoveryCandidateRegistration, readDiscoveryCandidateCoverage } from './discovery-candidate-coverage.ts';
import type { OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
type ShardEvidence = Pick<NonNullable<Awaited<ReturnType<typeof readDiscoveryCandidateCoverage>>>, 'bootstrap' | 'engine_checkpoint' | 'can_replay' | 'retention_current'>;
export type CheckDiscoveryShardCheckpoint = (proof: ShardEvidence, named: DiscoveryCandidateRegistration) => boolean;
export type OpenDiscoveryShardCheckpoint = (target: DiscoveryTarget) => Promise<CheckDiscoveryShardCheckpoint>;
export declare function observeDiscoveryShardCheckpoint(search: OpenSearch, target: DiscoveryTarget): Promise<string | undefined>;
/** A stale native checkpoint can reopen only its own retained preparation. */
export declare function checkDiscoveryShardCheckpoint(target: DiscoveryTarget, proof: ShardEvidence, named: DiscoveryCandidateRegistration, observed: string | undefined): {
    current: boolean;
    repair?: PublicFilterConsumerJob;
};
export {};
