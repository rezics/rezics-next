import type { AnyRouter } from '@tanstack/react-router';
import { isGeneralSearchPath } from '../search-address';

const resultLink = [
  'a[data-slot="list-row-link"][href]',
  'a[data-slot="feed-library-action"][href]',
  'a[data-result-subject][href]',
  '[data-discovery-collection] [data-collection-member-id] a[href]',
  'a[data-author-result][href]',
].join(', ');
type Location = AnyRouter['state']['location'];
type ResultReturn = {
  origin: Location;
  opened?: Location;
  volume?: { href: string; entry?: Location };
  owner: string;
  cursor: string | null;
  identity: string;
  returning: boolean;
  viewportTop: number;
  stop(): void;
};

// Focus belongs to this browser visit. The existing Search address and window history own the query and cursor.
const returns = new WeakMap<AnyRouter, ResultReturn>();

function sameEntry(left: Location, right: Location) {
  return left.state.__TSR_key === right.state.__TSR_key && left.publicHref === right.publicHref;
}

export function resultIdentity(anchor: HTMLAnchorElement, locale: string) {
  // Summary links open the same Subject. Only ranked links participate in focus restoration.
  if (!anchor.matches(resultLink + ', a[data-analysis-entry][href]')) return;
  if (anchor.closest('[inert], [hidden], [aria-hidden="true"], [aria-disabled="true"]')) return;
  const url = new URL(anchor.href);
  if (url.origin !== anchor.ownerDocument.location.origin || !url.pathname.startsWith(`/${locale}/`)) return;
  const contribution = anchor.dataset.authorResult;
  if (contribution) return JSON.stringify(['contribution', contribution]);
  const match = /^\/[^/]+\/subjects\/[^/]+(?=\/[^/]+$)/u.exec(url.pathname);
  if (anchor.hasAttribute('data-analysis-entry')) return match ? url.origin + match[0] : undefined;
  const row = anchor.closest<HTMLElement>('[data-slot="list-row"]');
  if (!row) return;
  const occurrence = anchor.closest<HTMLElement>('[data-collection-member-id]')?.dataset.collectionMemberId;
  if (occurrence && row.dataset.discoveryCollection) {
    const subject = /^\/[^/]+\/subjects\/([^/]+)(?:\/|$)/u.exec(url.pathname)?.[1];
    return subject
      ? JSON.stringify(['collection-member', row.dataset.discoveryCollection, occurrence, subject])
      : undefined;
  }
  for (const kind of ['account', 'collection', 'review', 'realm', 'template']) {
    const id = row.getAttribute(`data-discovery-${kind}`);
    if (id) return JSON.stringify([kind, id]);
  }
  // The localized Subject and ID identify the link even if its display label changes the slug.
  if (!match) return;
  if (anchor.dataset.slot === 'feed-library-action')
    return url.searchParams.get('slot') === 'collections' ? JSON.stringify(['subject-shelf', match[0]]) : undefined;
  const subject = anchor.dataset.resultSubject;
  const property = anchor.closest<HTMLElement>('[data-property]')?.dataset.property;
  if (subject && property) return JSON.stringify(['subject-fact', subject, property, match[0]]);
  return `${url.origin}${match[0]}`;
}

export function uniqueResultLink(region: HTMLElement, locale: string, identity: string) {
  const matches = Array.from(region.querySelectorAll<HTMLAnchorElement>(resultLink)).filter(
    (anchor) => resultIdentity(anchor, locale) === identity,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function retireSearchResultReturn(router: AnyRouter) {
  const pending = returns.get(router);
  if (!pending) return;
  returns.delete(router);
  pending.stop();
}

/** Only the opened Series can extend this visit. Keep the exact public Work address for the next entry. */
export function captureSeriesVolume(router: AnyRouter, link: HTMLAnchorElement, via: string) {
  const pending = returns.get(router);
  if (!pending?.opened || pending.returning || !sameEntry(pending.opened, router.state.location)) return;
  const url = new URL(link.href);
  if (
    link.relList.contains('external') ||
    url.origin !== link.ownerDocument.location.origin ||
    url.searchParams.get('via') !== via
  )
    return;
  pending.volume = { href: url.href };
  return url.pathname + url.search + url.hash;
}

/** A copied Work URL has no paired browser entry. Keep its explicit return link intact. */
export function canReturnToSeries(router: AnyRouter, href: string) {
  const entry = returns.get(router)?.volume?.entry;
  return (
    !!entry &&
    sameEntry(entry, router.state.location) &&
    entry.state.__TSR_key === router.history.location.state.__TSR_key &&
    new URLSearchParams(entry.searchStr).get('via') === href &&
    router.history.canGoBack()
  );
}

export function captureSearchResultReturn(
  router: AnyRouter,
  owner: string,
  cursor: string | null,
  locale: string,
  anchor: HTMLAnchorElement,
) {
  const origin = router.state.location;
  const document = anchor.ownerDocument;
  const eligible = anchor.dataset.authorResult
    ? ['/search/realm-author', `/${locale}/search/realm-author`].includes(origin.pathname)
    : isGeneralSearchPath(origin.pathname) ||
      (['/books', `/${locale}/books`].includes(origin.pathname.replace(/\/$/u, '')) &&
        origin.search.view === 'catalogue' &&
        origin.search.isbn === undefined);
  if (!origin.state.__TSR_key || !eligible) return;
  const identity = resultIdentity(anchor, locale);
  if (!identity) return;
  const destination = anchor.href;

  retireSearchResultReturn(router);
  const retire = () => retireSearchResultReturn(router);
  // A check completes the return read itself. Moving to another control still cancels focus restoration.
  const checking = (event: Event) =>
    event.target instanceof Element &&
    event.target.closest('[data-search-recovery="collection-preparing"] button') &&
    (!(event instanceof KeyboardEvent) || event.key === 'Enter' || event.key === ' ');
  const interacted = (event: Event) => {
    if (!checking(event)) retire();
  };
  const focusMoved = (event: FocusEvent) => {
    if (!restingFocus(document, event.target)) interacted(event);
  };
  const stopNavigation = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
    const { opened, volume } = pending;
    if (sameEntry(origin, toLocation)) {
      if (opened && !pending.returning) {
        pending.returning = true;
        document.addEventListener('focusin', focusMoved, true);
        document.addEventListener('pointerdown', interacted, true);
        document.addEventListener('keydown', interacted, true);
        document.addEventListener('wheel', retire, { capture: true, passive: true });
        document.addEventListener('touchstart', interacted, { capture: true, passive: true });
      }
      return;
    }
    if (pending.returning) return retire();
    if (opened && sameEntry(opened, toLocation)) {
      delete pending.volume;
      return;
    }
    if (volume?.entry && sameEntry(volume.entry, toLocation)) return;
    const href = new URL(toLocation.publicHref, document.location.origin).href;
    if (!opened && href === destination) {
      pending.opened = toLocation;
      return;
    }
    if (
      opened &&
      volume &&
      !volume.entry &&
      fromLocation &&
      sameEntry(opened, fromLocation) &&
      href === volume.href &&
      toLocation.state.__TSR_key &&
      toLocation.state.__TSR_index === opened.state.__TSR_index + 1
    ) {
      volume.entry = toLocation;
      return;
    }
    retire();
  });
  const pending: ResultReturn = {
    origin,
    owner,
    cursor,
    identity,
    returning: false,
    viewportTop: anchor.getBoundingClientRect().top,
    stop() {
      stopNavigation();
      document.removeEventListener('focusin', focusMoved, true);
      document.removeEventListener('pointerdown', interacted, true);
      document.removeEventListener('keydown', interacted, true);
      document.removeEventListener('wheel', retire, true);
      document.removeEventListener('touchstart', interacted, true);
    },
  };
  returns.set(router, pending);
}

function currentReturn(router: AnyRouter) {
  const pending = returns.get(router);
  return pending?.returning && sameEntry(pending.origin, router.state.location) ? pending : undefined;
}

// Shell focus can move to main before the fresh results arrive.
function restingFocus(document: Document, target: EventTarget | null) {
  return (
    target === document.body ||
    target === document.documentElement ||
    target === document.getElementById('main-content')
  );
}

/** Keep the ranked link clear of fixed navigation, including after personal rows add height. */
export function revealFocusedResult(region: HTMLElement) {
  const target = region.querySelector<HTMLAnchorElement>('a:focus');
  if (target?.matches(resultLink)) target.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
}

export function settleSearchResultReturn(
  router: AnyRouter,
  owner: string,
  cursor: string | null,
  locale: string,
  settled: boolean,
  region: HTMLElement | null,
  ready = true,
) {
  const pending = currentReturn(router);
  if (!pending) return;
  if (pending.owner !== owner || pending.cursor !== cursor) {
    retireSearchResultReturn(router);
    return;
  }
  if (!settled) return;
  retireSearchResultReturn(router);
  if (!region || !restingFocus(region.ownerDocument, region.ownerDocument.activeElement)) return;
  // A rejected or empty continuation still has a Results region, but no current row to claim.
  const target = ready && uniqueResultLink(region, locale, pending.identity);
  if (!target) {
    region.focus();
    return;
  }
  target.focus({ preventScroll: true });
  if (target !== region.ownerDocument.activeElement) return;
  // A fresh ranking can move the same result. Keep that row at its original place in the viewport.
  const top = target.getBoundingClientRect().top - pending.viewportTop;
  if (top) region.ownerDocument.defaultView?.scrollBy({ top, behavior: 'instant' });
  revealFocusedResult(region);
}
