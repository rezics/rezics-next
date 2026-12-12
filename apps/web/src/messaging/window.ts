import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useInfiniteQuery, useQueryClient, type QueryClient, type QueryFilters } from '@tanstack/react-query';
import type { Page, Result } from './model';

const refreshInterval = 10_000;

export type WindowPage<T extends Page<unknown>> = { cursor: string | null; result: Result<T> };

/** A feed cursor can advance after affected active queries have read beyond the change. */
export async function refreshMessagingQueries(cache: QueryClient, filters: QueryFilters, signal: AbortSignal) {
  const active = { ...filters, type: 'active' as const };
  await cache.cancelQueries(active);
  if (signal.aborted) return false;
  await cache.invalidateQueries(filters, { throwOnError: true });
  return (
    !signal.aborted &&
    cache
      .getQueryCache()
      .findAll(active)
      .every(({ state }) => !state.isInvalidated && state.fetchStatus !== 'paused')
  );
}

export async function readMessagingWindowPage<T extends Page<unknown>>(
  cursor: string | null,
  read: (cursor: string | null, signal: AbortSignal) => Promise<Result<T>>,
  signal: AbortSignal,
): Promise<WindowPage<T>> {
  const result = await read(cursor, signal).catch(() => ({ kind: 'unavailable' as const }));
  // A temporary transport failure keeps the current visit and its outbox alive. Refusals retire data below.
  if (cursor === null && result.kind === 'unavailable') throw new Error('Messaging window unavailable');
  return { cursor, result };
}

export function useMessagingWindow<T extends Page<unknown>>(
  key: readonly unknown[],
  read: (cursor: string | null, signal: AbortSignal) => Promise<Result<T>>,
) {
  const cache = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => readMessagingWindowPage(pageParam, read, signal),
    getNextPageParam: (page) => (page.result.kind === 'ready' ? (page.result.data.next ?? undefined) : undefined),
    gcTime: 0,
    retry: false,
    // Reconcile moved inbox rows and redactions with complete pages. Spread background work over the loaded window.
    refetchInterval: (query) => refreshInterval * (query.state.data?.pages.length || 1),
  });
  useLoadingFeedback(query.isFetchingNextPage);
  const pages = query.data?.pages ?? [];
  const fault = pages.find((page) => page.result.kind === 'closed' || page.result.kind === 'denied');
  const first = fault?.result ?? pages[0]?.result ?? (query.isError ? { kind: 'unavailable' as const } : undefined);
  const data = pages.flatMap((page) => (page.result.kind === 'ready' ? [page.result.data] : []));
  const last = pages.at(-1);
  const olderError = !fault && !!last?.cursor && last.result.kind !== 'ready';

  async function more() {
    if (query.isFetching) return;
    if (olderError) {
      cache.setQueryData(key, {
        pages: pages.slice(0, -1),
        pageParams: query.data?.pageParams.slice(0, -1),
      });
    }
    await query.fetchNextPage({ cancelRefetch: false });
  }

  return {
    first,
    data,
    olderError,
    hasMore: query.hasNextPage || olderError,
    loadingMore: query.isFetchingNextPage,
    more,
    refresh: (cancelRefetch = false) => query.refetch({ cancelRefetch }),
  };
}

export function distinctById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
