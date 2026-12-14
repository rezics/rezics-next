import { AsyncLocalStorage } from 'node:async_hooks';
import pg, { type Pool, type PoolConfig } from 'pg';
import { readHttpPoolPolicy } from './pool-settings.ts';

type Lane = 'ordinary' | 'search' | 'write';
type Split = {
  scope: AsyncLocalStorage<{ lane: Lane }>;
  pools: Record<Lane, Pool>;
};
const splits = new WeakMap<Pool, Split>();

/** One logical Pool keeps all caller identity, query accounting and checkout
 * guards. Only the underlying pg session queues are separate. */
export function createSeparateHttpPool(options: PoolConfig & { max: number }): Pool {
  readHttpPoolPolicy('separate', options.max);
  const pool = new pg.Pool(options);
  const scope = new AsyncLocalStorage<{ lane: Lane }>();
  const quarter = Math.floor(options.max / 4);
  const make = (size: number) => new pg.Pool({ ...options, min: size, max: size });
  const pools = { ordinary: make(options.max - 2 * quarter), search: make(quarter), write: make(quarter) };
  const all = Object.values(pools);
  splits.set(pool, { scope, pools });

  // Acquire observers include the command receipt-key binding, even after
  // rotation on an idle session. Install telemetry once on the logical pool.
  for (const physical of all) {
    for (const event of ['connect', 'acquire', 'remove'] as const)
      physical.on(event, (client) => pool.emit(event, client));
    for (const event of ['error', 'release'] as const)
      physical.on(event, (error, client) => pool.emit(event, error, client));
  }
  for (const key of ['totalCount', 'idleCount', 'expiredCount', 'waitingCount'] as const)
    Object.defineProperty(pool, key, { get: () => all.reduce((count, part) => count + part[key], 0) });
  Object.defineProperties(pool, {
    ending: { get: () => all.some((part) => part.ending) },
    ended: { get: () => all.every((part) => part.ended) },
  });
  pool.connect = ((callback?: Parameters<Pool['connect']>[0]) => {
    const owner = pools[scope.getStore()?.lane ?? 'ordinary'];
    return callback ? owner.connect(callback) : owner.connect();
  }) as Pool['connect'];
  pool.end = ((callback?: (error?: Error) => void) => {
    const closing = Promise.allSettled(all.map((part) => part.end())).then((results) => {
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
    });
    if (!callback) return closing;
    void closing.then(() => callback(), callback);
  }) as Pool['end'];
  return pool;
}

/** Only a separate pool promises dedicated write sessions on this listener. */
export function httpWriteSessions(pool: Pool): number | undefined {
  return splits.get(pool)?.pools.write.options.max;
}

/** Elysia resolves the mounted operation inside dispatch. Bind a new cell for
 * each invocation before its first await so concurrent siblings never share it. */
export function httpPoolRequests(pool: Pool) {
  const split = splits.get(pool);
  if (!split) return undefined;
  return {
    run<T>(handle: () => T): T {
      return split.scope.run({ lane: 'ordinary' }, handle);
    },
    select(method: string, search: boolean) {
      const visit = split.scope.getStore();
      if (!visit) return;
      const read = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
      visit.lane = search ? 'search' : read ? 'ordinary' : 'write';
    },
  };
}

/** Lease all configured slots concurrently through the same public connection
 * API used by the application. A failed boot still releases every acquisition. */
export async function fillPool(pool: Pool): Promise<void> {
  const split = splits.get(pool);
  const opening = split
    ? (['ordinary', 'search', 'write'] as const).flatMap((lane) =>
        split.scope.run({ lane }, () => Array.from({ length: split.pools[lane].options.max }, () => pool.connect())),
      )
    : Array.from({ length: pool.options.max }, () => pool.connect());
  const results = await Promise.allSettled(opening);
  for (const result of results) {
    if (result.status === 'fulfilled') result.value.release();
  }
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}
