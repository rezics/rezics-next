import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import { withSingleCommandAttempt } from '../command/command.ts';
import { withBoundedReadLifetime } from '../database/bounded-read-lifetime.ts';
import { withConnection, discardConnection } from '../database/pool.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import type { DiscoveryMetadataProducer, DiscoveryMetadataProducers } from './discovery-api.ts';
import { SearchUnavailableError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';

/** Absolute admission deadline, including time spent waiting for the supervisor. */
export type SearchTurnContext = Readonly<{ deadline?: number; signal?: AbortSignal }>;

export const SEARCH_TURN_MS = 30_000;
const searchTurns = new AsyncLocalStorage<SearchTurn>();
const pendingSearchCheckouts = new WeakMap<Pool, number>();
export type SearchTurn = ReturnType<typeof admitSearchTurn>;

/** Admission belongs to the caller, before queueing. Closing a turn never renews its deadline. */
export function admitSearchTurn(context: SearchTurnContext = {}) {
  const requestedDeadline = context.deadline ?? deadlineFor(SEARCH_TURN_MS);
  if (!Number.isFinite(requestedDeadline)) throw new RangeError('Search turn deadline must be finite');
  // An explicit maintenance deadline cannot renew an earlier ambient request.
  const deadline = Math.min(requestedDeadline, deadlineFor(Math.max(1, requestedDeadline - Date.now())));
  const outside: <T>(work: () => T) => T = searchTurns.getStore()?.outside ?? AsyncLocalStorage.snapshot();
  const expired = new SearchUnavailableError('Search maintenance deadline expired');
  const controller = new AbortController();
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => controller.abort(context.signal?.reason ?? expired);
  if (context.signal?.aborted) cancel();
  else context.signal?.addEventListener('abort', cancel, { once: true });
  const expire = () => {
    if (Date.now() >= deadline) controller.abort(expired);
    else timer = setTimeout(expire, Math.min(2_147_483_647, Math.max(1, deadline - Date.now())));
  };
  expire();
  const check = () => {
    if (controller.signal.aborted) throw controller.signal.reason;
    if (closed || Date.now() >= deadline) throw expired;
  };
  const call = async <T>(work: () => Promise<T>): Promise<T> => {
    check();
    // Await physical settlement. A caller's cancellation is not evidence that native work stopped.
    const value = await work();
    check();
    return value;
  };
  const requestOptions = (options?: SearchRequestOptions): SearchRequestOptions => {
    check();
    return {
      ...options,
      timeoutMs: Math.min(options?.timeoutMs ?? Infinity, Math.max(1, Math.floor(deadline - Date.now()))),
      signal: options?.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal,
    };
  };
  return {
    deadline,
    signal: controller.signal,
    outside,
    check,
    call,
    search(search: OpenSearch): OpenSearch {
      return {
        request<T>(
          method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
          path: string,
          body?: unknown,
          options?: SearchRequestOptions,
        ) {
          return call(() => search.request<T>(method, path, body, requestOptions(options)));
        },
        bulk<T>(lines: readonly unknown[], options?: SearchRequestOptions) {
          return call(() => search.bulk<T>(lines, requestOptions(options)));
        },
        ...(search.bulkRaw
          ? {
              bulkRaw<T>(body: string, options?: SearchRequestOptions) {
                return call(() => search.bulkRaw!<T>(body, requestOptions(options)));
              },
            }
          : {}),
        ...(search.verifyRefreshedSource
          ? {
              verifyRefreshedSource: (
                ...[expected, options]: Parameters<NonNullable<OpenSearch['verifyRefreshedSource']>>
              ) => call(() => search.verifyRefreshedSource!(expected, requestOptions(options))),
            }
          : {}),
      };
    },
    close() {
      closed = true;
      clearTimeout(timer);
      context.signal?.removeEventListener('abort', cancel);
    },
  };
}

export function runSearchTurn<T>(turn: SearchTurn, work: () => Promise<T>): Promise<T> {
  return searchTurns.run(turn, () =>
    withRequestDeadline(turn.deadline, () => withSingleCommandAttempt(() => turn.call(work))),
  );
}

/** Relays own their lifetime; do not capture a maintenance deadline in their asynchronous scans. */
export function outsideSearchTurn<T>(work: () => T): T {
  const run = () => searchTurns.exit(() => withRequestDeadline(Date.now() + SEARCH_TURN_MS, work));
  // Restore all caller contexts, including command retry policy, before starting long-lived work.
  const turn = searchTurns.getStore();
  return turn ? turn.outside(run) : run();
}

export async function withSearchTurn<T>(
  context: SearchTurnContext | undefined,
  work: (turn: SearchTurn) => Promise<T>,
) {
  const parent = searchTurns.getStore();
  if (parent && context === undefined) return parent.call(() => work(parent));
  const turn = admitSearchTurn({
    ...context,
    ...(parent
      ? {
          deadline: Math.min(parent.deadline, context?.deadline ?? Infinity),
          signal: context?.signal ? AbortSignal.any([parent.signal, context.signal]) : parent.signal,
        }
      : {}),
  });
  try {
    return await runSearchTurn(turn, () => work(turn));
  } finally {
    turn.close();
  }
}

/** Check native boundaries without changing the Pool identity or pretending to cancel an unsupported owner. */
export async function searchTurnCall<T>(work: () => Promise<T>): Promise<T> {
  const turn = searchTurns.getStore();
  return turn ? turn.call(work) : work();
}

/** Long-lived transports use the current turn only while maintenance is actually calling them. */
export function searchForTurn(search: OpenSearch): OpenSearch {
  return searchTurns.getStore()?.search(search) ?? search;
}

/** A producer may outlive this turn when installed in a relay. Resolve the context at each call. */
export function searchTurnMetadataProducers(
  producers: DiscoveryMetadataProducers,
  purpose?: 'population',
): DiscoveryMetadataProducers {
  return Object.fromEntries(
    Object.entries(producers).flatMap(([kind, producer]) => {
      if (!producer) return [];
      const readEmptyPositions = producer.readEmptyPositions?.bind(producer);
      const readEmptyStamps = producer.readEmptyStamps?.bind(producer);
      return [
        [
          kind,
          {
            ...producer,
            readiness: (requested?: 'population') => searchTurnCall(() => producer.readiness(purpose ?? requested)),
            page: (...args: Parameters<DiscoveryMetadataProducer['page']>) =>
              searchTurnCall(() => producer.page(...args)),
            read: (...args: Parameters<DiscoveryMetadataProducer['read']>) =>
              searchTurnCall(() => producer.read(...args)),
            position: (partition: number) => searchTurnCall(() => producer.position(partition)),
            ...(readEmptyPositions && {
              readEmptyPositions: (partitions: readonly number[]) =>
                searchTurnCall(() => readEmptyPositions(partitions)),
            }),
            ...(readEmptyStamps && {
              readEmptyStamps: (partitions: readonly number[]) => searchTurnCall(() => readEmptyStamps(partitions)),
            }),
          },
        ] as const,
      ];
    }),
  );
}

/** Only local SQL uses a bounded client. Every native owner still receives the original Pool. */
export async function withSearchConnection<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const turn = searchTurns.getStore();
  if (!turn) return withConnection(pool, work);
  turn.check();
  let acquired = false;
  let checkout: Promise<unknown> | undefined;
  let body: Promise<T> | undefined;
  const failure = (error: unknown) => (error instanceof Error ? error : new Error('Search session became uncertain'));
  try {
    return await withBoundedReadLifetime(
      (read) => {
        turn.check();
        const pending = pendingSearchCheckouts.get(pool) ?? 0;
        if (pending >= (pool.options.max ?? 10))
          throw new SearchUnavailableError('Search maintenance checkouts are still pending');
        pendingSearchCheckouts.set(pool, pending + 1);
        const acquiredOrFailed = () => {
          const left = (pendingSearchCheckouts.get(pool) ?? 1) - 1;
          if (left) pendingSearchCheckouts.set(pool, left);
          else pendingSearchCheckouts.delete(pool);
        };
        const operation = withConnection(pool, async (raw) => {
          acquired = true;
          acquiredOrFailed();
          try {
            turn.check();
            return await read(raw);
          } catch (error) {
            // Also covers a lost BEGIN/COMMIT or advisory-lock response, even between queries.
            discardConnection(raw, failure(error));
            throw error;
          } finally {
            // If engine work holds a session lock, keep it until that work actually settles.
            // A retired query facade prevents the continuation from dispatching another statement.
            await body?.catch(() => undefined);
          }
        }).finally(() => {
          if (!acquired) acquiredOrFailed();
        });
        checkout = operation;
        return operation;
      },
      discardConnection,
      turn.deadline,
      (client) => {
        const guarded = Object.create(client) as PoolClient;
        guarded.query = new Proxy(client.query, {
          apply(query, _receiver, args: unknown[]) {
            turn.check();
            return Reflect.apply(query, client, args);
          },
        });
        body = turn.call(() => work(guarded));
        return body;
      },
      {
        deadlineError: () => new SearchUnavailableError('Search maintenance database deadline expired'),
        isUncertainSettledQueryError: () => true,
        isUncertainWorkError: () => true,
      },
    );
  } finally {
    // Successful local reads close before an owner can check out from the same Pool (including max=1).
    // A late checkout has no dispatched work; its callback checks the retired lifetime and releases it.
    if (acquired) await checkout?.catch(() => undefined);
  }
}

export function checkSearchTurn(): void {
  searchTurns.getStore()?.check();
}
