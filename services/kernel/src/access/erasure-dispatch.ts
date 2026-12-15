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
type Owner = keyof typeof owners;
type DelaySeconds = 0 | 1 | 60;
type Context = Pick<WorkContext, 'client' | 'pool'>;

function workId(owner: Owner, id: string, turn: bigint) {
  const first = owners[owner].prefix + ':' + id;
  return turn === 0n ? first : first + ':turn:' + turn;
}

/** Access owns one immutable barrier per account and one opaque native progress
 * identity. The counter names a dispatch only. It cannot prove a page or ACK. */
async function current(client: Pool | PoolClient, owner: Owner, id: string, lock: boolean) {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid Access erasure dispatch route');
  const { table, key } = owners[owner];
  const { rows } = await client.query<{ turn: string }>(
    `SELECT p.dispatch_turn::text AS turn FROM ${table} p
      ${owner === 'native' ? 'JOIN access.erasure e ON (e.route,e.account_id,e.version)=(p.route,p.account_id,p.version)' : ''}
     WHERE p.route=$1 AND p.${key}=$2 AND p.version=1 ${lock ? 'FOR UPDATE OF p' : ''}`,
    [route, id],
  );
  if (rows.length !== 1 || !rows[0]?.turn) throw new TypeError('Missing Access erasure dispatch owner');
  return BigInt(rows[0].turn);
}
function matches(owner: Owner, id: string, turn: bigint, workflowId: string | undefined) {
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
  owner: Owner,
  id: string,
  previous?: { workflowId: string; delay: DelaySeconds },
) {
  const { name, table, key } = owners[owner];
  await withConnection(context.pool, async (client) => {
    await client.query('BEGIN');
    try {
      const turn = await current(client, owner, id, true);
      if (previous && !matches(owner, id, turn, previous.workflowId)) {
        await client.query('COMMIT');
        return;
      }
      const next = previous ? turn + 1n : turn;
      if (previous) {
        const changed = await client.query(
          `UPDATE ${table} SET dispatch_turn=dispatch_turn+1
            WHERE route=$1 AND ${key}=$2 AND version=1 AND dispatch_turn=$3`,
          [routeOf(id), id, turn.toString()],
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
          input: { accounts: owner === 'native' ? [] : [id] },
          arguments: [id],
          ...(delay > 0 && { delaySeconds: delay }),
        },
        (fresh) => {
          created = fresh;
        },
      );
      if (previous && !created) throw new Error('Access erasure successor already existed');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

export function registerErasureTurns(context: Context, owner: Owner) {
  const { name } = owners[owner];
  const retry = { retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 };
  const claim = DBOS.registerStep(
    async (id: string) => matches(owner, id, await current(context.pool, owner, id, false), DBOS.workflowID),
    { name: name + '.claim', ...retry },
  );
  const post = DBOS.registerStep(
    async (id: string, delay: DelaySeconds) => {
      if (!DBOS.workflowID) throw new TypeError('Missing Access erasure predecessor');
      await postErasureTurn(context, owner, id, { workflowId: DBOS.workflowID, delay });
    },
    { name: name + '.post', ...retry },
  );
  return { claim, post, open: (id: string) => postErasureTurn(context, owner, id) };
}
