import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useRef, useState, type MouseEvent } from 'react';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor } from '../search/visited-pages';
import { browserObservation, type BrowserObservationSnapshot } from '../reader/lifetime/index';

type Row = { id: string; index: number; filter?: string };
type Positions = Map<number, { requested: string | undefined; reached: string }>;
type Visit = { key: string; href: string; offset?: number; pages: string[]; row: Row; positions?: Positions };

// Never serialize a private list cursor or selected record into the source address.
const last = new WeakMap<BrowserObservationSnapshot, Visit>();

export function useRecordVisit() {
  const router = useRouter();
  const source = browserObservation(useQueryClient());
  const [visit] = useState(() => {
    const owner = source.getSnapshot();
    const { href, state } = router.history.location;
    const saved = owner.state === 'signed-in' ? last.get(owner) : undefined;
    const arrival = saved && saved.key === state.__TSR_key && saved.href === href ? saved : undefined;
    return { owner, href, key: state.__TSR_key, arrival };
  });
  const [pages, setPages] = useState<string[]>(visit.arrival?.pages ?? []);
  const positions = useRef<Positions>(new Map(visit.arrival?.positions));
  const returnTo = useRef<Row | null>(visit.arrival?.row ?? null);
  // A skipped window replaces its requested address without changing the query
  // key during the read. Retry and Back see the exact interrupted or visible group.
  function address(offset: number, requested: string | undefined) {
    const stored = positions.current.get(offset);
    return stored && stored.requested === requested ? stored.reached : requested;
  }
  async function readWindow<T>(
    signal: AbortSignal,
    { offset, cursor, prior }: { offset: number; cursor: string | undefined; prior: readonly (string | undefined)[] },
    read: (cursor: string | undefined) => Promise<T>,
    empty: (page: T) => boolean,
    next: (page: T) => string | null | undefined,
  ): Promise<T> {
    const { value, history } = await readSparseWindows({
      cursor: address(offset, cursor) ?? null,
      signal,
      prior,
      read: (position) => {
        if (position && position !== cursor) positions.current.set(offset, { requested: cursor, reached: position });
        return read(position ?? undefined);
      },
      next: (page) => (empty(page) ? next(page) : null),
    });
    const offered = next(value);
    if (offered != null && (!offered || prior.includes(offered) || seenCursor(history, offered)))
      throw new Error('Invalid record continuation');
    return value;
  }
  function remember(event: MouseEvent<HTMLAnchorElement>, row: Row, offset?: number) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      event.defaultPrevented
    )
      return;
    const address = event.currentTarget.getAttribute('href');
    if (!address) return;
    event.preventDefault();
    const { owner, key, href } = visit;
    const location = router.history.location;
    if (source.getSnapshot() !== owner || location.state.__TSR_key !== key || location.href !== href) return;
    if (key && owner.state === 'signed-in')
      last.set(owner, {
        key,
        href,
        row,
        ...(offset === undefined
          ? { pages: pages.slice(-20) }
          : { pages, offset, positions: new Map(positions.current) }),
      });
    void router.navigate({ href: address });
  }
  return {
    pages,
    setPages,
    positions,
    address,
    readWindow,
    returnTo,
    remember,
    initialOffset: visit.arrival?.offset ?? 0,
  };
}
