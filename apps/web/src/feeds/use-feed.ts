import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { shellFollowingQueryKey } from '../library/mine-following-refresh';
import { getLocale } from '../paraglide/runtime.js';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { mergePages, type FeedDefinition, type FeedPage, type Frontier } from './model';
import {
  address,
  appendActivity,
  firstPosition,
  offered,
  targetPosition,
  type Batch,
  type Movement,
  type Position,
  type Reading,
} from './reading';

const operations = ['follow.list', 'collection_member.list', 'collection.get'] as const;

export type ReadingOrigin = { scope: string; position: Position; before?: Position; after?: boolean };
type Refusal = null | 'stale';
type Mode = 'shortcuts' | 'sources' | 'continuous' | 'pages';

export function useFeed(feed: FeedDefinition, mode: Mode, resume?: ReadingOrigin) {
  const locale = getLocale();
  const origin = useReaderCurrentOrigin('feeds:' + feed.id + ':' + locale, operations);
  const { subject, client } = origin;
  const indexes = [0, ...(feed.collectionId ? [1] : []), ...(feed.sources.includes('collections') ? [2] : [])];
  const active = () => indexes.every((i) => origin.current(i));
  const enabled = origin.hydrated && !!subject && indexes.every((i) => origin.allowed[i]) && !!origin.session.csrfToken;
  const scope = JSON.stringify([
    indexes.map((i) => origin.admissionKey(i)),
    locale,
    feed.id,
    feed.sources,
    feed.events,
    feed.collectionId,
    feed.collectionSources,
  ]);
  const preview = mode === 'sources' || mode === 'shortcuts';
  const start = resume?.scope === scope ? resume : undefined;
  const queryKey = [
    ...shellFollowingQueryKey(subject),
    'feeds',
    scope,
    preview ? mode : 'activity',
    origin.boundary.id,
  ];
  const intent = useRef<{ movement: Movement; guard?: (() => boolean) | undefined } | null>(null);

  async function read(position: Position, signal: AbortSignal): Promise<Batch | Refusal> {
    const { loadFeed } = await import('./actions');
    const token = origin.credential(0);
    assertReaderCurrent(active, signal);
    if (!subject || !token) throw new Error('Feed session unavailable');
    let cursor: Frontier = position.cursor ? JSON.parse(position.cursor) : {};
    const examined: FeedPage[] = [];
    const seen = new Set(position.trail.prior);
    for (;;) {
      seen.add(address(cursor));
      const page = await loadFeed({
        data: { subject, locale, feed, cursor, preview },
        headers: { 'X-CSRF-Token': token },
        signal,
      });
      assertReaderCurrent(active, signal);
      if (!page || page === 'stale') return page;
      examined.push(page);
      const populated = preview ? page.sources.length : page.entries.length;
      // Keep the existing two extra sparse reads. Never follow an exhausted or repeated frontier.
      const repeated = page.next && seen.has(address(page.next));
      if (populated || !page.next || repeated || page.partial || examined.length === 3)
        return { ...mergePages(examined), next: page.next, position, stalled: !!repeated };
      cursor = page.next;
    }
  }

  // One cancellable private query owns the whole mounted window. A Follow invalidation refreshes
  // the active selection without inheriting an in-flight navigation or cached rows from another visit.
  const query = useQuery(
    {
      queryKey,
      enabled,
      networkMode: 'always',
      gcTime: 0,
      retry: false,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }): Promise<Reading | Refusal> => {
        const cached = client.getQueryData<Reading | Refusal>(queryKey);
        const previous = cached === 'stale' ? null : cached;
        const pending = intent.current;
        intent.current = null;
        if (pending) {
          const { movement, guard } = pending;
          let page: Batch | Refusal;
          try {
            page = await read(movement.target, signal);
          } catch (error) {
            assertReaderCurrent(active, signal);
            if (!previous) throw error;
            return { ...previous, failed: movement.target };
          }
          if (!page || page === 'stale') return page;
          if (previous && guard && !guard()) return previous;
          return movement.append && previous ? appendActivity(previous, page) : { pages: [page] };
        }

        const first = previous?.pages[0]?.position ?? start?.position ?? firstPosition();
        const current = await read(first, signal);
        if (!current || current === 'stale') return current;
        const pages = [current];
        if (mode === 'continuous') {
          // Rebuild just the edge crossed by the returning viewport. A missing neighbor
          // cannot erase the confirmed opener. Refresh follows the newly supplied cursors.
          if (!previous && start?.before) {
            try {
              const before = await read(start.before, signal);
              if (!before || before === 'stale') return before;
              if (offered(before) === first.cursor) pages.unshift(before);
            } catch {
              assertReaderCurrent(active, signal);
            }
          }
          const count = previous ? previous.pages.length - 1 : start?.after ? 1 : 0;
          for (let i = 0; i < count; i++) {
            const last = pages.at(-1)!;
            const next = offered(last);
            if (!next || last.partial || !last.entries.length) break;
            const target = targetPosition(last.position, next, 'next');
            try {
              const page = await read(target, signal);
              if (!page || page === 'stale') return page;
              pages.push(page);
            } catch {
              assertReaderCurrent(active, signal);
              return { pages, failed: target };
            }
          }
        }
        return { pages };
      },
    },
    client,
  );

  const current = enabled && indexes.every((i) => origin.current(i, false));
  const data = current && !query.isError && query.data !== 'stale' ? (query.data ?? undefined) : undefined;
  const stale = current && query.data === 'stale';
  const last = data?.pages.at(-1);
  const position = last?.position ?? start?.position ?? firstPosition();

  function load(movement?: Movement, guard?: () => boolean) {
    if (!active() || intent.current || client.isFetching({ queryKey, exact: true })) return false;
    intent.current = movement ? { movement, guard } : null;
    void query.refetch({ cancelRefetch: false });
    return true;
  }

  function keepPage(page: Batch) {
    if (!active() || !data || client.getQueryData(queryKey) !== data) return;
    // Keep the read timestamp. Only the last batch offered the failed continuation.
    const failed = page === last && data.failed;
    client.setQueryData<Reading>(
      queryKey,
      { pages: [page], ...(failed && { failed }) },
      { updatedAt: query.dataUpdatedAt },
    );
  }

  return {
    query,
    enabled: current,
    unavailable: query.isError || query.data === null || stale,
    stale,
    scope,
    active,
    data,
    position,
    next: last && offered(last),
    load,
    keepPage,
  };
}

const collectionOperations = ['collection.list'] as const;
export function useCollectionOptions() {
  const locale = getLocale();
  const origin = useReaderCurrentOrigin('feed-collections:' + locale, collectionOperations);
  const { subject } = origin;
  const enabled = origin.hydrated && !!subject && !!origin.allowed[0] && !!origin.session.csrfToken;
  const query = useInfiniteQuery(
    {
      queryKey: ['feed-collections', origin.admissionKey(0), locale],
      enabled,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
      initialPageParam: null as string | null,
      queryFn: async ({ signal, pageParam }) => {
        const { feedCollections } = await import('./actions');
        const token = origin.credential(0);
        assertReaderCurrent(() => origin.current(0), signal);
        if (!subject || !token) throw new Error('Collection session unavailable');
        const page = await feedCollections({
          data: { subject, locale, cursor: pageParam },
          headers: { 'X-CSRF-Token': token },
          signal,
        });
        assertReaderCurrent(() => origin.current(0), signal);
        return page;
      },
      getNextPageParam: (page) => page.next,
    },
    origin.client,
  );
  return {
    query,
    enabled,
    items:
      enabled && origin.current(0, false) && (!query.isError || query.isFetchNextPageError)
        ? (query.data?.pages.flatMap((page) => page.items) ?? [])
        : [],
  };
}
