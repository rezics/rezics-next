import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { savedFeedPosition, type FeedPlace } from './reading-place';
import { firstPosition, previousPosition, targetPosition, type Position } from './feed-trail';
import { shellFollowingQueryKey } from '../library/mine-following-refresh';
import { getLocale } from '../paraglide/runtime.js';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { mergePages, type FeedDefinition, type FeedPage, type Frontier } from './model';
import { address, appendActivity, offered, prependActivity, type Batch, type Movement, type Reading } from './reading';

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
  const definition = [locale, feed.id, feed.sources, feed.events, feed.collectionId, feed.collectionSources];
  const scope = JSON.stringify([indexes.map((i) => origin.admissionKey(i)), definition]);
  const preview = mode === 'sources' || mode === 'shortcuts';
  const placeScope = enabled && !preview ? JSON.stringify(['personal', subject, definition]) : undefined;
  const saved = useMemo(() => savedFeedPosition(placeScope), [placeScope]);
  function neighbors(position: FeedPlace): ReadingOrigin {
    const before = position.before && previousPosition(position);
    return { scope, position, ...(before && { before }), ...(position.after && { after: true }) };
  }
  const start = resume?.scope === scope ? resume : saved && neighbors(saved);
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
    let cursor: Frontier;
    try {
      cursor = position.cursor ? JSON.parse(position.cursor) : {};
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return 'stale';
    } catch {
      return 'stale';
    }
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
      if (
        populated ||
        !page.next ||
        repeated ||
        page.partial ||
        examined.length === 3 ||
        (typeof document !== 'undefined' && (document.hidden || navigator.onLine === false))
      )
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
        const movement = pending?.movement;
        const first = movement?.target ?? previous?.pages[0]?.position ?? start?.position ?? firstPosition();
        let current: Batch | Refusal;
        try {
          current = await read(first, signal);
        } catch (error) {
          assertReaderCurrent(active, signal);
          if (!previous || !movement) throw error;
          if (movement.prepend) return { ...previous, previousFailed: first };
          if (movement.append) return { ...previous, failed: first };
          return { ...previous, replaceFailed: first };
        }
        if (!current || current === 'stale') return current;
        if (previous && pending?.guard && !pending.guard()) return previous;
        if (previous && movement?.prepend) return prependActivity(previous, current);
        if (previous && movement?.append) return appendActivity(previous, current);
        const restore = movement ? neighbors(first) : !previous ? start : undefined;
        const pages = [current];
        if (mode === 'continuous') {
          // Rebuild just the edge crossed by the returning viewport. A missing neighbor
          // cannot erase the confirmed opener. Refresh follows the newly supplied cursors.
          if (restore?.before) {
            try {
              const before = await read(restore.before, signal);
              if (!before || before === 'stale') return before;
              if (offered(before) === first.cursor) pages.unshift(before);
            } catch {
              assertReaderCurrent(active, signal);
            }
          }
          const count = previous && !movement ? previous.pages.length - 1 : restore?.after ? 1 : 0;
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

  const resumeDocument = useEffectEvent(() => {
    if (!active()) return;
    const target = savedFeedPosition(placeScope) ?? data?.pages[0]?.position ?? firstPosition();
    intent.current = { movement: { target, append: false } };
    void client.resetQueries({ queryKey, exact: true });
  });
  useEffect(() => {
    if (!enabled || mode === 'shortcuts') return;
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) resumeDocument();
    };
    window.addEventListener('pageshow', show);
    return () => window.removeEventListener('pageshow', show);
  }, [enabled, mode]);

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
    viewer: current ? subject : undefined,
    enabled: current,
    unavailable: query.isError || query.data === null || stale,
    denied: query.data === null,
    stale,
    placeScope,
    async readHead(signal: AbortSignal, visible: (items: Batch['entries']) => string[]) {
      const page = await read(firstPosition(), signal);
      if (!active() || client.getQueryData(queryKey) !== data) return;
      if (page === null) return 'denied' as const;
      if (page !== 'stale' && !page.partial) return visible(page.entries);
    },
    onRefused() {
      if (active() && client.getQueryData(queryKey) === data) client.setQueryData(queryKey, null);
    },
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
