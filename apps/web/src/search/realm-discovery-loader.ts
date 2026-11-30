import { QueryObserver, queryOptions, type QueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { isValidRealmDiscoveryPage, loadRealmDiscovery } from '../community/realm-discovery/source';
import type { RealmDiscoverySort, RealmDiscoveryState } from '../community/realm-discovery';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { readWithin } from '../kernel/read-deadline';
import type { SearchLoaderDeps } from './search-params';
import { hasResultSearchIntent } from './search-intent';
import { searchReadTimeout } from './search-read-timeout';

export type RealmDiscoveryPage = Exclude<RealmDiscoveryState, { kind: 'loading' }>;
export type RealmDiscoveryReadInput = Readonly<{ locale: string; sort: RealmDiscoverySort; cursor?: string }>;
export type RealmDiscoveryReader = (input: {
  data: RealmDiscoveryReadInput;
  signal: AbortSignal;
}) => Promise<RealmDiscoveryPage>;

const input = v.strictObject({
  locale: v.pipe(v.string(), v.minLength(1), v.maxLength(35)),
  sort: v.picklist(['all', 'popular', 'trending']),
  cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});

/** Existing server-function transport, delegating once to Content's original adapter. */
export const readRealmDiscovery = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<RealmDiscoveryPage> => {
    const signal = getRequest().signal;
    try {
      signal.throwIfAborted();
      const { kernelClient } = await import('../kernel/client');
      return await loadRealmDiscovery(kernelClient(data.locale), {
        sort: data.sort,
        limit: 20,
        ...(data.cursor !== undefined ? { cursor: data.cursor } : {}),
        ...(signal !== undefined ? { signal } : {}),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      return { kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
    }
  });

/** Browsing never substitutes for a query, selected scope, filter or advanced draft. */
export function isRealmDiscoverySearch(state: SearchLoaderDeps): boolean {
  return !state.invalidInput && !hasResultSearchIntent(state);
}

const injectedCacheScopes = new WeakMap<RealmDiscoveryReader, string>();
let nextInjectedCacheScope = 0;

/** Default anonymous locale/sort/page identity stays public; injected readers get a private cache token. */
function realmDiscoveryCacheScope(read: RealmDiscoveryReader): string {
  if (read === readRealmDiscovery) return 'anonymous';
  const existing = injectedCacheScopes.get(read);
  if (existing) return existing;
  const scope = `injected:${++nextInjectedCacheScope}`;
  injectedCacheScopes.set(read, scope);
  return scope;
}

/** One cache entry per anonymous locale/sort/page, with no background refills or automatic retries. */
export function realmDiscoveryQueryOptions(
  locale: string,
  sort: RealmDiscoverySort = 'popular',
  cursor?: string,
  read: RealmDiscoveryReader = readRealmDiscovery,
) {
  return queryOptions({
    queryKey: [
      'search',
      'realm-discovery-v1',
      realmDiscoveryCacheScope(read),
      'public-global',
      locale,
      sort,
      20,
      cursor ?? null,
    ],
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      try {
        return await readWithin(
          (requestSignal) =>
            read({
              data: { locale, sort, ...(cursor !== undefined ? { cursor } : {}) },
              signal: requestSignal,
            }),
          signal,
          searchReadTimeout,
        );
      } catch (error) {
        if (signal.aborted) throw error;
        return { kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' } satisfies RealmDiscoveryPage;
      }
    },
  });
}

/** Read through one cache observer so leaving a visit cancels only when no other consumer owns the query. */
export function readRealmDiscoveryQuery(
  client: QueryClient,
  locale: string,
  sort: RealmDiscoverySort,
  cursor: string | undefined,
  read: RealmDiscoveryReader,
  signal: AbortSignal,
): Promise<RealmDiscoveryPage> {
  signal.throwIfAborted();
  const observer = new QueryObserver(client, {
    ...realmDiscoveryQueryOptions(locale, sort, cursor, read),
    enabled: false,
  });
  const unsubscribe = observer.subscribe(() => {});
  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => rejectAbort(signal.reason);
  signal.addEventListener('abort', onAbort, { once: true });
  if (signal.aborted) onAbort();
  const request = observer.refetch({ cancelRefetch: false, throwOnError: true }).then((result) => {
    if (result.status !== 'success') throw result.error;
    return result.data;
  });
  return Promise.race([request, aborted]).finally(() => {
    signal.removeEventListener('abort', onAbort);
    unsubscribe();
  });
}

export type RealmDiscoveryWindow = Readonly<{
  state: RealmDiscoveryState;
  pending: boolean;
  retry: boolean;
  restart: boolean;
}>;

export const REALM_DISCOVERY_PAGE_SIZE = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A typed reader can still be injected by another caller, so admit its full runtime state. */
export function isAdmittedRealmDiscoveryState(value: unknown): value is RealmDiscoveryState {
  if (!isRecord(value)) return false;
  if (value.kind === 'ready') {
    const { kind: _kind, ...page } = value;
    return Object.keys(value).length === 3 && isValidRealmDiscoveryPage(page);
  }
  return (
    (value.kind === 'loading' || value.kind === 'unavailable' || value.kind === 'closed' || value.kind === 'restart') &&
    Object.keys(value).length === 1
  );
}

export function createRealmDiscoveryWindow(state: unknown): RealmDiscoveryWindow {
  return reduceRealmDiscovery(
    {
      state: { kind: 'loading' },
      pending: false,
      retry: false,
      restart: false,
    },
    state,
  );
}

/** Successful pages replace the finite window; pending and failed requests retain the accepted window. */
export function reduceRealmDiscovery(previous: RealmDiscoveryWindow, incoming: unknown): RealmDiscoveryWindow {
  if (!isAdmittedRealmDiscoveryState(incoming)) {
    if (previous.state.kind === 'ready') return requireRealmDiscoveryRestart(previous);
    return {
      state: previous.state.kind === 'closed' ? previous.state : { kind: 'unavailable' },
      pending: false,
      retry: previous.state.kind !== 'closed',
      restart: false,
    };
  }
  if (incoming.kind !== 'ready') {
    if (incoming.kind === 'loading')
      return {
        state: previous.state.kind === 'ready' ? previous.state : incoming,
        pending: true,
        retry: false,
        restart: false,
      };
    if (incoming.kind === 'closed') return { state: incoming, pending: false, retry: false, restart: false };
    if (incoming.kind === 'restart') {
      if (previous.state.kind === 'ready') return requireRealmDiscoveryRestart(previous);
      return { state: { kind: 'unavailable' }, pending: false, retry: true, restart: true };
    }
    return {
      state: previous.state.kind === 'ready' ? previous.state : incoming,
      pending: false,
      retry: true,
      restart: false,
    };
  }
  return { state: incoming, pending: false, retry: false, restart: false };
}

/** A broken continuation keeps the last accepted rows visible and turns Retry into a first-page restart. */
export function requireRealmDiscoveryRestart(previous: RealmDiscoveryWindow): RealmDiscoveryWindow {
  return { ...previous, pending: false, retry: true, restart: true };
}
