import { memoizedValue } from '../memoized.ts';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { PARTITIONS } from '../route/route.ts';
import { discoveryConsumer } from './consumer-name.ts';
import { tryLockDiscoveryPhysicalWriter } from './discovery-physical-admission.ts';
import { observeDiscoveryRankPrimary, rankRestoreLineage, settledRankErasureHistory } from './discovery-rank-birth.ts';
import { SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
import type { DiscoveryGeneration } from './discovery-capability.ts';
import { discoveryIndexName } from './indices.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';

function rankReadiness() {
  return memoizedValue(rankReadiness, () => {
    const owners = ['accounts', 'semantic', ...SECOND_SCOPE_PUBLIC_METADATA_KINDS];
    const birth = `FROM search.discovery_rank_birth b
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
    (b.partition_no,b.prefix,b.generation,b.index_uuid,b.allocation)
  JOIN search.book_rank_admission a ON a.singleton AND a.birth_tracking AND a.erasure_revision=b.erasure_revision
  JOIN dbos.workflow_writer_fence_domain d ON d.singleton AND b.lineage=${rankRestoreLineage}
  WHERE (b.prefix,b.generation,b.index_uuid,b.allocation)=($1,$2,$3,$4::uuid)
    AND b.population_finalized AND b.ready_witness IS NULL
    AND g.state IN ('ready','active','retiring') AND g.capability=$5::jsonb`;
    return { owners, birth };
  });
}

const readyGeneration = `UPDATE search.discovery_generation SET state='ready'
  WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND index_uuid=$3 AND incarnation=$4::uuid
    AND state IN ('reconciling','ready')`;

/** Called only after the ordinary finalizer checks every native owner. */
export async function recordDiscoveryPopulationReady(
  client: Pick<PoolClient, 'query'>,
  target: DiscoveryGeneration,
  recordRank: boolean,
): Promise<boolean> {
  const values = [target.prefix, target.generation, target.uuid, target.incarnation];
  const result = recordRank
    ? await client.query<{ rankPending: boolean }>(
        `WITH ready AS (
           ${readyGeneration} RETURNING partition_no,prefix,generation,index_uuid,incarnation,capability
         ), marked AS (
           UPDATE search.discovery_rank_birth b SET population_finalized=true FROM ready g
           WHERE (b.partition_no,b.prefix,b.generation,b.index_uuid,b.allocation)=
             (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
             AND g.capability=$5::jsonb AND b.primary_witness IS NOT NULL AND NOT b.population_finalized
           RETURNING b.attempt
         )
         SELECT EXISTS (SELECT FROM marked) AS "rankPending" FROM ready`,
        [...values, JSON.stringify(target.capability)],
      )
    : await client.query<{ rankPending: false }>(`${readyGeneration} RETURNING false AS "rankPending"`, values);
  if (result.rowCount !== 1) throw new SearchUnavailableError('Discovery activation target changed');
  return result.rows[0]?.rankPending === true;
}

/** Recheck the exact scorer after population; safe to retry on the serving allocation. */
export async function advanceDiscoveryRankReadiness(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryGeneration,
  deadline: number,
): Promise<boolean> {
  const { owners, birth } = rankReadiness();
  const deadlineError = () => new SearchUnavailableError();
  const values = [target.prefix, target.generation, target.uuid, target.incarnation, JSON.stringify(target.capability)];
  try {
    const attempt = await withBoundedReadConnection(
      pool,
      Math.min(deadline, Date.now() + 500),
      async (client) =>
        (
          await client.query<{ attempt: string; history: string }>(
            `SELECT b.attempt,b.primary_witness->>'history' AS history ${birth}`,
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
              SELECT b.attempt ${birth} AND b.attempt=$6::uuid
              AND b.primary_witness->>'history'=$7::jsonb->>'history'
              AND ${settledRankErasureHistory}
              AND NOT search.discovery_replacement_physical_pending($1,$2,$8)
              AND (
                SELECT count(*) FROM core.partition h
                JOIN core.consumer_checkpoint c ON (c.partition_no,c.consumer)=(h.partition_no,$9)
                WHERE h.partition_no BETWEEN 0 AND ${PARTITIONS - 1} AND h.write_state='active'
                  AND c.position=h.position AND (c.epoch=h.epoch OR (c.epoch IS NULL AND h.position=0))
              )=${PARTITIONS}
              AND (
                SELECT count(*) FROM search.discovery_population p
                WHERE (p.prefix,p.generation)=($1,$2) AND p.owner=ANY($10::text[])
                  AND p.complete AND p.certified AND p.reconcile_position IS NOT NULL
                  AND (p.owner IN ('accounts','semantic') OR p.native_complete)
              )=${PARTITIONS * owners.length}
              FOR SHARE OF a,d,g SKIP LOCKED
            ), recorded AS (
              UPDATE search.discovery_rank_birth b SET ready_witness=$7
              FROM proof WHERE b.attempt=proof.attempt AND b.population_finalized AND b.ready_witness IS NULL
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
