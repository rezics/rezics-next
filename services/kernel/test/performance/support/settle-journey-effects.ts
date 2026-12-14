import type { Pool, QueryResultRow } from 'pg';
import { WORK_QUEUE_NAMES } from '../../../src/work/contract/vocabulary.ts';
import { queryCommunityDatabase } from '../../community/community-driver.ts';

// Only the effects and links cursors and their user work must drain between phases.
// Ordinary scheduled maintenance keeps running. Count it independently, including failures.
export async function settleJourneyEffects(pool?: Pool) {
  const query = pool
    ? async <T extends QueryResultRow>(sql: string) => (await pool.query<T>(sql)).rows
    : queryCommunityDatabase;
  const until = Date.now() + 90_000;
  for (;;) {
    const [status] = await query<{
      behind: number;
      pending: number;
      maintenance: number;
      failed: number;
    }>(`WITH outstanding AS (
      SELECT status, queue_name FROM dbos.workflow_status WHERE status <> 'SUCCESS'
    )
    SELECT (
      SELECT count(*)::integer FROM core.partition p
      CROSS JOIN (VALUES ('effects'::text), ('semantic_links'::text)) AS c(name)
      LEFT JOIN core.consumer_checkpoint k ON k.partition_no=p.partition_no AND k.consumer=c.name
      WHERE p.position > COALESCE(k.position,0)
    ) AS behind,
    count(*) FILTER (WHERE queue_name IS DISTINCT FROM 'maintenance' AND status <> 'DELAYED')::integer AS pending,
    count(*) FILTER (WHERE queue_name = 'maintenance')::integer AS maintenance,
    count(*) FILTER (WHERE status IN ('ERROR','MAX_RECOVERY_ATTEMPTS_EXCEEDED','CANCELLED'))::integer AS failed
    FROM outstanding`);
    if (status && !status.failed && !status.behind && !status.pending) return status;
    if (status?.failed || Date.now() >= until) {
      // Sample once on failure only. Never report workflow keys, inputs or error payloads.
      const queues = await query<{ queue_name: string | null; status: string; jobs: number }>(
        `SELECT queue_name, status, count(*)::integer AS jobs FROM dbos.workflow_status
         WHERE status <> 'SUCCESS' GROUP BY queue_name, status ORDER BY jobs DESC LIMIT 32`,
      );
      const sample = queues.map(({ queue_name, status, jobs }) => ({
        queue: WORK_QUEUE_NAMES.find((name) => name === queue_name) ?? 'other',
        status,
        jobs,
      }));
      throw new Error(`Unsettled journey work ${JSON.stringify({ ...status, sample })}`);
    }
    await Bun.sleep(100);
  }
}
