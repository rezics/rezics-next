import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool, PoolClient } from 'pg';
import { withConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { enqueueWorkIntent } from '../work/client.ts';
import type { WorkContext } from '../work/registry.ts';

const owners = {
  coordinator: { name: 'access.erasure', prefix: 'erasure', table: 'access.erasure', key: 'account_id' },
  native: {
    name: 'access.erasure.native',
    prefix: 'access-native',
    table: 'access.erasure_native_progress',
    key: 'progress_id',
  },
} as const;
export type ErasureTurnOwner = keyof typeof owners;
type DelaySeconds = 0 | 1 | 60;
type Context = Pick<WorkContext, 'client' | 'pool'>;

function workId(owner: ErasureTurnOwner, id: string, turn: bigint) {
  const first = owners[owner].prefix + ':' + id;
  return turn === 0n ? first : first + ':turn:' + turn;
}

/** Access owns one immutable barrier per account and one opaque native progress
 * identity. The counter names a dispatch only. It cannot prove a page or ACK. */
async function current(client: Pool | PoolClient, owner: ErasureTurnOwner, id: string, lock: boolean) {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid Access erasure dispatch route');
  const target = owner === 'native' ? 'p' : 'e';
  const { rows } = await client.query<{ turn: string; account_id: string }>(
    `SELECT ${target}.dispatch_turn::text AS turn,p.account_id FROM access.erasure_native_progress p
     JOIN access.erasure e ON (e.route,e.account_id,e.version)=(p.route,p.account_id,p.version)
     WHERE p.route=$1 AND p.progress_id=$2 AND p.version=1 ${lock ? 'FOR UPDATE OF ' + target : ''}`,
    [route, id],
  );
  if (rows.length !== 1 || !rows[0]?.turn) throw new TypeError('Missing Access erasure dispatch owner');
  return { turn: BigInt(rows[0].turn), accountId: rows[0].account_id };
}

/** Resolve the target only within a step. Never return it as a durable result. */
export async function erasureDispatchAccount(pool: Pool, id: string) {
  return (await current(pool, 'coordinator', id, false)).accountId;
}

function matches(owner: ErasureTurnOwner, id: string, turn: bigint, workflowId: string | undefined) {
  if (!workflowId) throw new TypeError('Missing Access erasure work ID');
  if (workflowId === workId(owner, id, turn)) return true;
  const postfix = /:turn:([1-9][0-9]{0,18})$/.exec(workflowId);
  const previous = postfix?.[1] ? BigInt(postfix[1]) : 0n;
  if (previous < turn && workflowId === workId(owner, id, previous)) return false;
  throw new TypeError('Mismatched Access erasure work ID');
}

/** The first enqueue and redeliveries target the current owner. A yielded
 * predecessor changes that owner and posts its successor in one transaction.
 * Retrying a commit with a lost reply can never advance the counter again. */
async function postErasureTurn(
  context: Context,
  owner: ErasureTurnOwner,
  id: string,
  previous?: { workflowId: string; delay: DelaySeconds },
) {
  await withConnection(context.pool, async (client) => {
    await client.query('BEGIN');
    try {
      await enqueueTurn(context, client, owner, id, previous);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

async function enqueueTurn(
  context: Context,
  client: PoolClient,
  owner: ErasureTurnOwner,
  id: string,
  previous?: { workflowId: string; delay: DelaySeconds },
) {
  const { name, table, key } = owners[owner];
  const { turn, accountId } = await current(client, owner, id, true);
  if (previous && !matches(owner, id, turn, previous.workflowId)) {
    return;
  }
  const next = previous ? turn + 1n : turn;
  if (previous) {
    const changed = await client.query(
      `UPDATE ${table} SET dispatch_turn=dispatch_turn+1
            WHERE route=$1 AND ${key}=$2 AND version=1 AND dispatch_turn=$3`,
      [routeOf(id), owner === 'native' ? id : accountId, turn.toString()],
    );
    if (changed.rowCount !== 1) throw new Error('Access erasure dispatch owner changed');
  }
  // An existing tail always keeps its original due time. A missing
  // retained tail reopens at the earlier safety interval.
  const delay = previous?.delay ?? (turn > 0n ? 1 : 0);
  let created = false;
  await enqueueWorkIntent(
    context.client,
    client,
    {
      queue: 'maintenance',
      workflowName: name,
      workflowId: workId(owner, id, next),
      input: { accounts: [] },
      arguments: [id],
      ...(delay > 0 && { delaySeconds: delay }),
    },
    (fresh) => {
      created = fresh;
    },
  );
  if (previous && !created) throw new Error('Access erasure successor already existed');
}

export function registerErasureTurns(context: Context, owner: ErasureTurnOwner) {
  const { name } = owners[owner];
  const retry = { retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 };
  const claim = DBOS.registerStep(
    async (id: string) => matches(owner, id, (await current(context.pool, owner, id, false)).turn, DBOS.workflowID),
    { name: name + '.claim', ...retry },
  );
  const post = DBOS.registerStep(
    async (id: string, delay: DelaySeconds) => {
      if (!DBOS.workflowID) throw new TypeError('Missing Access erasure predecessor');
      await postErasureTurn(context, owner, id, { workflowId: DBOS.workflowID, delay });
    },
    { name: name + '.post', ...retry },
  );
  return {
    claim,
    post,
    admit: (client: PoolClient, id: string) => enqueueTurn(context, client, owner, id),
    open: (id: string) => postErasureTurn(context, owner, id),
  };
}
