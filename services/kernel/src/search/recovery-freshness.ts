import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import { freshnessAt, type Freshness } from './freshness.ts';
import freshness from './freshness.sql';
import { recordRecoveryCut } from './recovery-cut.ts';

// Keep the public observation and its evidence on the same committed SQL snapshot.
// Each stream has at most 64 groups. Pending heads replace folded heads in the native reader.
const native = freshness['~standard'].query;
const statement = `
  SELECT f.now, f.behind, f.oldest, CASE WHEN f.behind = 0 THEN (
    SELECT encode(sha256(convert_to(jsonb_build_array(
      $1::text, p.physical_target, p.job, p.native_incarnation, p.binding, a.head, a.digest, r.revision,
      (SELECT jsonb_agg(jsonb_build_array(g.consumer, g.shard, g.positions) ORDER BY g.consumer, g.shard)
       FROM search.freshness_groups g WHERE g.consumer IN ('', $1::text)),
      (SELECT jsonb_agg(jsonb_build_array(h.shard, h.positions) ORDER BY h.shard)
       FROM search.freshness_positions h WHERE h.consumer = '' AND h.pending)
    )::text, 'UTF8')), 'hex')
    FROM search.generation_publication p CROSS JOIN search.freshness_observation_reset r
    JOIN semantic.public_filter_read_definition d ON d.partition_no=p.partition_no
      AND d.read_definition=(p.binding->>'readDefinition')::uuid
    JOIN LATERAL (SELECT head, digest FROM semantic.definition_activation
                  WHERE route=0 ORDER BY head DESC LIMIT 1) a ON a.digest=d.release_digest
    WHERE NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE g.partition_no=p.partition_no
      AND g.physical_target=p.physical_target AND g.publication_fence IS NOT NULL)
      AND p.partition_no=0 AND p.physical_target=$3 AND p.family='subjects'
      AND p.phase='active' AND p.fence IS NULL AND r.singleton
  ) END AS digest
  FROM (${native.text.trimEnd().replace(/;$/, '')}) f`;

export async function readRecoveryFreshness(
  pool: Pool,
  consumer: string,
  target: string,
  deadline: number,
): Promise<Freshness> {
  return withBoundedReadConnection(pool, deadline, async (client) => {
    const {
      rows: [row],
    } = await client.query<{ now: Date; behind: number; oldest: Date | null; digest: string | null }>({
      name: 'search_empty_recovery_frontier_v2',
      text: statement,
      values: [...native.encode({ consumer, sparse_limit: 0 }), target],
    });
    if (!row) throw new Error('Incomplete Search recovery freshness');
    const current = freshnessAt(row.now, row.behind, row.oldest);
    if (row.digest && !row.behind)
      recordRecoveryCut(current, { owner: pool, asOf: current.asOf.toISOString(), digest: row.digest });
    return current;
  });
}
