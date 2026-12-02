import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

const HOME_COUNT = 4096;
const DELTA_LIMIT = 128;
const SNAPSHOT_BYTES = 8192;

const collect = `WITH shards AS MATERIALIZED (
  SELECT sha256(string_agg(basis,''::bytea ORDER BY shard)) AS basis,
    sha256(string_agg(uuid_send(read_lineage)||int8send(structural_revision),''::bytea ORDER BY shard)) AS history,
    sha256(
      convert_to((SELECT core.subject_retention_store_v1()||'/'||restore_generation::text
        FROM dbos.workflow_writer_fence_domain WHERE singleton),'UTF8') ||
      string_agg(uuid_send(read_lineage),''::bytea ORDER BY shard)
    ) AS lineage,
    pg_current_snapshot() AS snapshot
  FROM semantic.identity_basis_shard
  HAVING count(*)=64 AND bool_and(active_homes=64 AND pending=0)
), cuts AS MATERIALIZED (
  SELECT s.*, CASE WHEN s.lineage=$2::bytea
    AND octet_length(s.snapshot::text)<=$4::integer
    AND pg_snapshot_xmax(s.snapshot)>=pg_snapshot_xmax($1::pg_snapshot)
    AND NOT EXISTS (SELECT FROM pg_snapshot_xip(s.snapshot) running(xid)
      WHERE pg_visible_in_snapshot(running.xid,$1::pg_snapshot))
    THEN $1::pg_snapshot END AS prior
  FROM shards s
), changes AS MATERIALIZED (
  -- Order the suffix probe so a quiet cut can seek in the partial transaction index.
  SELECT changed.home,changed.revision FROM cuts cut CROSS JOIN LATERAL (
    (SELECT partition_no AS home,birth_revision::text AS revision
    FROM semantic.identity_home WHERE birth_xid>=pg_snapshot_xmax(cut.prior)
    ORDER BY birth_xid LIMIT $3::integer+1)
    UNION ALL
    SELECT changed.partition_no,changed.birth_revision::text FROM pg_snapshot_xip(cut.prior) running(xid)
    CROSS JOIN LATERAL (SELECT partition_no,birth_revision FROM semantic.identity_home WHERE birth_xid=running.xid
      OFFSET 0) changed
    LIMIT $3::integer+1
  ) changed
), mode AS MATERIALIZED (
  SELECT cuts.*, prior IS NULL OR (SELECT count(*) FROM changes)>$3::integer AS full_read FROM cuts
)
SELECT CASE WHEN octet_length(mode.snapshot::text)<=$4::integer THEN mode.snapshot::text END AS snapshot,
  mode.lineage,mode.history,mode.basis,mode.full_read,
  CASE WHEN mode.full_read THEN (SELECT jsonb_agg(jsonb_build_array(partition_no,birth_revision::text)
       ORDER BY partition_no) FROM semantic.identity_home HAVING count(*)=4096)
  ELSE (SELECT coalesce(jsonb_agg(jsonb_build_array(home,revision)),'[]'::jsonb) FROM changes) END AS homes
FROM mode`;

type Observation = {
  snapshot: string | null;
  lineage: Buffer;
  history: Buffer;
  basis: Buffer;
  full_read: boolean;
  homes: readonly [number, string][] | null;
};
type ObservedBirths = {
  snapshot: string;
  lineage: Buffer;
  vector: Buffer;
  digest: Buffer;
};

/** Each native statement owns its cut. Simultaneous callers apply deltas to the prior they supplied. */
export function createIdentityBasisObserver() {
  const observed = new WeakMap<Pool, ObservedBirths>();
  return async (pool: Pool, client: PoolClient): Promise<{ basis: string; structural: string } | null> => {
    const prior = observed.get(pool);
    const {
      rows: [row],
    } = await client.query<Observation>({
      name: 'semantic_identity_birth_basis_v3',
      text: collect,
      values: [prior?.snapshot ?? null, prior?.lineage ?? null, DELTA_LIMIT, SNAPSHOT_BYTES],
    });
    const publish = (next?: ObservedBirths) => {
      if (observed.get(pool) !== prior) return;
      if (next) observed.set(pool, next);
      else observed.delete(pool);
    };
    if (!row?.homes || !row.lineage) {
      publish();
      return null;
    }
    let vector: Buffer;
    let digest: Buffer;
    if (!row.full_read && prior && row.homes.length === 0) {
      ({ vector, digest } = prior);
    } else {
      vector = row.full_read ? Buffer.alloc(HOME_COUNT * 8) : Buffer.from(prior!.vector);
      for (const [home, revision] of row.homes) vector.writeBigInt64BE(BigInt(revision), home * 8);
      digest = createHash('sha256').update(vector).digest();
    }
    publish(row.snapshot ? { snapshot: row.snapshot, lineage: row.lineage, vector, digest } : undefined);
    const structural = createHash('sha256').update(row.lineage).update(row.history).digest();
    return {
      basis: createHash('sha256')
        .update('rezics.identity-basis.v3')
        .update(structural)
        .update(row.basis)
        .update(digest)
        .digest('hex'),
      structural: structural.toString('hex'),
    };
  };
}
