import type { CommandTransaction } from '../command/command.ts';
import { requiredHistoryFamilies, type HistoryBarrier } from '../history/contract/index.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';

/** Both the terminal worker and the separate ACK command use this cut. The domain
 * row serializes routing changes, the account fence serializes copied-role changes.
 * Family certificates are independent of the local scan and of one another. */
export async function lockSharedHistoryProof(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  phase: 'verify' | 'pending' | 'complete',
) {
  const { accountId, accountRoute, version, at } = barrier;
  const proof = (
    await tx.query<{
      applicable: boolean;
      platform: boolean;
      current_domain: boolean;
      digest: string;
      generation: string;
      revision: string;
    }>(
      `SELECT j.applicable,d.generation=j.verify_generation AS current_domain,r.digest,d.generation,f.revision,
         to_regclass('platform_control.installation') IS NOT NULL AND
         EXISTS (SELECT FROM access.main_erasure_receiving WHERE partition_no=0) AS platform
       FROM core.preference_history_job j
       JOIN core.history_registry r ON r.singleton AND r.digest=j.registry_digest
         AND r.generation=j.registry_generation AND r.gaps='[]'::jsonb
       JOIN core.history_family_domain d ON d.singleton
       JOIN core.history_family_fence f ON f.account_route=j.account_route AND f.account_id=j.account_id
       JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active' AND p.moved_to IS NULL
       WHERE j.account_route=$1 AND j.account_id=$2 AND j.barrier_id=$2 AND j.phase=$3
         AND j.barrier_version=$4 AND j.barrier_at=$5 AND j.partition_no=$6
         AND j.scan_partition=$7 AND j.verify_partition=$7 AND j.scan_type IS NULL AND j.scan_locator IS NULL
         AND NOT EXISTS (SELECT FROM core.local_history_work WHERE job_id=j.job_id)
       FOR SHARE OF j,r,d,f,p`,
      [accountRoute, accountId, phase, version, at, partitionOf(accountRoute), PARTITIONS],
    )
  ).rows[0];
  if (!proof) return { state: 'pending', gap: 'history-root-proof-unavailable' } as const;
  if (!proof.current_domain) return { state: 'stale' } as const;
  const owners = await tx.query<{ family: string; applicable: boolean }>(
    `SELECT c.family,c.applicable FROM core.history_family_coverage c
       JOIN core.history_family_definition d ON d.family=c.family AND d.digest=c.definition_digest
     WHERE c.account_route=$1 AND c.account_id=$2 AND c.barrier_version=$3 AND c.barrier_at=$4
       AND c.domain_generation=$5 AND c.fence_revision=$6 AND d.registry_digest=$7
       AND c.phase='complete' AND c.proof_id IS NOT NULL AND c.gap IS NULL
       AND c.current_partition IS NULL AND c.partition_cursor=$8
     ORDER BY c.family LIMIT 10 FOR SHARE OF c,d`,
    [accountRoute, accountId, version, at, proof.generation, proof.revision, proof.digest, PARTITIONS - 1],
  );
  // Determine the store from the physical installation, never the caller or
  // the number of available certificates. Enrollment can change independently.
  const expected = requiredHistoryFamilies(proof.platform ? 'platform' : 'combined');
  if (
    owners.rows.length !== expected.length ||
    !expected.every((family) => owners.rows.some((row) => row.family === family)) ||
    proof.applicable !== owners.rows.some((row) => row.applicable)
  )
    return { state: 'pending', gap: 'history-family-proof-unavailable' } as const;
  const auth = await tx.query<{ closure: unknown | null }>(
    'SELECT access.lock_current_auth_receiving_closure($1,$2,$3,$4) AS closure',
    [accountRoute, accountId, version, at],
  );
  if (!auth.rows[0]?.closure) return { state: 'pending', gap: 'auth-copies-proof-unavailable' } as const;
  return { state: 'complete', outcome: proof.applicable ? 'erased' : 'none' } as const;
}
