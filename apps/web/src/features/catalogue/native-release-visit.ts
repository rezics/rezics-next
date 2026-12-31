import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { browserSessionOwner } from '../../session/browser-state';
import type { EditionSelection } from './edition-filters';

type Membership = { holder: string; statement: string; cursor?: string | undefined };
export type ReleaseArrival = Membership & { selection: EditionSelection | undefined };
type Visit = {
  scope: string;
  revision: number;
  origin: string;
  destination?: string;
  arrival: ReleaseArrival;
};

// Only the most recent pair in this document. Neither history nor the URL gets private criteria.
const visits = new WeakMap<AnyRouter, Visit>();

function ordinaryLink(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
    return;
  const link = event.currentTarget;
  if (
    (!link.target || link.target === '_self') &&
    !link.hasAttribute('download') &&
    !link.relList.contains('external') &&
    link.origin === link.ownerDocument.location.origin
  )
    return link;
}

export function useNativeReleaseVisit(scope: string | undefined, reading?: string) {
  const router = useRouter({ warn: false });
  const [opener] = useState(() => {
    if (!scope && reading === undefined) return;
    const visit = router && visits.get(router);
    if (
      visit?.destination &&
      visit.origin === router.history.location.state.__TSR_key &&
      visit.revision === browserSessionOwner.getSnapshot().revision
    )
      return visit;
  });
  // A prepared game can supersede the anonymous projection before the first real reading.
  // Further source replacements retire the return even if the Work and account are unchanged.
  const prepared = useRef<string | undefined>(undefined);
  if (scope && prepared.current === undefined) prepared.current = reading;
  const back =
    scope &&
    opener?.scope === scope &&
    prepared.current === reading &&
    opener.revision === browserSessionOwner.getSnapshot().revision
      ? opener
      : undefined;
  useEffect(() => {
    if (back && visits.get(router) === back) visits.delete(router);
  }, [back, router]);

  return {
    arrival: back?.arrival,
    open(event: MouseEvent<HTMLAnchorElement>, row: Membership, selection: EditionSelection | undefined) {
      const link = ordinaryLink(event);
      const href = link?.getAttribute('href');
      const origin = router?.history.location.state.__TSR_key;
      if (
        !scope ||
        !origin ||
        !link ||
        !href ||
        !/^\/[^/]+\/subjects\//u.test(href) ||
        !new URL(link.href).searchParams.has('via')
      )
        return;
      const visit: Visit = {
        scope,
        origin,
        revision: browserSessionOwner.getSnapshot().revision,
        arrival: { holder: row.holder, statement: row.statement, cursor: row.cursor, selection },
      };
      visits.set(router, visit);
      event.preventDefault();
      void router.navigate({ href }).then(() => {
        const destination = router.history.location;
        const key = destination.state.__TSR_key;
        if (key && destination.href === href) visit.destination = key;
      });
    },
  };
}

/** A copied link or another visit keeps its ordinary, validated source address. */
export function useNativeReleaseReturn() {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>) => {
    const visit = router && visits.get(router);
    if (!visit?.destination || !ordinaryLink(event) || !router.history.canGoBack()) return;
    const current = router.history.location;
    if (
      current.state.__TSR_key !== visit.destination ||
      browserSessionOwner.getSnapshot().revision !== visit.revision ||
      new URL(current.href, 'https://rezics.invalid').searchParams.get('via') !==
        event.currentTarget.getAttribute('href')
    )
      return;
    event.preventDefault();
    router.history.back();
  };
}

/** A returned membership may sit inside both Overview tools and the release disclosure. */
export function useReleaseRowFocus() {
  const target = useRef<HTMLAnchorElement>(null);
  const finished = useRef(false);
  useEffect(() => {
    const link = target.current;
    if (!link || finished.current) return;
    finished.current = true;
    const doc = link.ownerDocument;
    if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.id !== 'main-content') return;
    for (let details = link.closest('details'); details; details = details.parentElement?.closest('details') ?? null)
      details.open = true;
    link.focus({ preventScroll: true });
    link.scrollIntoView?.({ block: 'center' });
  });
  return target;
}
