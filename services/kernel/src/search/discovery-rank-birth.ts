import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import {
  completePhysicalShards,
  physicalPitStatsQuery,
  physicalPitWitness,
  type PhysicalPitStats,
} from './physical-pit.ts';

type Allocation = Readonly<{ prefix: string; generation: number; incarnation: string }>;
type BirthIntent = Readonly<{ attempt: string }>;

export const settledRankErasureHistory = `NOT EXISTS (SELECT FROM access.erasure WHERE completed_at IS NULL)
  AND NOT EXISTS (SELECT FROM access.erasure_late_item WHERE resolved_at IS NULL)
  AND NOT EXISTS (
    SELECT FROM access.erasure_acknowledgement a
    WHERE a.retained<>'[]'::jsonb AND EXISTS (
      SELECT FROM jsonb_array_elements(a.retained) item WHERE NOT (a.resolutions ? (item->>'store'))
    )
  )`;
export const rankRestoreLineage = `core.subject_retention_store_v1()||'/'||d.restore_generation::text`;

/** Commit the owner cut and attempt before the engine receives its create request. */
export async function prepareDiscoveryRankBirth(
  pool: Pool,
  target: Allocation,
  deadline: number,
): Promise<BirthIntent | undefined> {
  try {
    return await withBoundedCommandConnection(
      pool,
      Math.min(deadline, Date.now() + 500),
      async (client) => {
        await client.query('BEGIN');
        try {
          const intent = await openBirthIntent(client, target);
          if ((await client.query('COMMIT')).command !== 'COMMIT') throw new SearchUnavailableError();
          return intent;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      },
      { deadlineError: () => new SearchUnavailableError() },
    );
  } catch (error) {
    if (
      error instanceof SearchUnavailableError ||
      (error && typeof error === 'object' && 'code' in error && error.code === '55P03')
    )
      return;
    throw error;
  }
}

async function openBirthIntent(client: PoolClient, target: Allocation): Promise<BirthIntent | undefined> {
  const {
    rows: [admission],
  } = await client.query<{ birth_tracking: boolean }>(
    'SELECT birth_tracking FROM search.book_rank_admission WHERE singleton AND erasure_revision>0',
  );
  if (!admission) return;
  if (!admission.birth_tracking) {
    // The first opt-in must order even old transactions that skipped the singleton update.
    await client.query('LOCK TABLE access.erasure, access.erasure_late_item IN SHARE MODE NOWAIT');
    await client.query(
      `UPDATE search.book_rank_admission SET birth_tracking=true
       WHERE singleton AND NOT birth_tracking AND erasure_revision>0 AND ${settledRankErasureHistory}`,
    );
  }
  const leader = await client.query(
    `SELECT 1 FROM search.book_rank_admission a JOIN dbos.workflow_writer_fence_domain d ON d.singleton
     WHERE a.singleton AND a.birth_tracking FOR SHARE OF a,d NOWAIT`,
  );
  if (!leader.rowCount) return;
  const values = [target.prefix, target.generation, target.incarnation];
  // Read the settled owner state after acquiring the cutoff lock.
  await client.query(
    `WITH cut AS MATERIALIZED (
       SELECT a.erasure_revision,${rankRestoreLineage} AS lineage FROM search.book_rank_admission a
       JOIN dbos.workflow_writer_fence_domain d ON d.singleton
       WHERE a.singleton AND a.birth_tracking AND ${settledRankErasureHistory}
     )
     INSERT INTO search.discovery_rank_birth(prefix,generation,allocation,attempt,erasure_revision,lineage)
     SELECT g.prefix,g.generation,g.incarnation,$4,c.erasure_revision,c.lineage
     FROM search.discovery_generation g CROSS JOIN cut c
     WHERE (g.partition_no,g.prefix,g.generation,g.incarnation,g.state)=(0,$1,$2,$3,'allocated')
       AND g.index_uuid IS NULL
     ON CONFLICT (prefix,generation) DO NOTHING`,
    [...values, randomUUID()],
  );
  // An older attempt is only recoverable against its own unchanged cut.
  return (
    await client.query<BirthIntent>(
      `SELECT b.attempt FROM search.discovery_rank_birth b
     JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.incarnation)=(0,b.prefix,b.generation,b.allocation)
       AND g.state='allocated' AND g.index_uuid IS NULL
     JOIN search.book_rank_admission a ON a.singleton AND a.erasure_revision=b.erasure_revision
     JOIN dbos.workflow_writer_fence_domain d ON d.singleton AND b.lineage=${rankRestoreLineage}
     WHERE (b.prefix,b.generation,b.allocation)=($1,$2,$3) AND b.index_uuid IS NULL`,
      values,
    )
  ).rows[0];
}

type BirthShard = PhysicalPitStats['indices'][string]['shards'][string][number] & {
  docs?: { count?: number; deleted?: number };
  retention_leases?: { primary_term?: number };
};
type BirthStats = Omit<PhysicalPitStats, 'indices'> & {
  indices: Record<string, { uuid: string; shards: Record<string, BirthShard[]> }>;
};
type RankPrimary = Readonly<{ history: string; node: string; term: number; sequence: number; digest: string }>;
const nativeIdentity = /^[A-Za-z0-9_-]{1,128}$/;

/** A write followed by deletion can have zero live documents and still cannot establish birth. */
export async function observeDiscoveryRankPrimary(
  search: OpenSearch,
  index: string,
  indexUuid: string,
  empty?: true,
): Promise<RankPrimary | undefined> {
  try {
    const { status, body } = await search.request<BirthStats>('GET', `/${index}/_stats/docs`, undefined, {
      timeoutMs: 500,
      query: {
        ...physicalPitStatsQuery,
        filter_path:
          physicalPitStatsQuery.filter_path +
          ',indices.*.shards.*.docs,indices.*.shards.*.retention_leases.primary_term',
      },
    });
    const shards = body.indices?.[index]?.shards;
    const copies = shards?.['0'];
    const copy = copies?.[0];
    const term = copy?.retention_leases?.primary_term;
    const history = copy?.commit?.user_data?.history_uuid;
    const node = copy?.routing?.node;
    const sequence = copy?.seq_no?.max_seq_no;
    if (
      status !== 200 ||
      !shards ||
      Object.keys(shards).length !== 1 ||
      !completePhysicalShards(body._shards) ||
      body._shards.total !== 1 ||
      !Array.isArray(copies) ||
      copies.length !== 1 ||
      typeof history !== 'string' ||
      !nativeIdentity.test(history) ||
      typeof node !== 'string' ||
      !nativeIdentity.test(node) ||
      copy?.routing?.primary !== true ||
      copy.routing.relocating_node !== null ||
      typeof sequence !== 'number' ||
      !Number.isSafeInteger(sequence) ||
      sequence < -1 ||
      (empty && (sequence !== -1 || copy.docs?.count !== 0 || copy.docs.deleted !== 0)) ||
      typeof term !== 'number' ||
      !Number.isSafeInteger(term) ||
      term < 1
    )
      return;
    const native = physicalPitWitness(body, index, indexUuid);
    if (native)
      return {
        history,
        node,
        term,
        sequence,
        digest: createHash('sha256')
          .update(JSON.stringify([native, term]))
          .digest('hex'),
      };
  } catch {
    return;
  }
}

export function observeEmptyDiscoveryPrimary(search: OpenSearch, index: string, indexUuid: string) {
  return observeDiscoveryRankPrimary(search, index, indexUuid, true);
}

export const advanceDiscoveryAllocation = `UPDATE search.discovery_generation
  SET index_uuid=$3,capability=$4::jsonb,state='populating'
  WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='allocated' AND incarnation=$5::uuid AND index_uuid IS NULL`;

/** A lost allocator race cannot attach evidence to another worker's populated copy. */
export const advanceDiscoveryAllocationWithBirth = `WITH admitted AS (
  ${advanceDiscoveryAllocation} RETURNING prefix,generation,incarnation,index_uuid
), current_cut AS MATERIALIZED (
  SELECT a.erasure_revision,${rankRestoreLineage} AS lineage FROM search.book_rank_admission a
  JOIN dbos.workflow_writer_fence_domain d ON d.singleton
  WHERE a.singleton AND a.birth_tracking AND ${settledRankErasureHistory} FOR SHARE OF a,d SKIP LOCKED
)
UPDATE search.discovery_rank_birth b SET index_uuid=g.index_uuid,primary_witness=$7
FROM admitted g CROSS JOIN current_cut cut
WHERE (b.prefix,b.generation,b.allocation,b.attempt,b.erasure_revision,b.lineage)=
  (g.prefix,g.generation,g.incarnation,$6::uuid,cut.erasure_revision,cut.lineage) AND b.index_uuid IS NULL`;
