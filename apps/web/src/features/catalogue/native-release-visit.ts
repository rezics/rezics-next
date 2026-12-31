import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { browserSessionOwner } from '../../session/browser-state';
import type { EditionSelection } from './edition-filters';

type History = readonly (string | null)[];
type Membership = { holder: string; statement: string; cursor?: string | undefined; history?: History };
export type ReleaseArrival = Membership & { selection: EditionSelection | undefined };
type PageTurn = { cursor: string | null; history: History; selection: EditionSelection | undefined };
type Visit = {
  scope: string;
  revision: number;
  origin: string;
  destination?: string;
} & ({ arrival: ReleaseArrival } | { turn: PageTurn });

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

export function useNativeReleaseVisit(scope: string | undefined, reading?: string, cursor?: string | null) {
  const router = useRouter({ warn: false });
  const [opener] = useState(() => {
    if (!scope && reading === undefined) return;
    const visit = router && visits.get(router);
    if (!visit || visit.revision !== browserSessionOwner.getSnapshot().revision) return;
    const entry = router.history.location.state.__TSR_key;
    if ('turn' in visit) {
      // During a route replacement the previous section may still render under the new URL.
      // Only the settled page may consume the handoff and derive current choices.
      if (
        router.state.status === 'idle' &&
        visit.destination &&
        visit.destination === entry &&
        visit.turn.cursor === cursor
      )
        return visit;
    } else if (visit.destination && visit.origin === entry) return visit;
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
    if (!back || visits.get(router) !== back) return;
    if ('arrival' in back) {
      visits.delete(router);
      return;
    }
    // Replacing an unchanged first-page URL can retire an intermediate section in the same frame.
    const frame = requestAnimationFrame(() => {
      if (visits.get(router) === back) visits.delete(router);
    });
    return () => cancelAnimationFrame(frame);
  }, [back, router]);

  function follow(href: string, row: Membership, selection: EditionSelection | undefined) {
    const origin = router?.history.location.state.__TSR_key;
    if (
      !scope ||
      !origin ||
      !/^\/[^/]+\/subjects\//u.test(href) ||
      !new URL(href, 'https://rezics.invalid').searchParams.has('via')
    )
      return false;
    const visit: Visit = {
      scope,
      origin,
      revision: browserSessionOwner.getSnapshot().revision,
      arrival: {
        holder: row.holder,
        statement: row.statement,
        cursor: row.cursor,
        ...(row.history ? { history: row.history } : {}),
        selection,
      },
    };
    visits.set(router, visit);
    void router.navigate({ href }).then(() => {
      const destination = router.history.location;
      const key = destination.state.__TSR_key;
      if (key && destination.href === href) visit.destination = key;
    });
    return true;
  }
  return {
    arrival: back && 'arrival' in back ? back.arrival : undefined,
    turn: back && 'turn' in back ? back.turn : undefined,
    previous(event: MouseEvent<HTMLAnchorElement>, turn: PageTurn) {
      const href = ordinaryLink(event)?.getAttribute('href');
      const origin = router?.history.location.state.__TSR_key;
      if (!href || !scope || !origin) return;
      // A first page has no continuation token. Reopen its actual route under the current reader.
      // Pin the private handoff to the replacement entry, never to a shareable address.
      event.preventDefault();
      const visit: Visit = { scope, origin, revision: browserSessionOwner.getSnapshot().revision, turn };
      visits.set(router, visit);
      if (router.history.location.href === href) visit.destination = origin;
      const unsubscribe = router.history.subscribe(({ location }) => {
        if (location.href === href && location.state.__TSR_key) visit.destination = location.state.__TSR_key;
      });
      void router.navigate({ href, replace: true }).finally(unsubscribe);
    },
    open(event: MouseEvent<HTMLAnchorElement>, row: Membership, selection: EditionSelection | undefined) {
      const href = ordinaryLink(event)?.getAttribute('href');
      if (href && follow(href, row, selection)) event.preventDefault();
    },
    inspect(href: string, row: Membership, selection: EditionSelection | undefined) {
      if (!follow(href, row, selection)) window.location.assign(href);
    },
  };
}

/** A copied link or another visit keeps its ordinary, validated source address. */
export function useNativeReleaseReturn() {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>) => {
    const visit = router && visits.get(router);
    if (!visit?.destination || !('arrival' in visit) || !ordinaryLink(event) || !router.history.canGoBack()) return;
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
