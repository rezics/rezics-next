import type { PublicFilterConsumer } from '../semantic/public-filter-source-contract.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import type { DiscoveryCandidateRegistration, readDiscoveryCandidateCoverage } from './discovery-candidate-coverage.ts';
import { discoveryIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import { decode } from './public-filter-codec.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
import { readRepairWinnerCheckpointDigest } from './public-filter-repair-checkpoint.ts';

type ShardEvidence = Pick<
  NonNullable<Awaited<ReturnType<typeof readDiscoveryCandidateCoverage>>>,
  'bootstrap' | 'engine_checkpoint' | 'can_replay' | 'retention_current'
>;
export type CheckDiscoveryShardCheckpoint = (proof: ShardEvidence, named: DiscoveryCandidateRegistration) => boolean;
export type OpenDiscoveryShardCheckpoint = (target: DiscoveryTarget) => Promise<CheckDiscoveryShardCheckpoint>;

export async function observeDiscoveryShardCheckpoint(search: OpenSearch, target: DiscoveryTarget) {
  try {
    return await readRepairWinnerCheckpointDigest(
      search,
      discoveryIndexName(target.prefix, target.generation),
      target.uuid,
    );
  } catch {
    // An unavailable Engine observation can neither establish staleness nor authorize publication.
    return undefined;
  }
}

/** A stale native checkpoint can reopen only its own retained preparation. */
export function checkDiscoveryShardCheckpoint(
  target: DiscoveryTarget,
  proof: ShardEvidence,
  named: DiscoveryCandidateRegistration,
  observed: string | undefined,
): { current: boolean; repair?: PublicFilterConsumerJob } {
  if (!observed) return { current: false };
  if (observed === proof.engine_checkpoint && proof.retention_current) return { current: true };
  const index = discoveryIndexName(target.prefix, target.generation);
  if (!proof.can_replay) return { current: false };
  const consumer = decode<PublicFilterConsumer>(named.consumer);
  if (
    consumer.physicalTarget !== index ||
    consumer.incarnation !== target.uuid ||
    consumer.readDefinition !== named.definition
  )
    return { current: false };
  return {
    current: false,
    repair: { consumer, job: `0:bootstrap:${encodeURIComponent(`0:${proof.bootstrap}`)}` },
  };
}
