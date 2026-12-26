import type { Pool } from 'pg';
import { LifecycleDeniedError } from '../access/contract/index.ts';
import { CommandUnavailableError, noEffect, runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { shareAccount } from './access-port.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';
import { lockErasureFence } from './erasure-fence.ts';
import { withWritableNoticeRoute } from './notices.ts';

const CHILD_PAGE = 100;
const ROUTE_RETRY_MS = 30_000;

export type PublicationShadowWriteScope = Readonly<{
  accountId: string;
  boardId: string;
  boardRoute: number;
  actorKey: Buffer;
  basis: string;
}>;

export type PublicationShadowWritePermit = PublicationShadowWriteScope & Readonly<{ writeUntil: string }>;

/** Commit the account's exact erasure locator before using a short permit in the Board home. */
export async function reservePublicationShadowWrite(
  pool: Pool,
  scope: PublicationShadowWriteScope,
  deadline: number,
): Promise<PublicationShadowWritePermit | null> {
  const { accountId, boardId, boardRoute, basis } = scope;
  const accountRoute = routeOf(accountId);
  if (
    accountRoute === null ||
    routeOf(boardId) !== boardRoute ||
    scope.actorKey.length !== 32 ||
    !basis ||
    !Number.isSafeInteger(deadline)
  )
    throw new TypeError('Invalid publication shadow write scope');
  const accountHome = partitionOf(accountRoute);
  if (deadline <= Date.now()) throw new CommandUnavailableError('deadline', accountHome);

  const actorKey = Buffer.from(scope.actorKey);
  const { value: writeUntil } = await runCommand(
    pool,
    { maintenance: true, partition: accountHome, deadline },
    async (tx) => {
      try {
        await shareAccount(tx, accountId);
      } catch (error) {
        if (!(error instanceof LifecycleDeniedError)) throw error;
        if (deadline <= Date.now()) throw new CommandUnavailableError('deadline', accountHome);
        return noEffect(null);
      }
      if (await lockErasureFence(tx, accountId)) return noEffect(null);
      const { rows } = await tx.query<{ write_until: string }>(
        `WITH permit AS MATERIALIZED (
           SELECT LEAST($6::timestamptz,clock_timestamp()+interval '30 seconds') AS write_until
         ), locator AS (
           INSERT INTO content.publication_frequency_shadow_locator AS l
             (route,account_id,board_route,board_id,actor_key,write_until,expires_at)
           SELECT $1,$2,$3,$4,$5,p.write_until,clock_timestamp()+interval '8 days'
           FROM permit p WHERE p.write_until>clock_timestamp()
             AND NOT EXISTS (SELECT 1 FROM access.erasure WHERE route=$1 AND account_id=$2)
           ON CONFLICT (route,account_id,board_route,board_id,actor_key) DO UPDATE
             SET write_until=GREATEST(l.write_until,EXCLUDED.write_until),
                 expires_at=GREATEST(l.expires_at,EXCLUDED.expires_at)
           RETURNING 1
         )
         SELECT to_char(p.write_until AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS write_until
         FROM permit p CROSS JOIN locator`,
        [accountRoute, accountId, boardRoute, boardId, actorKey, new Date(deadline).toISOString()],
      );
      return noEffect(rows[0]?.write_until ?? null);
    },
  );
  if (!writeUntil) {
    if (deadline <= Date.now()) throw new CommandUnavailableError('deadline', accountHome);
    return null;
  }
  return Object.freeze({
    accountId,
    boardId,
    boardRoute,
    get actorKey() {
      return Buffer.from(actorKey);
    },
    basis,
    writeUntil,
  });
}

type Locator = { board_route: number; board_id: string; actor_key: Buffer; write_until: string };
type ErasurePage = { more: boolean; delayMs: number };

/** The block and its deletion serialize on the same row as all shadow Board writers. */
async function eraseBoardCopy(pool: Pool, locator: Locator, deadline: number): Promise<ErasurePage> {
  const { board_route: route, board_id: boardId, actor_key: actorKey, write_until: writeUntil } = locator;
  const key = [route, boardId, actorKey] as const;
  return withWritableNoticeRoute(
    pool,
    route,
    async (client) => {
      const {
        rows: [block],
      } = await client.query<{ wait_ms: number }>(
        `INSERT INTO content.publication_frequency_shadow_group AS g
           (route,board_id,actor_key,blocked_until,expires_at)
         VALUES ($1,$2,$3,$4::timestamptz,$4::timestamptz)
         ON CONFLICT (route,board_id,actor_key) DO UPDATE
           SET blocked_until=GREATEST(g.blocked_until,EXCLUDED.blocked_until),
               due_at=NULL,settled_at=NULL,gap_from=NULL,gap_until=NULL,
               expires_at=GREATEST(g.expires_at,EXCLUDED.expires_at)
         RETURNING GREATEST(0,CEIL(EXTRACT(EPOCH FROM (blocked_until-clock_timestamp()))*1000))::int AS wait_ms`,
        [...key, writeUntil],
      );
      if (!block) throw new Error('Publication shadow erasure block is unavailable');

      for (const [table, column] of [
        ['publication_frequency_shadow_observation', 'post_id'],
        ['publication_frequency_shadow_result', 'terminal_minute'],
      ] as const) {
        const deleted = await client.query(
          `WITH page AS MATERIALIZED (
             SELECT ${column} FROM content.${table}
             WHERE route=$1 AND board_id=$2 AND actor_key=$3 ORDER BY ${column} LIMIT $4
           )
           DELETE FROM content.${table} x USING page p
           WHERE x.route=$1 AND x.board_id=$2 AND x.actor_key=$3 AND x.${column}=p.${column}`,
          [...key, CHILD_PAGE],
        );
        if (deleted.rowCount === CHILD_PAGE) return { more: true, delayMs: 0 };
      }

      const deleted = await client.query(
        `DELETE FROM content.publication_frequency_shadow_group
         WHERE route=$1 AND board_id=$2 AND actor_key=$3 AND blocked_until<=clock_timestamp()`,
        [...key],
      );
      return deleted.rowCount === 1 ? { more: false, delayMs: 0 } : { more: true, delayMs: block.wait_ms };
    },
    deadline,
  );
}

/** Drain exact account-home locators after closure. Deleting consumed keys preserves the bounded prefix seek on retry. */
export async function erasePublicationShadowAccountPage(
  pool: Pool,
  accountId: string,
  deadline = Date.now() + ROUTE_RETRY_MS,
): Promise<ErasurePage> {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid publication shadow erasure identity');
  const command = { maintenance: true as const, partition: partitionOf(route), deadline };
  const { value: locator } = await runCommand(pool, command, async (tx) => {
    if (!(await lockErasureFence(tx, accountId)))
      throw new Error('Publication shadow erasure requires a closed Content fence');
    const {
      rows: [first],
    } = await tx.query<Locator>(
      `SELECT board_route,board_id,actor_key,write_until::text
       FROM content.publication_frequency_shadow_locator
       WHERE route=$1 AND account_id=$2
       ORDER BY board_route,board_id,actor_key LIMIT 1`,
      [route, accountId],
    );
    if (first) await markAccountErasureFound(tx, accountId, 'content');
    return noEffect(first ?? null);
  });
  if (!locator) return { more: false, delayMs: 0 };

  let page: ErasurePage;
  try {
    page = await eraseBoardCopy(pool, locator, deadline);
  } catch (error) {
    if (error instanceof CommandUnavailableError) return { more: true, delayMs: ROUTE_RETRY_MS };
    throw error;
  }
  if (page.more) return page;

  const { value: more } = await runCommand(pool, command, async (tx) => {
    await tx.query(
      `DELETE FROM content.publication_frequency_shadow_locator
       WHERE route=$1 AND account_id=$2 AND board_route=$3 AND board_id=$4 AND actor_key=$5`,
      [route, accountId, locator.board_route, locator.board_id, locator.actor_key],
    );
    const { rows } = await tx.query<{ more: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM content.publication_frequency_shadow_locator
                     WHERE route=$1 AND account_id=$2) AS more`,
      [route, accountId],
    );
    return noEffect(rows[0]!.more);
  });
  return { more, delayMs: 0 };
}
