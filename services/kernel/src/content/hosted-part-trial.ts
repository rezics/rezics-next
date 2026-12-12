// Disposable connected-Web measurement only. No values, actor data or query text leave the native process.
import { AsyncLocalStorage } from 'node:async_hooks';
import type { AccessClient } from '../request/access.ts';

export type PartTrial = {
  arm: 'scalar' | 'batch';
  started: number;
  closed: number;
  sql: number;
  readMs: number;
  handleMs: number;
};
export const partTrial = new AsyncLocalStorage<PartTrial>();

export async function measurePartPath<T>(
  observation: PartTrial,
  client: AccessClient,
  collect: (metered: AccessClient) => Promise<T>,
): Promise<T> {
  observation.started++;
  const begin = performance.now();
  const metered: AccessClient = {
    query: ((...args: unknown[]) => {
      observation.sql++;
      return Reflect.apply(client.query, client, args);
    }) as AccessClient['query'],
  };
  try {
    return await collect(metered);
  } finally {
    observation.readMs += performance.now() - begin;
  }
}
