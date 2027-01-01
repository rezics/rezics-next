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
  reader?: string | undefined;
  neighbors?: { before?: string | null; after?: string };
  cursor: string | null;
  identity: string;
  returning: boolean;
  passive?: boolean;
  viewportTop: number;
  anchor?: HTMLElement;
  child?: boolean;
  hit?: string | undefined;
  observer?: MutationObserver | ResizeObserver | undefined;
  stop(): void;
};

// Focus belongs to this browser visit. The existing Search address and window history own the query and cursor.
const returns = new WeakMap<AnyRouter, ResultReturn>();
// A browser may enter the same Search entry again via Forward then Back. Retain just the
// last paired reading position, separate from one-shot focus and all rendered result data.
type ReadingPosition = Pick<ResultReturn, 'reader' | 'owner' | 'cursor' | 'neighbors'> & {
  entry: string;
  href: string;
};
const positions = new WeakMap<object, ReadingPosition>();

function readingPosition(key: object, location: Location) {
  const position = positions.get(key);
  if (position && position.entry === location.state.__TSR_key && position.href === location.publicHref) return position;
}

export function forgetSearchPosition(router: AnyRouter) {
  positions.delete(router);
  const client = router.options?.context?.queryClient;
  if (client) positions.delete(client);
}

function sameEntry(left: Location, right: Location) {
  return left.state.__TSR_key === right.state.__TSR_key && left.publicHref === right.publicHref;
}

export function resultIdentity(anchor: HTMLAnchorElement, locale: string, behindAnalysis?: HTMLElement) {
  // Summary links open the same Subject. Only ranked links participate in focus restoration.
  if (!anchor.matches(resultLink + ', a[data-analysis-entry][href]')) return;
  if (anchor.closest('[inert], [hidden], [aria-disabled="true"]')) return;
  // The analysis dialog hides the whole application from assistive technology. A
  // hidden result inside the list is still ineligible, even while that dialog is open.
  const hidden = anchor.closest('[aria-hidden="true"]');
  if (hidden && (!behindAnalysis || behindAnalysis.contains(hidden))) return;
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

export function uniqueResultLink(region: HTMLElement, locale: string, identity: string, fromAnalysis = false) {
  const matches = Array.from(region.querySelectorAll<HTMLAnchorElement>(resultLink)).filter(
    (anchor) => resultIdentity(anchor, locale, fromAnalysis ? region : undefined) === identity,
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
  reader?: string,
  region?: HTMLElement | null,
) {
  const origin = router.state.location;
  const client = router.options?.context?.queryClient;
  const document = anchor.ownerDocument;
  const eligible = anchor.dataset.authorResult
    ? ['/search/realm-author', `/${locale}/search/realm-author`].includes(origin.pathname)
    : isGeneralSearchPath(origin.pathname) ||
      ['/search/characters', '/search/releases', '/search/events'].some(
        (path) => origin.pathname === path || origin.pathname === `/${locale}${path}`,
      ) ||
      (['/books', `/${locale}/books`].includes(origin.pathname.replace(/\/$/u, '')) &&
        origin.search.view === 'catalogue' &&
        origin.search.isbn === undefined);
  if (!origin.state.__TSR_key || !eligible) return;
  const identity = resultIdentity(anchor, locale);
  if (!identity) return;
  const destination = anchor.href;
  const ranked =
    region && anchor.hasAttribute('data-analysis-entry') ? uniqueResultLink(region, locale, identity, true) : anchor;
  if (!ranked) return;
  const batch = ranked.closest<HTMLElement>('[data-search-batch]');
  const batches = [...(batch?.parentElement?.querySelectorAll<HTMLElement>(':scope > [data-search-batch]') ?? [])];
  const index = batch ? batches.indexOf(batch) : -1;
  const before = batches[index - 1];
  const after = index < 0 ? undefined : batches[index + 1]?.dataset.searchBatch;
  const neighbors: NonNullable<ResultReturn['neighbors']> = {};
  if (before && before.getBoundingClientRect().bottom > 0) neighbors.before = before.dataset.searchBatch || null;
  if (after && batches[index + 1]!.getBoundingClientRect().top < document.documentElement.clientHeight)
    neighbors.after = after;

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
    if (event.target !== pending.anchor && !restingFocus(document, event.target)) interacted(event);
  };
  function releaseAnchor() {
    pending.observer?.disconnect();
    delete pending.observer;
    delete pending.anchor;
    document.removeEventListener('focusin', focusMoved, true);
    document.removeEventListener('pointerdown', interacted, true);
    document.removeEventListener('keydown', interacted, true);
    document.removeEventListener('wheel', retire, true);
    document.removeEventListener('touchstart', interacted, true);
  }
  const stopNavigation = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
    const { opened, volume } = pending;
    if (sameEntry(origin, toLocation)) {
      if (opened && !pending.returning) {
        pending.returning = true;
        if (pending.reader && origin.state.__TSR_key) {
          const position: ReadingPosition = {
            entry: origin.state.__TSR_key,
            href: origin.publicHref,
            reader: pending.reader,
            owner,
            cursor: pending.cursor,
            ...(pending.neighbors && { neighbors: pending.neighbors }),
          };
          positions.set(router, position);
          if (client) positions.set(client, position);
        }
        document.addEventListener('focusin', focusMoved, true);
        document.addEventListener('pointerdown', interacted, true);
        document.addEventListener('keydown', interacted, true);
        document.addEventListener('wheel', retire, { capture: true, passive: true });
        document.addEventListener('touchstart', interacted, { capture: true, passive: true });
      }
      return;
    }
    if (pending.returning) {
      // A Forward to the same detail can be reversed again. Keep the position, but
      // never replay the original focus transfer or keep the old result DOM alive.
      if (!opened || !sameEntry(opened, toLocation) || !pending.anchor) return retire();
      releaseAnchor();
      pending.returning = false;
      pending.passive = true;
      return;
    }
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
    reader,
    ...(Object.keys(neighbors).length && { neighbors }),
    cursor: batch ? batch.dataset.searchBatch || null : cursor,
    identity,
    hit: ranked.closest<HTMLElement>('[data-search-hit]')?.dataset.searchHit,
    child: !!ranked.closest('[data-release-work]'),
    returning: false,
    viewportTop: anchor.getBoundingClientRect().top,
    stop() {
      stopNavigation();
      releaseAnchor();
    },
  };
  returns.set(router, pending);
}

function currentReturn(router: AnyRouter) {
  const pending = returns.get(router);
  return pending?.returning && sameEntry(pending.origin, router.state.location) ? pending : undefined;
}

/** Only a paired Back entry can select an in-memory reading position. Never trust a URL to supply it. */
export function searchResultResume(
  router: AnyRouter,
  locale: string,
  subject: string | null,
  observation: number | undefined,
) {
  const pending = readingPosition(router, router.state.location);
  if (!pending) return;
  if (pending.reader === JSON.stringify([locale, subject, observation])) return { cursor: pending.cursor };
  forgetSearchPosition(router);
}

export function searchLoaderResume(
  client: object,
  location: Location,
  locale: string,
  subject: string | null,
  observation: number | undefined,
) {
  const pending = readingPosition(client, location);
  if (!pending) return;
  return pending.reader === JSON.stringify([locale, subject, observation]) ? { cursor: pending.cursor } : undefined;
}

export function searchResultNeighbors(router: AnyRouter, owner: string, cursor: string | null) {
  const pending = readingPosition(router, router.state.location);
  return pending?.owner === owner && pending.cursor === cursor ? pending.neighbors : undefined;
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
  if (!settled || pending.anchor) return;
  if (!region || !restingFocus(region.ownerDocument, region.ownerDocument.activeElement))
    return retireSearchResultReturn(router);
  const view = region.ownerDocument.defaultView;
  const row = [...region.querySelectorAll<HTMLElement>('[data-search-hit]')].find(
    (element) => element.dataset.searchHit === pending.hit,
  );
  // Nested releases return to their own group's closed disclosure, without replaying child reads.
  const target =
    ready &&
    (pending.child
      ? row?.querySelector<HTMLElement>('[data-release-work] summary')
      : uniqueResultLink(region, locale, pending.identity));
  if (!target) {
    // Shelf destinations arrive after the private read. Wait for that read only, never a timeout or poll.
    if (
      ready &&
      pending.identity.startsWith('["subject-shelf",') &&
      (row?.closest('[data-shelf-pending]') || row?.querySelector('[data-shelf-pending]')) &&
      view?.MutationObserver
    ) {
      if (pending.observer) return;
      pending.observer = new view.MutationObserver(() => {
        if (region.isConnected && currentReturn(router) === pending)
          settleSearchResultReturn(router, owner, cursor, locale, true, region);
      });
      pending.observer.observe(region, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-shelf-pending', 'href'],
      });
      return;
    }
    retireSearchResultReturn(router);
    if (!pending.passive) region.focus();
    return;
  }
  pending.observer?.disconnect();
  pending.anchor = target;
  if (!pending.passive) target.focus({ preventScroll: true });
  // Fresh labels or private actions can change preceding rows after focus. Keep the original
  // screen offset until the reader interacts or leaves, without fighting deliberate scrolling.
  const align = () => {
    if (currentReturn(router) !== pending) return;
    const active = region.ownerDocument.activeElement;
    if (!target.isConnected || (target !== active && !(pending.passive && restingFocus(region.ownerDocument, active))))
      return retireSearchResultReturn(router);
    const top = target.getBoundingClientRect().top - pending.viewportTop;
    if (Math.abs(top) > 0.5) view?.scrollBy({ top, behavior: 'instant' });
    revealFocusedResult(region);
  };
  if (view?.ResizeObserver) {
    const observer = new view.ResizeObserver(align);
    pending.observer = observer;
    observer.observe(region.ownerDocument.body);
    observer.observe(region);
    for (const row of region.querySelectorAll('[data-search-hit]')) {
      observer.observe(row);
      if (row.contains(target)) break;
    }
  }
  align();
}
