import type { Pool } from 'pg';
import { discardConnection, withConnection } from '../database/pool.ts';
import scanChanged from './scan-changed-partitions.sql';
import scanAll from './scan-partitions.sql';
import upsertLag from './upsert-consumer-lag.sql';

type Home = { partition_no: number; position: string | bigint; oldest_pending_at: string | Date | null };
type Cut = { snapshot: string; revision: string | null };
const POINT_LIMIT = 128;

/** Within one snapshot a covered home can fall behind only when its head changes or its checkpoint is reset.
 * Keep the pending homes until a native reread covers them. A new worker always starts with a complete scan. */
export function createRelayDiscovery(pool: Pool) {
  const previous = new Map<string, { cut: Cut; pending: number[] }>();
  return async (consumers: readonly string[]): Promise<Map<string, readonly Home[]>> => {
    if (!consumers.length) return new Map<string, readonly Home[]>();
    return withConnection(pool, async (client) => {
      const found = new Map(consumers.map((consumer) => [consumer, [] as Home[]] as const));
      let cut: Cut;
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const priors = [...new Set(consumers.map((consumer) => previous.get(consumer)?.cut.snapshot ?? null))];
        // Snapshot xmax covers later writers. XIDs in progress at the prior cut can commit later with a lower ID.
        // The disjoint probes avoid scanning changes already covered while an unrelated long transaction stays open.
        const observed = await client.query<Cut & { prior: string | null; changed: number[] }>(
          `SELECT pg_current_snapshot()::text AS snapshot, reset.revision::text AS revision, cuts.prior,
             CASE WHEN cuts.prior IS NULL THEN ARRAY[]::integer[] ELSE ARRAY(
               SELECT partition_no FROM (
                 (SELECT p.partition_no FROM core.partition p WHERE p.relay_head_xid >= pg_snapshot_xmax(cuts.prior::pg_snapshot)
                  ORDER BY p.relay_head_xid LIMIT $2)
                 UNION ALL
                 SELECT hit.partition_no FROM pg_snapshot_xip(cuts.prior::pg_snapshot) AS x(id)
                 CROSS JOIN LATERAL (
                   SELECT p.partition_no FROM core.partition p WHERE p.relay_head_xid = x.id
                   ORDER BY p.partition_no LIMIT $2
                 ) AS hit
               ) changed LIMIT $2
             ) END AS changed
           FROM unnest($1::text[]) AS cuts(prior)
           LEFT JOIN core.relay_checkpoint_reset AS reset ON reset.singleton`,
          [priors, POINT_LIMIT + 1],
        );
        cut = { snapshot: observed.rows[0]!.snapshot, revision: observed.rows[0]!.revision };
        const changes = new Map(observed.rows.map((row) => [row.prior, row.changed]));
        const changedConsumers: string[] = [];
        const changedHomes: number[] = [];
        for (const consumer of found.keys()) {
          const prior = previous.get(consumer);
          let homes: number[] | undefined;
          if (cut.revision && prior?.cut.revision === cut.revision && prior.pending.length <= POINT_LIMIT) {
            const delta = changes.get(prior.cut.snapshot)!;
            if (delta.length <= POINT_LIMIT) homes = [...new Set([...delta, ...prior.pending])];
          }
          if (homes === undefined || homes.length > POINT_LIMIT) {
            found.set(consumer, await scanAll.run(client, { consumer }));
          } else {
            for (const home of homes) {
              changedConsumers.push(consumer);
              changedHomes.push(home);
            }
          }
        }
        if (changedHomes.length) {
          const rows = await scanChanged.run(client, { consumers: changedConsumers, homes: changedHomes });
          for (const { consumer, ...row } of rows) {
            const homes = consumer === null ? undefined : found.get(consumer);
            if (!homes) throw new Error('Relay scan returned an unrequested consumer');
            homes.push(row);
          }
        }
        await client.query('COMMIT');
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          discardConnection(
            client,
            rollbackError instanceof Error ? rollbackError : new Error('Relay discovery rollback failed'),
          );
        }
        throw error;
      }
      const polled = [...found.keys()];
      await upsertLag.run(client, {
        consumers: polled,
        oldest_pending_ats: polled.map((consumer) => {
          const oldest = found.get(consumer)![0]?.oldest_pending_at;
          return oldest ? new Date(oldest).toISOString() : '';
        }),
      });
      for (const [consumer, rows] of found)
        previous.set(consumer, { cut, pending: rows.map((row) => row.partition_no) });
      return found;
    });
  };
}
