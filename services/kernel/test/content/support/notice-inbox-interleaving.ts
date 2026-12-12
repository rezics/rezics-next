import type { Pool, PoolClient } from 'pg';

type QueryInput = string | { text?: string };

function isPoolClient(client: unknown): client is PoolClient {
  return (
    typeof client === 'object' &&
    client !== null &&
    'query' in client &&
    typeof client.query === 'function' &&
    'release' in client &&
    typeof client.release === 'function'
  );
}

/** Runs a native transition after the first current bounded public-identity read in an Inbox request. */
export async function afterInboxActorProfile<T>(
  pool: Pool,
  transition: () => Promise<void>,
  read: () => Promise<T>,
): Promise<T> {
  // The interleaved request needs an independent connection while the
  // original actor read is paused.
  // Enter the second request from the caller's context so it cannot
  // inherit the paused Inbox request's read snapshot or admission scope.
  const start = Promise.withResolvers<void>();
  const transitionedRequest = start.promise.then(transition);
  const capacity = pool.options.max;
  pool.options.max = Math.max(capacity, 4);
  const originalDescriptor = Object.getOwnPropertyDescriptor(pool, 'connect');
  const originalConnect = pool.connect.bind(pool) as (...args: unknown[]) => unknown;
  let transitioned = false;
  const restorations = new Map<PoolClient, () => void>();

  Object.defineProperty(pool, 'connect', {
    configurable: true,
    writable: true,
    value: (...args: unknown[]) => {
      const connection = Reflect.apply(originalConnect, pool, args);
      if (args.length !== 0 || typeof connection !== 'object' || connection === null || !('then' in connection))
        return connection;
      return Promise.resolve(connection).then((client) => {
        if (!isPoolClient(client)) throw new TypeError('Expected a native Inbox query client');
        // Pool clients carry private driver state. Intercept only the query
        // method so nested requests retain the actual lease identity.
        if (restorations.has(client)) return client;
        const query = client.query;
        const descriptor = Object.getOwnPropertyDescriptor(client, 'query');
        restorations.set(client, () => {
          if (descriptor) Object.defineProperty(client, 'query', descriptor);
          else Reflect.deleteProperty(client, 'query');
        });
        Object.defineProperty(client, 'query', {
          configurable: true,
          writable: true,
          value: (...queryArgs: unknown[]) => {
            const input = queryArgs[0] as QueryInput;
            const text = typeof input === 'string' ? input : (input?.text ?? '');
            const actorProfile =
              !transitioned &&
              text.includes('WITH ORDINALITY') &&
              text.includes('FROM access.account') &&
              text.includes('operatorId');
            const result = Reflect.apply(query, client, queryArgs);
            if (!actorProfile || queryArgs.some((value) => typeof value === 'function')) return result;
            return Promise.resolve(result).then(async (value) => {
              transitioned = true;
              start.resolve();
              await transitionedRequest;
              return value;
            });
          },
        });
        return client;
      });
    },
  });

  try {
    const result = await read();
    if (!transitioned) throw new Error('Inbox actor identity read did not reach its interleaving point');
    return result;
  } finally {
    for (const restore of restorations.values()) restore();
    pool.options.max = capacity;
    if (originalDescriptor) Object.defineProperty(pool, 'connect', originalDescriptor);
    else Reflect.deleteProperty(pool, 'connect');
  }
}
