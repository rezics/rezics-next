import type { Pool } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { PARTITIONS } from '../route/route.ts';
import { discoveryConsumer } from './consumer-name.ts';
import { tryLockDiscoveryPhysicalWriter } from './discovery-physical-admission.ts';
import { observeDiscoveryRankPrimary, rankRestoreLineage, settledRankErasureHistory } from './discovery-rank-birth.ts';
import { SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
import type { DiscoveryGeneration } from './generations.ts';
import { discoveryIndexName } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';

const owners = ['accounts', 'semantic', ...SECOND_SCOPE_PUBLIC_METADATA_KINDS];
const birth = `FROM search.discovery_rank_birth b
  JOIN search.book_rank_admission a ON a.singleton AND a.birth_tracking AND a.erasure_revision=b.erasure_revision
  JOIN dbos.workflow_writer_fence_domain d ON d.singleton AND b.lineage=${rankRestoreLineage}
  WHERE (b.prefix,b.generation,b.index_uuid,b.allocation)=($1,$2,$3,$4::uuid)`;

/** Optional side effect of the ordinary all-owner ready decision. */
export async function advanceDiscoveryRankReadiness(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryGeneration,
  deadline: number,
): Promise<boolean> {
  const deadlineError = () => new SearchUnavailableError();
  const values = [target.prefix, target.generation, target.uuid, target.incarnation];
  try {
    const attempt = await withBoundedReadConnection(
      pool,
      Math.min(deadline, Date.now() + 500),
      async (client) =>
        (
          await client.query<{ attempt: string; history: string }>(
            `SELECT b.attempt,b.primary_witness->>'history' AS history ${birth}
             AND b.primary_witness IS NOT NULL AND b.ready_witness IS NULL`,
            values,
          )
        ).rows[0],
      { deadlineError },
    );
    if (!attempt) return false;
    const index = discoveryIndexName(target.prefix, target.generation);
    const primary = await observeDiscoveryRankPrimary(search, index, target.uuid);
    if (!primary || primary.history !== attempt.history) return false;
    return await withBoundedCommandConnection(
      pool,
      Math.min(deadline, Date.now() + 500),
      async (client) => {
        await client.query('BEGIN');
        try {
          if (!(await tryLockDiscoveryPhysicalWriter(client, index))) {
            await client.query('ROLLBACK');
            return false;
          }
          const result = await client.query<{ advanced: boolean }>(
            `WITH proof AS MATERIALIZED (
              SELECT b.attempt ${birth} AND b.attempt=$5::uuid AND b.ready_witness IS NULL
              AND b.primary_witness->>'history'=$6::jsonb->>'history'
              AND ${settledRankErasureHistory}
              AND NOT search.discovery_replacement_physical_pending($1,$2,$7)
              AND (
                SELECT count(*) FROM core.partition h
                JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(h.partition_no,$8)
                WHERE h.partition_no BETWEEN 0 AND ${PARTITIONS - 1} AND h.write_state='active'
                  AND c.position=h.position AND (c.epoch=h.epoch OR (c.epoch IS NULL AND h.position=0))
              )=${PARTITIONS}
              AND (
                SELECT count(*) FROM search.discovery_population p
                WHERE (p.prefix,p.generation)=($1,$2) AND p.owner=ANY($9::text[])
                  AND p.complete AND p.certified AND p.reconcile_position IS NOT NULL
                  AND (p.owner IN ('accounts','semantic') OR p.native_complete)
              )=${PARTITIONS * owners.length}
              FOR SHARE OF a,d SKIP LOCKED
            ), admitted AS (
              UPDATE search.discovery_generation SET state='ready'
              FROM proof WHERE partition_no=0 AND prefix=$1 AND generation=$2
                AND (index_uuid,incarnation,capability)=($3,$4::uuid,$10::jsonb) AND state IN ('reconciling','ready')
              RETURNING proof.attempt
            ), recorded AS (
              UPDATE search.discovery_rank_birth b SET ready_witness=$6
              FROM admitted WHERE b.attempt=admitted.attempt AND b.ready_witness IS NULL
              RETURNING b.attempt
            )
            SELECT EXISTS (SELECT FROM recorded) AS advanced`,
            [
              ...values,
              attempt.attempt,
              JSON.stringify(primary),
              index,
              discoveryConsumer(target.prefix, target.generation),
              owners,
              JSON.stringify(target.capability),
            ],
          );
          if ((await client.query('COMMIT')).command !== 'COMMIT') throw deadlineError();
          return result.rows[0]?.advanced === true;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      },
      { deadlineError },
    );
  } catch (error) {
    if (error instanceof SearchUnavailableError) return false;
    throw error;
  }
}
