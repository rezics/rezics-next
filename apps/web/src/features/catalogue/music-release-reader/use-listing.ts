import { useEffect, useRef, useState } from 'react';
import { loadMusicRelease } from './actions';
import { currentPressing } from './pressing';
import { appendListing, startListing, trackMatcher, type Entry, type Pressing } from './track-order';

export const searchPages = 5;

export function useListing(
  edition: Pressing,
  { album, locale, threshold }: { album: string; locale: string; threshold: number },
  query: string,
) {
  const [list, setList] = useState(startListing);
  const [request, setRequest] = useState<{ remaining: number; term: string } | 'failed' | 'ready'>({
    remaining: 1,
    term: '',
  });
  const state = typeof request === 'string' ? request : 'reading';
  const [checked, check] = useState<Entry>();
  const origin = useRef<HTMLButtonElement>(null);
  const search = typeof request !== 'string' && request.term;
  const cancelled = !!search && search !== query;

  useEffect(() => {
    if (typeof request === 'string') return;
    if (cancelled) {
      setRequest('ready');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const data = list.next ? { ...edition.address, cursor: list.next } : edition.address;
    void loadMusicRelease({ data, signal }).then(
      (page) => {
        if (signal.aborted) return;
        if (!page.ok && page.reason === 'unavailable') {
          setRequest('failed');
          return;
        }
        const next =
          page.ok && currentPressing(page, data, edition.membership, album, threshold)
            ? appendListing(list, page, threshold, locale)
            : undefined;
        if (!next) {
          edition.retire();
          return;
        }
        setList(next);
        const more =
          request.remaining > 1 &&
          next.next &&
          !next.limited &&
          !next.entries.slice(list.entries.length).some(trackMatcher(request.term, locale));
        setRequest(more ? { ...request, remaining: request.remaining - 1 } : 'ready');
      },
      () => {
        if (!signal.aborted) setRequest('failed');
      },
    );
    return () => controller.abort();
  }, [album, edition, list, locale, request, threshold, cancelled]);
  const find = query && state === 'ready';
  return {
    edition,
    list,
    state,
    checked,
    check,
    origin,
    find,
    read: () => setRequest({ remaining: find ? searchPages : 1, term: find ? query : '' }),
  };
}

export type Side = ReturnType<typeof useListing>;
