import { DBOS } from '@dbos-inc/dbos-sdk';
import { registerContentPage } from './scheduled-page.ts';
import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { deadlineClient } from './access-port.ts';
import { lockErasureFence } from './erasure-fence.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import { withWritableNoticeRoute } from './notices.ts';
import { settlePublicationShadowDuePage } from './publication-frequency-shadow.ts';

const PAGE = 32;
const WORKFLOW = 'content.publication-frequency.shadow';
const EXPIRY = {
  result: {
    pick: 'board_id,actor_key,terminal_minute',
    match: 'x.board_id=p.board_id AND x.actor_key=p.actor_key AND x.terminal_minute=p.terminal_minute',
    time: 'expires_at',
    ready: '',
  },
  coverage: {
    pick: 'bucket,reason',
    match: 'x.bucket=p.bucket AND x.reason=p.reason',
    time: 'bucket',
    ready: '',
  },
  group: {
    pick: 'board_id,actor_key',
    match: 'x.board_id=p.board_id AND x.actor_key=p.actor_key',
    time: 'expires_at',
    ready: `AND t.due_at IS NULL AND t.blocked_until IS NULL
            AND NOT EXISTS (SELECT 1 FROM content.publication_frequency_shadow_observation o
                            WHERE (o.route,o.board_id,o.actor_key)=(t.route,t.board_id,t.actor_key))
            AND NOT EXISTS (SELECT 1 FROM content.publication_frequency_shadow_result r
                            WHERE (r.route,r.board_id,r.actor_key)=(t.route,t.board_id,t.actor_key))`,
  },
} as const;
type ExpiryKind = keyof typeof EXPIRY;

async function pruneBoardExpiry(pool: Pool, kind: ExpiryKind, cutoff: string, deadline: number): Promise<void> {
  const table = `content.publication_frequency_shadow_${kind}`;
  const { time, pick, match, ready } = EXPIRY[kind];
  const { rows } = await withConnection(pool, (connection) =>
    deadlineClient(connection, deadline).query<{ route: number; count: number }>(
      `SELECT route,count(*)::integer AS count FROM (
         SELECT t.route FROM ${table} t
         JOIN core.partition p ON p.partition_no=(t.route >> 4) AND p.write_state='active'
         WHERE t.${time}<=$1::timestamptz ${ready}
         ORDER BY t.${time},t.route LIMIT $2
       ) AS due GROUP BY route`,
      [cutoff, PAGE],
    ),
  );
  for (const { route, count } of rows) {
    try {
      await withWritableNoticeRoute(
        pool,
        route,
        (client) =>
          client.query(
            `WITH p AS MATERIALIZED (
               SELECT route,${pick} FROM ${table} t
               WHERE route=$1 AND t.${time}<=$2::timestamptz ${ready}
               ORDER BY t.${time} LIMIT $3 FOR UPDATE SKIP LOCKED
             )
             DELETE FROM ${table} x USING p WHERE x.route=p.route AND ${match}`,
            [route, cutoff, count],
          ),
        deadline,
      );
    } catch (error) {
      if (!(error instanceof CommandUnavailableError)) throw error;
    }
  }
}

type Locator = Readonly<{
  route: number;
  account_id: string;
  board_route: number;
  board_id: string;
  actor_key: Buffer;
}>;

/** A locator expiry cannot supersede an erasure step or a renewed permit. */
async function pruneLocators(pool: Pool, cutoff: string, deadline: number): Promise<void> {
  const { rows } = await withConnection(pool, (connection) =>
    deadlineClient(connection, deadline).query<Locator>(
      `SELECT l.route,l.account_id,l.board_route,l.board_id,l.actor_key
       FROM content.publication_frequency_shadow_locator l
       JOIN core.partition account ON account.partition_no=(l.route >> 4) AND account.write_state='active'
       JOIN core.partition board ON board.partition_no=(l.board_route >> 4) AND board.write_state='active'
       WHERE l.expires_at<=$1::timestamptz
         AND NOT EXISTS (SELECT 1 FROM access.erasure e WHERE (e.route,e.account_id)=(l.route,l.account_id))
         AND NOT EXISTS (
           SELECT 1 FROM content.publication_frequency_shadow_group g
           WHERE (g.route,g.board_id,g.actor_key)=(l.board_route,l.board_id,l.actor_key)
         )
       ORDER BY l.expires_at,l.route,l.account_id,l.board_route,l.board_id,l.actor_key LIMIT $2`,
      [cutoff, PAGE],
    ),
  );
  for (const locator of rows) {
    try {
      const empty = await moderationReadSnapshot(pool, locator.board_route, deadline, async (client) => {
        const { rowCount } = await client.query(
          `SELECT 1 FROM content.publication_frequency_shadow_group
           WHERE (route,board_id,actor_key)=($1,$2,$3)`,
          [locator.board_route, locator.board_id, locator.actor_key],
        );
        return rowCount === 0;
      });
      if (!empty.value) continue;
      await runCommand(pool, { maintenance: true, partition: partitionOf(locator.route), deadline }, async (client) => {
        if (await lockErasureFence(client, locator.account_id)) return noEffect(null);
        await client.query(
          `DELETE FROM content.publication_frequency_shadow_locator l
           WHERE (l.route,l.account_id,l.board_route,l.board_id,l.actor_key)=($1,$2,$3,$4,$5)
             AND l.expires_at<=$6::timestamptz AND l.write_until<clock_timestamp()
             AND NOT EXISTS (SELECT 1 FROM access.erasure e WHERE (e.route,e.account_id)=(l.route,l.account_id))`,
          [locator.route, locator.account_id, locator.board_route, locator.board_id, locator.actor_key, cutoff],
        );
        return noEffect(null);
      });
    } catch (error) {
      if (!(error instanceof CommandUnavailableError)) throw error;
    }
  }
}

export async function prunePublicationShadowPage(pool: Pool, scheduledAt: Date, deadline: number): Promise<void> {
  const cutoff = scheduledAt.toISOString();
  await pruneBoardExpiry(pool, 'result', cutoff, deadline);
  await pruneBoardExpiry(pool, 'group', cutoff, deadline);
  await pruneBoardExpiry(pool, 'coverage', new Date(scheduledAt.getTime() - 7 * 86_400_000).toISOString(), deadline);
  await pruneLocators(pool, cutoff, deadline);
}

export async function registerPublicationFrequencyShadowWork(context: WorkContext, routeKey: Uint8Array) {
  const settle = registerContentPage(
    async () => {
      await settlePublicationShadowDuePage(context.pool, routeKey, Date.now() + 25_000);
    },
    { name: `${WORKFLOW}.settle`, retriesAllowed: true, maxAttempts: 3, intervalSeconds: 1 },
  );
  const prune = registerContentPage(
    async (scheduledAt: Date) => prunePublicationShadowPage(context.pool, scheduledAt, Date.now() + 25_000),
    { name: `${WORKFLOW}.prune`, retriesAllowed: true, maxAttempts: 3, intervalSeconds: 1 },
  );
  DBOS.registerWorkflow(
    async (scheduledAt: Date) => {
      await settle();
      await prune(scheduledAt);
    },
    { name: WORKFLOW },
  );
  await context.client.applySchedules([
    {
      scheduleName: `${WORKFLOW}.every-minute`,
      workflowName: WORKFLOW,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
