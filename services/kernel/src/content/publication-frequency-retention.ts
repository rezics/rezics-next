import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { withConnection } from '../database/pool.ts';
import type { WorkContext } from '../work/registry.ts';
import { deadlineClient } from './access-port.ts';
import { withWritableNoticeRoute } from './notices.ts';

const PAGE = 100;
const TABLES = ['publication_frequency_window', 'publication_frequency_signal'] as const;
type Table = (typeof TABLES)[number];

export async function prunePublicationFrequencyPage(pool: Pool, table: Table, cutoff: string, deadline: number) {
  const suffix =
    table === 'publication_frequency_window'
      ? { read: 'actor_key,starts_at', match: 'x.actor_key=p.actor_key AND x.starts_at=p.starts_at' }
      : { read: 'signal_id', match: 'x.signal_id=p.signal_id' };
  const { rows } = await withConnection(pool, (connection) =>
    deadlineClient(connection, deadline).query<{ route: number; count: number }>(
      `SELECT route,count(*)::integer AS count FROM (
         SELECT t.route FROM content.${table} t
         JOIN core.partition p ON p.partition_no=(t.route >> 4) AND p.write_state='active'
         WHERE t.expires_at<=$1::timestamptz ORDER BY t.expires_at LIMIT $2
       ) AS due GROUP BY route`,
      [cutoff, PAGE],
    ),
  );
  let deleted = 0;
  for (const { route, count } of rows) {
    const result = await withWritableNoticeRoute(
      pool,
      route,
      (client) =>
        client.query(
          `WITH p AS MATERIALIZED (
             SELECT route,board_id,${suffix.read} FROM content.${table}
             WHERE route=$1 AND expires_at<=$2::timestamptz ORDER BY expires_at LIMIT $3 FOR UPDATE SKIP LOCKED
           )
           DELETE FROM content.${table} x USING p WHERE x.route=p.route AND x.board_id=p.board_id AND ${suffix.match}`,
          [route, cutoff, count],
        ),
      deadline,
    );
    deleted += result.rowCount ?? 0;
  }
  return deleted;
}

export async function registerPublicationFrequencyRetention(context: WorkContext) {
  const workflowName = 'content.publication-frequency.retention';
  const prune = DBOS.registerStep(
    (table: Table, cutoff: string) => prunePublicationFrequencyPage(context.pool, table, cutoff, Date.now() + 60_000),
    { name: `${workflowName}.page`, retriesAllowed: true, maxAttempts: 3, intervalSeconds: 1, backoffRate: 2 },
  );
  DBOS.registerWorkflow(
    async (scheduledAt: Date) => {
      const cutoff = scheduledAt.toISOString();
      for (const table of TABLES) {
        for (let page = 0; page < 16; page++) {
          if ((await prune(table, cutoff)) < PAGE) break;
        }
      }
    },
    { name: workflowName },
  );
  await context.client.applySchedules([
    {
      scheduleName: `${workflowName}.hourly`,
      workflowName,
      schedule: '0 * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
