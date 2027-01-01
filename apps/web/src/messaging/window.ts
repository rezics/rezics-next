import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
  type QueryClient,
  type QueryFilters,
} from '@tanstack/react-query';
import { useState } from 'react';
import type { Page, Result } from './model';

const refreshInterval = 10_000;
// Bound both React Query's sequential refresh and the messages or conversations retained by the reader.
export const messagingWindowPages = 4;
const newerPositions = 8;
export type MessagingReturn = { newer: (() => void) | undefined; latest: () => void };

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
  if (result.kind === 'unavailable' || (cursor && result.kind === 'ready' && result.data.next === cursor))
    throw new Error('Messaging window unavailable');
  return { cursor, result };
}

export function useMessagingWindow<T extends Page<unknown>>(
  key: readonly unknown[],
  read: (cursor: string | null, signal: AbortSignal) => Promise<Result<T>>,
) {
  // The parent remounts this reader on a change of visit, conversation or membership.
  const [position, setPosition] = useState({ start: null as string | null, newer: [] as string[], visit: 0 });
  const cache = useQueryClient();
  const queryKey = [...key, position.visit];
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: position.start,
    maxPages: messagingWindowPages,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) => readMessagingWindowPage(pageParam, read, signal),
    getNextPageParam: (page, pages) => {
      const next = page.result.kind === 'ready' ? page.result.data.next : null;
      return next && !pages.some((prior) => prior.cursor === next) ? next : undefined;
    },
    gcTime: 0,
    retry: false,
    // Reconcile moved inbox rows and redactions with complete pages. Spread background work over the loaded window.
    refetchInterval: (query) => refreshInterval * (query.state.data?.pages.length || 1),
  });
  useLoadingFeedback(query.isFetchingNextPage || query.isPlaceholderData);
  const pages = query.data?.pages ?? [];
  const fault = pages.find((page) => page.result.kind === 'closed' || page.result.kind === 'denied');
  const first = fault?.result ?? pages[0]?.result ?? (query.isError ? { kind: 'unavailable' as const } : undefined);
  const data = pages.flatMap((page) => (page.result.kind === 'ready' ? [page.result.data] : []));
  const last = pages.at(-1);
  const olderError = !fault && (query.isFetchNextPageError || last?.result.kind === 'invalid');
  const away = !!(pages[0]?.cursor ?? position.start) || last?.result.kind === 'invalid';

  async function more() {
    if (query.isFetching) return;
    const first = pages[0]?.cursor;
    const result = await query.fetchNextPage({ cancelRefetch: false });
    if (
      !first ||
      pages.length !== messagingWindowPages ||
      !result.isSuccess ||
      result.data.pages[0]?.cursor !== pages[1]?.cursor
    )
      return;
    setPosition((prior) =>
      prior.visit !== position.visit ? prior : { ...prior, newer: [...prior.newer, first].slice(-newerPositions) },
    );
  }

  const returns: MessagingReturn | undefined =
    away && !fault
      ? {
          newer: position.newer.length
            ? () =>
                setPosition({
                  start: position.newer.at(-1)!,
                  newer: position.newer.slice(0, -1),
                  visit: position.visit + 1,
                })
            : undefined,
          latest: () => setPosition({ start: null, newer: [], visit: position.visit + 1 }),
        }
      : undefined;
  return {
    first,
    data,
    olderError,
    returns,
    advance: {
      cursor: last?.cursor ?? null,
      next: query.hasNextPage && last?.result.kind === 'ready' ? last.result.data.next : null,
      visit: position.visit,
      pages: pages.length,
      failed: !!fault || olderError || query.isError,
      busy: query.isFetching || query.isPlaceholderData,
      current: () => {
        const state = cache.getQueryState(queryKey);
        return (
          state?.fetchStatus === 'idle' &&
          state.status === 'success' &&
          !state.isInvalidated &&
          state.data === query.data
        );
      },
    },
    hasMore: query.hasNextPage,
    loadingMore: query.isFetchingNextPage || query.isPlaceholderData,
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
