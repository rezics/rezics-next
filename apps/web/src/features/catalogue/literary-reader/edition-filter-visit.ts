import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useState, type MouseEvent } from 'react';
import { browserSessionOwner } from '../../../session/browser-state';
import type { EditionSelection } from '../edition-filters';

type Visit = { preparingReader: boolean; scope: string; cursor?: string | undefined; focus?: string | undefined };
export type EditionPick = { id: string; type: string; membership: string; returnTo: string };
type Handoff = {
  arrivalKey?: string;
  destination: string;
  selection?: EditionSelection | undefined;
  picks: EditionPick[];
};
export const comparisonLimit = 3;

// Only coordinates cross windows. Never cache an edition label, publication or reader result.
const pending = new WeakMap<AnyRouter, Handoff>();

function ordinaryLink(event: MouseEvent) {
  if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  return link && !link.target && !link.hasAttribute('download');
}

export function useEditionFilterVisit(visit: Visit | undefined) {
  const router = useRouter({ warn: false });
  const destination = (cursor?: string, focus?: string) =>
    JSON.stringify([browserSessionOwner.getSnapshot().revision, visit?.scope, cursor, focus]);
  const entry = router?.state.location.state.__TSR_key;
  const [arrival] = useState(() => {
    if (!router || !visit) return;
    const saved = pending.get(router);
    if (saved?.arrivalKey && saved.arrivalKey !== entry) return;
    return saved?.destination === destination(visit.cursor, visit.focus) ? saved : undefined;
  });
  const [picks, setPicks] = useState<EditionPick[]>(arrival?.picks ?? []);
  const preparingReader = visit?.preparingReader;
  useEffect(() => {
    if (!router || preparingReader === undefined) return;
    const saved = pending.get(router);
    if (!saved) return;
    // The Work can mount with default preferences before the reader's actual settings.
    // Give that second mount the same exact check, only on this arrival.
    if (!arrival && preparingReader && entry && (!saved.arrivalKey || saved.arrivalKey === entry)) {
      saved.arrivalKey = entry;
    } else pending.delete(router);
  }, [arrival, entry, preparingReader, router]);

  function carry(href: string, selection?: EditionSelection) {
    if (!router || !visit) return;
    const params = new URL(href, 'https://rezics.invalid').searchParams;
    pending.set(router, {
      destination: destination(params.get('cursor') ?? undefined, params.get('focus') ?? undefined),
      picks,
      selection,
    });
  }

  const next =
    router && visit
      ? (href: string, selection?: EditionSelection) => {
          carry(href, selection);
          void router.navigate({ href });
        }
      : undefined;

  return {
    initial: arrival?.selection,
    picks,
    setPicks,
    next,
    turn(event: MouseEvent<HTMLAnchorElement>) {
      if (!next || !picks.length || event.defaultPrevented || !ordinaryLink(event)) return;
      const link = event.currentTarget;
      const href = link.getAttribute('href');
      if (
        !href?.startsWith('/') ||
        link.origin !== link.ownerDocument.location.origin ||
        link.relList.contains('external')
      )
        return;
      // Keep picks in this router. Only Apply carries the current page's filters.
      event.preventDefault();
      next(href);
    },
    remember(event: MouseEvent | undefined, returnTo?: string, selection?: EditionSelection) {
      if (event && !ordinaryLink(event)) return;
      if (returnTo) carry(returnTo, selection);
      // Chapter links and Cite return to the open comparison with Browser Back.
      else if (router && visit)
        pending.set(router, { destination: destination(visit.cursor, visit.focus), picks, selection });
    },
  };
}
