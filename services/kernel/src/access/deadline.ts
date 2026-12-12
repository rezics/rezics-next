import type { QueryConfig } from 'pg';
import { boundedReadCoversDeadline } from '../database/bounded-read-lifetime.ts';
import type { AccessClient } from '../request/access.ts';
import { bindBookGlobalPeerRead } from './global-read-preparation.ts';
import { AuthenticationError } from './contract/index.ts';
import { AccessUnavailableError, throwAccessUnavailable } from './unavailable.ts';

const invalid = () => new AuthenticationError(401, 'Bearer error="invalid_token"');

export function remaining(deadline: number): number {
  if (!Number.isFinite(deadline)) throw invalid();
  if (Date.now() >= deadline) throw new AccessUnavailableError('deadline');
  return Math.max(1, Math.floor(deadline - Date.now()));
}

/** Also bounds pool queueing and transports that do not honor AbortSignal. */
export function within<T>(deadline: number, work: () => Promise<T>): Promise<T> {
  return boundWork(deadline, work, false);
}

async function boundWork<T>(deadline: number, work: () => Promise<T>, boundTransport: boolean): Promise<T> {
  const ms = remaining(deadline);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const pending = Promise.resolve().then(work);
    const result = boundTransport
      ? await pending
      : await Promise.race([
          pending,
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => reject(new AccessUnavailableError('deadline')), ms);
          }),
        ]);
    remaining(deadline);
    return result;
  } catch (error) {
    throwAccessUnavailable(error, deadline);
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const readClients = new WeakMap<AccessClient, object>();

/** Match only this live checkout and deadline wrappers minted from it during
 * the callback. Derived objects and earlier wrappers do not inherit this
 * binding. This carries no authorization or deadline extension. */
export async function withDeadlineClientOrigin<T>(
  client: AccessClient,
  use: (matches: (candidate: AccessClient) => boolean) => Promise<T>,
): Promise<T> {
  if (readClients.has(client)) return use(() => false);
  const origin = {};
  readClients.set(client, origin);
  try {
    return await use((candidate) => readClients.get(client) === origin && readClients.get(candidate) === origin);
  } finally {
    readClients.delete(client);
  }
}

/** Preserve pg's decoding capabilities when wrapping reylo's query transport. */
export function deadlineClient(client: AccessClient, deadline: number): AccessClient {
  const bounded = Object.create(client) as AccessClient;
  const boundTransport = boundedReadCoversDeadline(client, deadline);
  bounded.query = ((query: QueryConfig | string, values?: unknown[]) => {
    const config = {
      ...(typeof query === 'string' ? { text: query, values: values ?? [] } : query),
      query_timeout: remaining(deadline),
    };
    return boundWork(deadline, () => client.query(config), boundTransport);
  }) as AccessClient['query'];
  const origin = readClients.get(client);
  if (origin) readClients.set(bounded, origin);
  bindBookGlobalPeerRead(client, bounded);
  return bounded;
}
