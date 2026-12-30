import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { routeOf } from '../route/contract.ts';
import type { MainErasureBarrier } from './main-erasure-contract.ts';
import { AccessUnavailableError } from './unavailable.ts';

export function erasureTransaction<T>(pool: Pool, deadline: number, work: (client: PoolClient) => Promise<T>) {
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query("SET LOCAL lock_timeout = '200ms'");
    await client.query("SET LOCAL statement_timeout = '2s'");
    await client.query('SET LOCAL synchronous_commit = on');
    const result = await work(client);
    if ((await client.query('COMMIT')).command !== 'COMMIT') throw new AccessUnavailableError('overloaded');
    return result;
  });
}

export function barrierKey({ route, accountId, version, at }: MainErasureBarrier) {
  if (routeOf(accountId) !== route || version !== 1) throw new TypeError('Invalid Main erasure barrier');
  return { route, account_id: accountId, version, at };
}
