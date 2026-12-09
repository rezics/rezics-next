import type { QueryConfig } from 'pg';
import { boundedReadCoversDeadline } from '../database/bounded-read-lifetime.ts';
import type { AccessClient } from '../request/access.ts';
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

const deadlineClients = new WeakMap<AccessClient, AccessClient>();

/** Check custody without returning an unbounded client to the caller. */
export function usesAccessClient(client: AccessClient, original: AccessClient): boolean {
  return client === original || deadlineClients.get(client) === original;
}

/** Preserve pg's decoding capabilities when wrapping reylo's query transport. */
export function deadlineClient(client: AccessClient, deadline: number): AccessClient {
  const bounded = Object.create(client) as AccessClient;
  deadlineClients.set(bounded, client);
  const boundTransport = boundedReadCoversDeadline(client, deadline);
  bounded.query = ((query: QueryConfig | string, values?: unknown[]) => {
    const config = {
      ...(typeof query === 'string' ? { text: query, values: values ?? [] } : query),
      query_timeout: remaining(deadline),
    };
    return boundWork(deadline, () => client.query(config), boundTransport);
  }) as AccessClient['query'];
  return bounded;
}
