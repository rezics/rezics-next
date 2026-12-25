import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useRef, useState, type MouseEvent } from 'react';
import { browserObservation, type BrowserObservationSnapshot } from '../session/observation';

type Row = { id: string; index: number; destination?: boolean };
type Visit = { key: string; href: string; offset?: number; pages: string[]; row: Row };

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
  const returnTo = useRef<Row | null>(visit.arrival?.row ?? null);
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
      last.set(owner, { key, href, row, ...(offset === undefined ? { pages: pages.slice(-20) } : { pages, offset }) });
    void router.navigate({ href: address });
  }
  return { pages, setPages, returnTo, remember, initialOffset: visit.arrival?.offset ?? 0 };
}
