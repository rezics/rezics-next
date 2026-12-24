import { useInfiniteQuery } from '@tanstack/react-query';
import { shellFollowingQueryKey } from '../library/mine-following-refresh';
import { getLocale } from '../paraglide/runtime.js';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { mergePages, type FeedDefinition, type FeedPage, type Frontier } from './model';

const operations = ['follow.list', 'collection_member.list', 'collection.get'] as const;

export type ActivityOrder = 'new' | 'oldest' | 'title';
export type FeedReturn = { order: ActivityOrder; key: string; scope: string; cursor: Frontier };

export function useFeed(feed: FeedDefinition, preview = false, resume?: FeedReturn) {
  const locale = getLocale();
  const origin = useReaderCurrentOrigin('feeds:' + feed.id + ':' + locale, operations);
  const { subject } = origin;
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
  const first = resume?.scope === scope && Object.keys(resume.cursor).length ? resume.cursor : undefined;
  const query = useInfiniteQuery(
    {
      queryKey: [...shellFollowingQueryKey(subject), 'feeds', scope, preview, first],
      enabled,
      gcTime: 0,
      retry: false,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      initialPageParam: first ?? ({} as Frontier),
      queryFn: async ({ signal, pageParam }) => {
        const { loadFeed } = await import('./actions');
        const token = origin.credential(0);
        assertReaderCurrent(active, signal);
        if (!subject || !token) throw new Error('Feed session unavailable');
        let cursor = pageParam;
        const examined: FeedPage[] = [];
        // Move past sparse Follow or Collection windows without an unbounded automatic scan.
        for (let attempt = 0; ; attempt++) {
          const page = await loadFeed({
            data: { subject, locale, feed, cursor, preview },
            headers: { 'X-CSRF-Token': token },
            signal,
          });
          assertReaderCurrent(active, signal);
          examined.push(page);
          const populated = preview ? page.sources.length : page.entries.length;
          if (populated || !page.next || page.partial || attempt === 2)
            return { ...mergePages(examined), next: page.next, request: pageParam };
          cursor = page.next;
        }
      },
      getNextPageParam: (page) => page.next,
    },
    origin.client,
  );
  const current = enabled && indexes.every((i) => origin.current(i, false));
  const pages = current && (!query.isError || query.isFetchNextPageError) ? query.data?.pages : undefined;
  return { query, enabled, scope, active, resumed: !!first, data: pages ? mergePages(pages) : null };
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
