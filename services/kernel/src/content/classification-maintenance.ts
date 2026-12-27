import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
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
import advanceSweep from './classification-sweep-advance.sql';
import closeSweep from './classification-sweep-close.sql';
import openSweep from './classification-sweep-open.sql';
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
  if (!owner?.realm_id || !owner.placement) return null;
  const thread = await live.run(client, { ...key, route: threadRoute, realm_id: owner.realm_id });
  const choices = thread?.classification_choices.filter((id): id is string => id !== null) ?? [];
  let appended = false;
  if (thread) {
    if (!thread.published_at) throw new Error('Missing first publication time');
    const change = await advance.run(client, {
      ...key,
      published_at: thread.published_at,
      revision: thread.classification_revision,
    });
    // A pre-existing dirty ticket can represent a hole at the same revision.
    appended = !!owner.source_ticket && owner.dirty === false && change?.inserted === true;
    if (choices.length) await insert.run(client, { ...key, published_at: thread.published_at, choices });
  } else {
    await withdraw.run(client, key);
  }
  const removed = await client.query(remove.sql, nativeQueryValues(remove, { ...key, choices }));
  if (removed.rowCount === 33) return null;
  await complete.run(client, {
    ...key,
    published_at: thread?.published_at ?? '-infinity',
    fresh: appended && removed.rowCount === 0,
  });
  return owner.source_ticket ? { ticket: owner.source_ticket, placement: owner.placement } : null;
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
  const receipt = await withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const observed = await reconcile(client, key, threadRoute);
    await client.query('COMMIT');
    return observed;
  });
  if (receipt)
    await withBoundedCommandConnection(pool, deadline, (client) =>
      acknowledge.run(client, { ...key, route: threadRoute, ...receipt }),
    );
}

const DATABASE_SCOPE = '00000000-0000-0000-0000-000000000000';
const LAST_THREAD = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
type RepairKey = Pick<Locator, 'board_id' | 'thread_id'>;

/** Commit the cursor before contacting either home. A crash can defer tickets
 * until the next pass, but only a live reconciliation can retire them. */
async function reservePage(pool: Pool, deadline: number, boardId: string | undefined, pass: string | null) {
  if (boardId !== undefined) route(boardId);
  const scope = { scope: boardId ?? DATABASE_SCOPE };
  return withBoundedCommandConnection(pool, Math.min(deadline, cappedDeadlineFor(3_000)), async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const cursor = await openSweep.run(client, scope);
    if (!cursor) throw new Error('Missing classification sweep cursor');
    if (pass !== null && pass !== cursor.pass_id) {
      // A concurrent worker already finished this pass. Never wrap within an invocation.
      await client.query('ROLLBACK');
      return { keys: [], continuation: null };
    }
    // The route constraint and primary key allow one ticket per owner per key.
    // Two full pages of raw tickets plus one row prove whether another key exists.
    const input = {
      after_thread: cursor.after_thread,
      through_thread: cursor.through_thread ?? LAST_THREAD,
      limit: 2 * CLASSIFICATION_REPAIR_PAGE + 1,
    };
    const rows =
      boardId === undefined
        ? await pending.run(client, { ...input, after_board: cursor.after_board })
        : await pendingBoard.run(client, { ...input, board_id: boardId });
    const keys: RepairKey[] = [];
    for (const row of rows) {
      const prior = keys.at(-1);
      if (prior && row.board_id === prior.board_id && row.thread_id === prior.thread_id) continue;
      keys.push(row);
      if (keys.length > CLASSIFICATION_REPAIR_PAGE) break;
    }
    let continuation: string | null = null;
    if (keys.length > CLASSIFICATION_REPAIR_PAGE) {
      keys.pop();
      const last = keys.at(-1)!;
      const through = cursor.through_thread ?? rows[0]?.high;
      if (!through) throw new Error('Missing classification sweep upper bound');
      await advanceSweep.run(client, {
        ...scope,
        after_thread: last.thread_id,
        after_board: last.board_id,
        through_thread: through,
      });
      continuation = cursor.pass_id;
    } else {
      await closeSweep.run(client, scope);
    }
    await client.query('COMMIT');
    return { keys, continuation };
  });
}

/** Resume the durable database or board sweep. Only readiness proves coverage. */
export async function repairDiscussionClassificationPage(
  pool: Pool,
  deadline: number,
  boardId?: string,
  pass: string | null = null,
) {
  const { keys, continuation } = await reservePage(pool, deadline, boardId, pass);
  let failures = 0;
  for (const key of keys) {
    try {
      await projectDiscussionClassification(
        pool,
        key.board_id,
        key.thread_id,
        Math.min(deadline, cappedDeadlineFor(1_500)),
      );
    } catch {
      // A broken key or a blocked owner must leave time for the rest of the page.
      failures++;
    }
  }
  return { examined: keys.length, failures, continuation };
}
