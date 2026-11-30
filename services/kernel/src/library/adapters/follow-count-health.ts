import type { PoolClient } from 'pg';
import { withBoundedCommandConnection } from '../../database/pool.ts';
import { coverInitializedFollowCountHomes } from './follow-count-bootstrap.ts';
import { countTransaction, workStepDeadline, type CountRuntime } from './follow-count-runtime.ts';
import { FollowCountUnavailableError } from '../contract/index.ts';
export {
  requireFollowCountHealth,
  readFollowCountHealthObservation,
  type FollowCountHealthObservation,
} from './follow-count-observation.ts';

type Connection = Pick<PoolClient, 'query'>;
const FIRST_LEAF = 273;
const FANOUT = 16;
// The sweep observes every ten seconds. Keep a durable heartbeat well within the 295-second read horizon.
const HEALTH_HEARTBEAT_SECONDS = 30;

const homeSample = `SELECT p.partition_no, p.opened, clock_timestamp() AS sampled_at,
  p.source_complete AND p.target_kind=3 AND c.write_state='active'
  AND NOT EXISTS(SELECT 1 FROM library.follow_count_owner o
    WHERE o.partition_no=p.partition_no AND NOT o.bootstrap_complete
    ORDER BY o.route,o.account_id LIMIT 1) AS covered,
  LEAST((SELECT pending_since FROM library.follow_count_source s
    WHERE s.partition_no=p.partition_no AND pending_since IS NOT NULL
    ORDER BY pending_since,route,account_id,target_type,target_id LIMIT 1),
  (SELECT oldest_pending_at FROM library.follow_count_account_work
    WHERE (route >> 4)=p.partition_no ORDER BY oldest_pending_at,route,account_id LIMIT 1),
  (SELECT oldest_pending_at FROM library.follow_count_terminal_source t
    WHERE t.partition_no=p.partition_no AND NOT local_complete
    ORDER BY oldest_pending_at,account_id LIMIT 1)) AS oldest_pending_at
FROM library.follow_count_partition p JOIN core.partition c USING(partition_no)
WHERE p.partition_no=ANY($1::integer[])`;

const healthySample = `s.opened AND s.covered AND s.oldest_pending_at IS NULL
  AND h.ready AND h.sampled_at IS NOT NULL AND h.oldest_pending_at IS NULL`;

function completeParentNodes(partitions: readonly number[]): number[] {
  const children = new Set(partitions);
  const parents = new Set(partitions.map((home) => Math.floor((FIRST_LEAF + home - 1) / FANOUT)));
  return children.size === partitions.length && children.size === parents.size * FANOUT ? [...parents] : [];
}

/** A fully sampled, healthy subtree needs one durable heartbeat for its sixteen homes. */
async function refreshQuietParents(tx: Connection, partitions: number[], parents: number[]) {
  await lockHealthNodes(tx, parents);
  const { rows } = await tx.query<{ node: number; changed: boolean }>(
    `WITH sample AS MATERIALIZED (${homeSample}), verified AS MATERIALIZED (
       SELECT parent.node, min(s.sampled_at) AS sampled_at
       FROM sample s JOIN library.follow_count_health h ON h.node=s.partition_no+$2
       JOIN library.follow_count_health parent ON parent.node=(h.node-1)/$3
       WHERE parent.ready AND parent.members=$3 AND parent.oldest_pending_at IS NULL
       GROUP BY parent.node HAVING count(*)=$3 AND bool_and(${healthySample})
     ), updated AS (
       UPDATE library.follow_count_health p SET sampled_at=v.sampled_at FROM verified v
       WHERE v.node=p.node AND (p.sampled_at IS NULL OR p.sampled_at<=v.sampled_at-$4*interval '1 second')
       RETURNING p.node
     )
     SELECT v.node,u.node IS NOT NULL AS changed FROM verified v LEFT JOIN updated u USING(node)`,
    [partitions, FIRST_LEAF, FANOUT, HEALTH_HEARTBEAT_SECONDS],
  );
  if (rows.length !== parents.length) return false;
  await reduceAncestors(
    tx,
    rows.filter(({ changed }) => changed).map(({ node }) => node),
  );
  return true;
}

/** A scheduled page shares a checkout and reduces each affected ancestor once.
 * Each home still has its own native fence, coverage, and indexed pending probes. */
export async function sampleFollowCountHealthPage(deps: Pick<CountRuntime, 'pool'>, partitions: number[]) {
  return withBoundedCommandConnection(deps.pool, workStepDeadline(), async (tx) => {
    // One committed snapshot can prove that a page owes neither maintenance nor a
    // heartbeat. It publishes nothing, so foreground writers need no tuple locks here.
    const parents = completeParentNodes(partitions);
    const quiet = await tx.query<{ homes: number; fresh: number }>(
      `WITH sample AS MATERIALIZED (${homeSample})
       SELECT count(*)::int AS homes, count(*) FILTER (WHERE
         greatest(h.sampled_at, CASE WHEN $5::boolean AND parent.ready AND parent.members=$4 THEN parent.sampled_at END)
           > s.sampled_at - $3 * interval '1 second')::int AS fresh
       FROM sample s JOIN library.follow_count_health h ON h.node=s.partition_no+$2
       JOIN library.follow_count_health parent ON parent.node=(h.node-1)/$4
       WHERE ${healthySample}`,
      [partitions, FIRST_LEAF, HEALTH_HEARTBEAT_SECONDS, FANOUT, parents.length > 0],
    );
    if (quiet.rows[0]?.fresh === partitions.length) return [];
    if (parents.length && quiet.rows[0]?.homes === partitions.length) {
      await tx.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      try {
        if (await refreshQuietParents(tx, partitions, parents)) {
          await tx.query('COMMIT');
          return [];
        }
      } catch (error) {
        await tx.query('ROLLBACK').catch(() => {});
        throw error;
      }
      // Release the parent locks before the ordinary leaf-first update.
      await tx.query('ROLLBACK');
    }
    await tx.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const { rows } = await tx.query<{ partition_no: number }>(
        `SELECT p.partition_no FROM library.follow_count_partition p
         JOIN core.partition c USING(partition_no)
         WHERE p.partition_no=ANY($1::integer[]) AND c.write_state='active'
         ORDER BY p.partition_no FOR SHARE OF c FOR NO KEY UPDATE OF p`,
        [partitions],
      );
      const active = rows.map(({ partition_no }) => partition_no);
      await coverInitializedFollowCountHomes(tx, active);
      const pending = await sampleAndReduce(tx, active);
      await tx.query('COMMIT');
      return [...pending, ...partitions.filter((partition) => !active.includes(partition))];
    } catch (cause) {
      await tx.query('ROLLBACK').catch(() => {});
      throw cause;
    }
  });
}

export async function sampleFollowCountHealth(deps: CountRuntime, partition: number) {
  await countTransaction(deps, partition * 16, 'library.follow-count.sample', async (tx) => {
    const row = await tx.query(
      'SELECT partition_no FROM library.follow_count_partition WHERE partition_no=$1 FOR NO KEY UPDATE',
      [partition],
    );
    if (!row.rowCount) throw new FollowCountUnavailableError('Missing source partition topology');
    await sampleAndReduce(tx, [partition]);
  });
}

async function sampleAndReduce(tx: Connection, partitions: number[]) {
  if (!partitions.length) return [];
  const { rows } = await tx.query<{ partition_no: number; pending: boolean; changed: boolean }>(
    `WITH sample AS MATERIALIZED (
       ${homeSample}
     ), opened AS (
       UPDATE library.follow_count_partition p SET opened=true
       FROM sample s WHERE p.partition_no=s.partition_no AND NOT s.opened
         AND s.covered AND s.oldest_pending_at IS NULL
     ), observation AS (
       SELECT partition_no, sampled_at, oldest_pending_at,
              covered AND (opened OR oldest_pending_at IS NULL) AS ready FROM sample
     ), updated AS (
       UPDATE library.follow_count_health h
       SET sampled_at=s.sampled_at, oldest_pending_at=s.oldest_pending_at, ready=s.ready
       FROM observation s WHERE h.node=s.partition_no+$2
         AND (h.sampled_at IS NULL OR h.sampled_at <= s.sampled_at - $3 * interval '1 second'
              OR (h.ready,h.oldest_pending_at) IS DISTINCT FROM (s.ready,s.oldest_pending_at))
       RETURNING h.node-$2 AS partition_no
     )
     SELECT s.partition_no, NOT s.ready OR s.oldest_pending_at IS NOT NULL AS pending,
            u.partition_no IS NOT NULL AS changed
     FROM observation s LEFT JOIN updated u USING (partition_no) ORDER BY s.partition_no`,
    [partitions, FIRST_LEAF, HEALTH_HEARTBEAT_SECONDS],
  );
  await reduceAncestors(
    tx,
    rows.filter(({ changed }) => changed).map(({ partition_no }) => FIRST_LEAF + partition_no),
  );
  return rows.filter(({ pending }) => pending).map(({ partition_no }) => partition_no);
}

async function lockHealthNodes(tx: Connection, nodes: number[]) {
  await tx.query(
    'SELECT node FROM library.follow_count_health WHERE node=ANY($1::integer[]) ORDER BY node FOR UPDATE',
    [nodes],
  );
}

async function reduceAncestors(tx: Connection, level: number[]) {
  while (level.length && level[0] !== 0) {
    level = [...new Set(level.map((node) => Math.floor((node - 1) / FANOUT)))];
    // After acquiring the row locks, take a fresh view of the immediate children.
    await lockHealthNodes(tx, level);
    const changed = await tx.query<{ node: number }>(
      `UPDATE library.follow_count_health parent SET
         sampled_at=child.sampled_at, oldest_pending_at=child.oldest_pending_at, ready=child.ready
       FROM (
         SELECT parent.node,
           CASE WHEN parent.node BETWEEN ($3-1)/$2 AND $3-1 AND current.ready AND current.members=$2
                  AND bool_and(h.ready AND h.sampled_at IS NOT NULL)
             THEN greatest(current.sampled_at, min(h.sampled_at)) ELSE min(h.sampled_at) END AS sampled_at,
           min(h.oldest_pending_at) AS oldest_pending_at,
           bool_and(h.ready AND h.sampled_at IS NOT NULL) AS ready
         FROM unnest($1::integer[]) parent(node)
         JOIN library.follow_count_health current ON current.node=parent.node
         JOIN library.follow_count_health h ON h.node BETWEEN parent.node*$2+1 AND parent.node*$2+$2 AND h.members>0
         GROUP BY parent.node,current.node
       ) child WHERE parent.node=child.node
         AND (parent.sampled_at,parent.oldest_pending_at,parent.ready)
             IS DISTINCT FROM (child.sampled_at,child.oldest_pending_at,child.ready)
       RETURNING parent.node`,
      [level, FANOUT, FIRST_LEAF],
    );
    level = changed.rows.map(({ node }) => node);
  }
}
