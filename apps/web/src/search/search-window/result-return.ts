import type { AnyRouter } from '@tanstack/react-router';
import { searchOverlayAt } from '../search-overlay-address';

const resultLink = 'a[data-slot="list-row-link"][href]';
type Location = AnyRouter['state']['location'];
type ResultReturn = {
  origin: Location;
  owner: string;
  cursor: string | null;
  identity: string;
  returning: boolean;
  detailMain?: Element;
  composer?: HTMLElement;
  stop(): void;
};

// Focus belongs to this browser visit. The existing Search address and window history own the query and cursor.
const returns = new WeakMap<AnyRouter, ResultReturn>();

function sameEntry(left: Location, right: Location) {
  return left.state.__TSR_key === right.state.__TSR_key && left.publicHref === right.publicHref;
}

function resultIdentity(anchor: HTMLAnchorElement, locale: string) {
  if (anchor.closest('[inert], [hidden], [aria-hidden="true"], [aria-disabled="true"]')) return;
  const url = new URL(anchor.href);
  if (url.origin !== anchor.ownerDocument.location.origin || !url.pathname.startsWith(`/${locale}/`)) return;
  // Match only the primary link of a currently rendered row. A handle alone can change owners.
  const row = anchor.closest<HTMLElement>('[data-slot="list-row"]');
  if (!row) return;
  for (const kind of ['account', 'collection', 'review', 'realm', 'template']) {
    const id = row.getAttribute(`data-discovery-${kind}`);
    if (id) return JSON.stringify([kind, id]);
  }
  // The localized Subject and ID identify the link even if its display label changes the slug.
  const match = /^\/[^/]+\/subjects\/[^/]+(?=\/[^/]+$)/u.exec(url.pathname);
  return match ? `${url.origin}${match[0]}` : undefined;
}

export function retireSearchResultReturn(router: AnyRouter) {
  const pending = returns.get(router);
  if (!pending) return;
  returns.delete(router);
  pending.stop();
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
  if (!origin.state.__TSR_key || !searchOverlayAt(origin.publicHref) || !anchor.matches(resultLink)) return;
  const identity = resultIdentity(anchor, locale);
  if (!identity) return;
  const destination = anchor.href;

  retireSearchResultReturn(router);
  const retire = () => retireSearchResultReturn(router);
  const focusMoved = (event: FocusEvent) => {
    if (event.target !== pending.composer && event.target !== document.body && event.target !== document.documentElement)
      retire();
  };
  let opened: Location | undefined;
  const stopNavigation = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    if (sameEntry(origin, toLocation)) {
      if (opened && !pending.returning) {
        pending.returning = true;
        // Detail navigation focuses the persistent shell main. It can still hold focus on Back.
        const active = document.activeElement;
        if (active?.matches('main#main-content')) pending.detailMain = active;
        document.addEventListener('focusin', focusMoved, true);
        document.addEventListener('pointerdown', retire, true);
        document.addEventListener('keydown', retire, true);
      }
      return;
    }
    if (!pending.returning && !opened && new URL(toLocation.publicHref, document.location.origin).href === destination)
      opened = toLocation;
    else if (!opened || pending.returning || !sameEntry(opened, toLocation)) retire();
  });
  const pending: ResultReturn = {
    origin,
    owner,
    cursor,
    identity,
    returning: false,
    stop() {
      stopNavigation();
      document.removeEventListener('focusin', focusMoved, true);
      document.removeEventListener('pointerdown', retire, true);
      document.removeEventListener('keydown', retire, true);
    },
  };
  returns.set(router, pending);
}

function currentReturn(router: AnyRouter) {
  const pending = returns.get(router);
  return pending?.returning && sameEntry(pending.origin, router.state.location) ? pending : undefined;
}

export function isSearchResultReturning(router: AnyRouter) {
  return currentReturn(router) !== undefined;
}

function ownsFocus(pending: ResultReturn, document: Document) {
  const active = document.activeElement;
  return (
    active === document.body ||
    active === document.documentElement ||
    active === pending.detailMain ||
    active === pending.composer
  );
}

/** Keep focus inside the reopened dialog while its fresh page loads. */
export function admitSearchReturnComposer(router: AnyRouter, composer: HTMLElement) {
  const pending = currentReturn(router);
  if (!pending || !ownsFocus(pending, composer.ownerDocument)) return false;
  pending.composer = composer;
  return true;
}

export function settleSearchResultReturn(
  router: AnyRouter,
  owner: string,
  cursor: string | null,
  locale: string,
  settled: boolean,
  region: HTMLElement | null,
) {
  const pending = currentReturn(router);
  if (!pending) return;
  if (pending.owner !== owner || pending.cursor !== cursor) {
    retireSearchResultReturn(router);
    return;
  }
  if (!settled) return;
  retireSearchResultReturn(router);
  if (!region || !ownsFocus(pending, region.ownerDocument)) return;
  const matches = Array.from(region.querySelectorAll<HTMLAnchorElement>(resultLink)).filter(
    (anchor) => resultIdentity(anchor, locale) === pending.identity,
  );
  (matches.length === 1 ? matches[0] : region)?.focus({ preventScroll: true });
}
