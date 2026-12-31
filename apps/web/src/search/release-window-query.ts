import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { browserObservation } from '../session';
import { workspaceAdmission, useReaderAddress, useReaderResponseOrigin, type ReaderOrigin } from '../session/reader';
import type { ParsedReleaseSearch } from './release-search';
import { releaseSearchQueryOptions } from './release-search-query';

import { searchLoaderResume } from './search-window/result-return';
import { useSearchResultResume } from './search-window/use-search-window';

function readingRequest(raw: Record<string, unknown>, resume?: { cursor: string | null }) {
  if (!resume) return raw;
  const { cursor: _address, ...criteria } = raw;
  return resume.cursor ? { ...criteria, cursor: resume.cursor } : criteria;
}

export function loadReleaseWindow(
  locale: string,
  raw: Record<string, unknown>,
  client: QueryClient,
  location: AnyRouter['state']['location'],
) {
  const reader = workspaceAdmission(client, []).read();
  const resume = searchLoaderResume(client, location, locale, reader.subject, reader.observation?.id);
  return client.fetchQuery(releaseSearchQueryOptions(locale, readingRequest(raw, resume), 'unknown')).then(() => null);
}

/** The loader reads once; the observer exposes only that current address and actual reader incarnation. */
export function useReleaseWindowQuery(locale: string, raw: Record<string, unknown>) {
  const client = useQueryClient();
  const router = useRouter({ warn: false });
  const store = browserObservation(client);
  const observation = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const readerKey = JSON.stringify(observation);
  const resume = useSearchResultResume(locale);
  const options = releaseSearchQueryOptions(locale, readingRequest(raw, resume), 'unknown');
  const query = useQuery({ ...options, staleTime: Infinity, refetchOnMount: false, refetchOnWindowFocus: false });
  const address = useReaderAddress(null, undefined, locale);
  const responseCurrent = useReaderResponseOrigin(client, options.queryKey, () => true);
  const key = JSON.stringify(options.queryKey);
  const readCount = () => client.getQueryState(options.queryKey)?.dataUpdateCount ?? 0;
  const lifetime = useRef({ key, readerKey, minimum: 0, refresh: false });
  if (lifetime.current.key !== key) lifetime.current = { key, readerKey, minimum: 0, refresh: false };
  else if (lifetime.current.readerKey !== readerKey)
    lifetime.current = { key, readerKey, minimum: readCount() + 1, refresh: true };
  const current = lifetime.current;
  useEffect(() => {
    client.removeQueries({
      queryKey: ['release-search'],
      type: 'inactive',
      predicate: (candidate) => JSON.stringify(candidate.queryKey) !== key,
    });
    return () => {
      client.removeQueries({ queryKey: options.queryKey, exact: true, type: 'inactive' });
    };
  }, [client, key]);
  const matches = () => {
    const location = router?.state.location;
    return (
      !location ||
      (location.pathname.replace(/\/$/, '').endsWith('/search/releases') &&
        JSON.stringify(location.search) === JSON.stringify(raw))
    );
  };
  useEffect(() => {
    if (!current.refresh || !matches()) return;
    current.refresh = false;
    void query.refetch({ cancelRefetch: true });
  }, [key, readerKey]);
  useEffect(() => {
    if (!router) return;
    return router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      const target = toLocation.pathname.replace(/\/$/, '').endsWith('/search/releases')
        ? JSON.stringify(releaseSearchQueryOptions(locale, toLocation.search, 'unknown').queryKey)
        : null;
      void client.cancelQueries({
        queryKey: ['release-search'],
        predicate: (candidate) => JSON.stringify(candidate.queryKey) !== target,
      });
    });
  }, [router, client, locale]);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void query.refetch({ cancelRefetch: true });
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [key, readerKey]);
  const origin = useRef<ReaderOrigin | null>(null);
  if (!origin.current || !origin.current.isCurrent()) {
    origin.current = {
      lifetime: {},
      isCurrent: () => matches() && address.isCurrent() && store.getSnapshot() === observation && responseCurrent(),
    };
  }
  const currentWindow = matches() && readCount() >= current.minimum && address.isCurrent();
  const [revealed, setRevealed] = useState<typeof current>();
  if (!query.isFetching && currentWindow) {
    const next = query.isSuccess && query.data.state.status === 'ready' ? current : undefined;
    if (revealed !== next) setRevealed(next);
  }
  const waiting = !currentWindow || (query.isFetching && revealed !== current);
  const criteria = JSON.stringify(Object.entries(raw).filter(([name]) => name !== 'cursor'));
  const form = useRef<{ criteria: string; parsed: ParsedReleaseSearch } | undefined>(undefined);
  if (query.data?.parsed) form.current = { criteria, parsed: query.data.parsed };
  const retainedForm = form.current?.criteria === criteria ? form.current.parsed : undefined;
  const retainedSearch = retainedForm ? { ...retainedForm.search } : undefined;
  if (retainedSearch) {
    delete retainedSearch.cursor;
    if (typeof raw.cursor === 'string') retainedSearch.cursor = raw.cursor;
  }
  const result =
    waiting || !query.data
      ? {
          ...query.data,
          state: { status: query.isError && !waiting ? ('unavailable' as const) : ('loading' as const) },
        }
      : query.data;
  return {
    result:
      result.parsed || !retainedForm
        ? result
        : {
            ...result,
            parsed: {
              ...retainedForm,
              search: retainedSearch!,
            },
          },
    reader: origin.current,
  };
}
