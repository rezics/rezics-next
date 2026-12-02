import type { AnyRouter } from '@tanstack/react-router';

const resultLink = 'a[data-slot="list-row-link"][href]';
type Location = AnyRouter['state']['location'];
type ResultReturn = {
  origin: Location;
  owner: string;
  cursor: string;
  subjectAddress: string;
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

function resultSubjectAddress(anchor: HTMLAnchorElement) {
  const url = new URL(anchor.href);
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
  cursor: string,
  locale: string,
  anchor: HTMLAnchorElement,
  destination: string,
) {
  const origin = router.state.location;
  const document = anchor.ownerDocument;
  const path = new URL(origin.publicHref, document.location.origin).pathname.replace(/\/$/, '');
  if (!origin.state.__TSR_key || (path !== '' && path !== `/${locale}`)) return;
  if (document.activeElement !== anchor || !anchor.matches(resultLink)) return;
  const subjectAddress = resultSubjectAddress(anchor);
  if (!subjectAddress) return;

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
    if (!pending.returning && !opened && toLocation.publicHref === destination) opened = toLocation;
    else if (!opened || pending.returning || !sameEntry(opened, toLocation)) retire();
  });
  const pending: ResultReturn = {
    origin,
    owner,
    cursor,
    subjectAddress,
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
    (anchor) => resultSubjectAddress(anchor) === pending.subjectAddress,
  );
  (matches.length === 1 ? matches[0] : region)?.focus({ preventScroll: true });
}
