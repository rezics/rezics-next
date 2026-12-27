import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import acknowledge from './classification-acknowledge.sql';
import advance from './classification-advance.sql';
import claim from './classification-claim.sql';
import complete from './classification-complete.sql';
import insert from './classification-insert.sql';
import live from './classification-live.sql';
import pending from './classification-pending.sql';
import pendingBoard from './classification-pending-board.sql';
import remove from './classification-remove.sql';
import withdraw from './classification-withdraw.sql';

export const CLASSIFICATION_REPAIR_PAGE = 16;
export const CLASSIFICATION_REPAIR_WORKFLOW = 'content.discussion-classification.repair';

function route(id: string) {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Invalid discussion classification locator');
  return value;
}

type Locator = { route: number; board_id: string; thread_id: string };

/** The event and the HTTP result are hints only. Never copy an earlier decision into a live directory. */
async function reconcile(client: PoolClient, key: Locator, threadRoute: number) {
  const owner = await claim.run(client, { ...key, thread_route: threadRoute });
  if (!owner?.realm_id) return null;
  const thread = await live.run(client, { ...key, route: threadRoute, realm_id: owner.realm_id });
  const choices = thread?.classification_choices.filter((id): id is string => id !== null) ?? [];
  if (thread) {
    if (!thread.created_at) throw new Error('Missing classification creation key');
    await advance.run(client, { ...key, created_at: thread.created_at, revision: thread.classification_revision });
    if (choices.length) await insert.run(client, { ...key, created_at: thread.created_at, choices });
  } else {
    await withdraw.run(client, key);
  }
  const removed = await client.query(remove.sql, nativeQueryValues(remove, { ...key, choices }));
  if (removed.rowCount === 33) return null;
  await complete.run(client, key);
  return owner.source_ticket;
}

/** Serialize a single board key and lock the exact live decision until the board commits.
 * A crash before acknowledgement leaves a durable source ticket. A newer ticket always wins. */
export async function projectDiscussionClassification(
  pool: Pool,
  boardId: string,
  threadId: string,
  deadline = cappedDeadlineFor(2_000),
): Promise<void> {
  const key = { route: route(boardId), board_id: boardId, thread_id: threadId };
  const threadRoute = route(threadId);
  const ticket = await withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const observed = await reconcile(client, key, threadRoute);
    await client.query('COMMIT');
    return observed;
  });
  if (ticket)
    await withBoundedCommandConnection(pool, deadline, (client) =>
      acknowledge.run(client, { ...key, route: threadRoute, ticket }),
    );
}

/** One bounded turn. Operators can select a board directly even with other Realms backlogged.
 * The queue survives restarts. An empty selection is not a coverage proof. */
export async function repairDiscussionClassificationPage(pool: Pool, deadline: number, boardId?: string) {
  if (boardId !== undefined) route(boardId);
  const input = { limit: CLASSIFICATION_REPAIR_PAGE };
  const keys = await withBoundedReadConnection(pool, deadline, (client) =>
    boardId === undefined ? pending.run(client, input) : pendingBoard.run(client, { ...input, board_id: boardId }),
  );
  for (const key of keys) await projectDiscussionClassification(pool, key.board_id, key.thread_id, deadline);
  return keys.length;
}
