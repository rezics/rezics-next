import type { Pool, PoolClient, QueryResult } from 'pg';
import { accountToken } from '../../support/admitted-access.ts';
import { deadlineFor } from '../../../src/request/deadline.ts';
import {
  type NativeProfileFixture,
} from './profile-entry-fixture.ts';

export async function observeRetentionQueries(
  pool: Pool,
  observe: (query: {
    connection: PoolClient;
    sql: string;
    values: readonly unknown[];
    result: QueryResult;
  }) => void | Promise<void>,
) {
  const observed = new WeakSet<PoolClient>();
  const instrument = (connection: PoolClient) => {
    if (observed.has(connection)) return;
    observed.add(connection);
    connection.query = new Proxy(connection.query, {
      apply(query, receiver, args: unknown[]) {
        const config = args[0] as string | { text?: string; values?: unknown[] };
        const sql = typeof config === 'string' ? config : (config.text ?? '');
        const values = (Array.isArray(args[1]) ? args[1] : typeof config === 'object' ? config.values : []) ?? [];
        const complete = async (result: QueryResult) => {
          await observe({ connection, sql, values, result });
          return result;
        };
        const callback = args.at(-1);
        if (typeof callback === 'function') {
          return Reflect.apply(query, receiver, [
            ...args.slice(0, -1),
            (error: Error | null, result: QueryResult) => {
              if (error) callback(error, result);
              else
                void complete(result).then(
                  (value) => callback(null, value),
                  (failure) => callback(failure),
                );
            },
          ]);
        }
        const result = Reflect.apply(query, receiver, args);
        return result instanceof Promise ? result.then(complete) : result;
      },
    });
  };
  pool.on('connect', instrument);
  // Growth setup has already probed its pool. Cover those idle clients as well as new connections.
  const existing = await Promise.all(Array.from({ length: pool.totalCount }, () => pool.connect()));
  for (const connection of existing) {
    instrument(connection);
    connection.release();
  }
}
export async function renewRetentionIdentities(f: NativeProfileFixture) {
  for (const identity of [f.owner, f.other, f.steward]) {
    identity.bearer = await accountToken(identity.actor);
    identity.actor = await f.access.authenticate(identity.bearer, { pool: f.pool, deadline: deadlineFor(30000) });
  }
}
