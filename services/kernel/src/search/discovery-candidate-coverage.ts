import type { PoolClient } from 'pg';
import candidateCoverage from './discovery-candidate-coverage.sql';
import type { DiscoveryGeneration } from './generations.ts';

/** A point observation of the named candidate's original preparation, not an activation fence. */
export async function readDiscoveryCandidateCoverage(
  client: Pick<PoolClient, 'query'>,
  target: Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>,
  bootstrap: string,
) {
  if (!target.uuid) return;
  const proof = await client.query<{
    registration: string;
    bootstrap: string;
    definition: string;
    release_digest: string;
    enrollment_root: string;
    receiver_generation: string;
  }>(candidateCoverage.sql, [target.prefix, target.generation, target.uuid, target.incarnation, bootstrap]);
  return proof.rows[0];
}
