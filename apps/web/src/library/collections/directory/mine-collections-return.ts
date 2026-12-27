import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';

import { savedQueryReturnTo } from '../editor/saved-query-management/return-to';
import { getLocale } from '../../../paraglide/runtime.js';

export function myListsHref() {
  return '/' + getLocale() + '/collections/mine';
}

/** Probe only an unfiltered destination. The installed site rewrite owns the host decision. */
export function libraryIsExternal(router: AnyRouter) {
  return router.buildLocation({ to: '/library/collections', search: { layout: 'rows' } }).external;
}

export function listsReturnTo(value: string | undefined) {
  const admitted = savedQueryReturnTo(value, getLocale());
  return admitted.split('?')[0] === myListsHref() ? admitted : undefined;
}

export function directoryForCollection(router: AnyRouter, value: string | undefined) {
  return libraryIsExternal(router) ? (listsReturnTo(value) ?? myListsHref()) : savedQueryReturnTo(value, getLocale());
}

// One same-tab visit. Keep the private address out of both history state and storage.
const visits = new WeakMap<
  AnyRouter,
  {
    dispose: () => void;
    created: (owner: string, id: string) => void;
    resolve: (owner: string | null | undefined, fallback: string) => string;
    restore: (region: HTMLElement, owner: string, address: string) => void;
  }
>();

export function rememberCollection(
  router: AnyRouter,
  event: MouseEvent,
  viewer: string,
  directory: string,
  returnTo = directory,
) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  if (
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.hasAttribute('download') ||
    (link.target && link.target !== '_self')
  )
    return;
  const row = link.closest<HTMLElement>('[data-collection-row],[data-collection-preview],[data-directory-pin]');
  const pin = row?.dataset.directoryPin;
  let id = pin ?? row?.dataset.collectionRow ?? row?.dataset.collectionPreview;
  const detail = new URL(link.href);
  const lists = listsReturnTo(returnTo);
  const creating =
    lists && link.hasAttribute('data-new-list') && detail.pathname === '/' + getLocale() + '/collections/new';
  if ((!id && !creating) || detail.origin !== link.ownerDocument.location.origin) return;
  let detailPath = detail.pathname;
  const preview = link.closest<HTMLElement>('[data-preview-subject]')?.dataset.previewSubject;
  const entry = router.state.location.state.__TSR_key;
  if (preview) {
    // Public Subject links must stay free of private return addresses. Only browser Back can resume this visit.
    if (!entry || detail.search || detail.hash || !detail.pathname.includes('/subjects/')) return;
  } else if (
    !creating &&
    (!id ||
      !link.matches('[data-slot="list-row-link"]') ||
      detail.searchParams.get('returnTo') !== returnTo ||
      !detail.pathname.endsWith('/collections/' + encodeURIComponent(id)))
  )
    return;

  visits.get(router)?.dispose();
  const doc = link.ownerDocument;
  const controller = new AbortController();
  let departed = false;
  let arrival: string | undefined;
  const dispose = () => {
    stop();
    controller.abort();
    visits.delete(router);
  };
  const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    const destination = new URL(toLocation.publicHref, doc.baseURI);
    if (!arrival && destination.pathname === detailPath) {
      departed = true;
      return;
    }
    if (
      !departed ||
      arrival ||
      destination.pathname !== new URL(directory, doc.baseURI).pathname ||
      destination.hash ||
      (preview && toLocation.state.__TSR_key !== entry) ||
      !toLocation.state.__TSR_key
    )
      return dispose();
    arrival = toLocation.state.__TSR_key;
    const options = { capture: true, passive: true, signal: controller.signal };
    for (const event of ['keydown', 'pointerdown', 'wheel', 'touchstart'])
      doc.addEventListener(event, dispose, options);
    doc.addEventListener(
      'focusin',
      (e) => {
        if (e.target !== doc.body && e.target !== doc.getElementById('main-content')) dispose();
      },
      options,
    );
  });
  visits.set(router, {
    dispose,
    created(owner, createdId) {
      if (!creating || !departed || arrival || owner !== viewer) return;
      id = createdId;
      detailPath = '/' + getLocale() + '/collections/' + encodeURIComponent(createdId);
    },
    resolve(owner, fallback) {
      // The private title and its bound cursor never enter a guide URL, link or history state.
      return lists && departed && !arrival && owner === viewer && fallback === lists ? directory : fallback;
    },
    restore(region, owner, address) {
      if (!arrival || arrival !== router.state.location.state.__TSR_key) return;
      dispose();
      if (
        owner !== viewer ||
        address !== directory ||
        (doc.activeElement !== doc.body && doc.activeElement !== region.closest('main'))
      )
        return;
      const result = pin
        ? Array.from(
            region
              .closest('[data-mine-collections-workspace]')
              ?.querySelectorAll<HTMLElement>('[data-directory-pin]') ?? [],
          ).find((item) => item.dataset.directoryPin === pin)
        : Array.from(region.querySelectorAll<HTMLElement>('[data-collection-row],[data-collection-preview]')).find(
            (item) => (item.dataset.collectionRow ?? item.dataset.collectionPreview) === id,
          );
      const details = pin ? result?.closest('details') : null;
      if (details) details.open = true;
      const opener =
        preview && result
          ? Array.from(result.querySelectorAll<HTMLElement>('[data-preview-subject]'))
              .find((item) => item.dataset.previewSubject === preview)
              ?.querySelector<HTMLAnchorElement>('a[href]')
          : undefined;
      const target =
        opener ??
        result?.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]') ??
        (creating ? doc.querySelector<HTMLAnchorElement>('[data-new-list]') : null) ??
        doc.querySelector<HTMLAnchorElement>('#mine-collections-directory-heading a');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    },
  });
  // ContentItem supplies a native anchor. Keep this local navigation in the same router as its return.
  if (lists && !preview) {
    event.preventDefault();
    void router.navigate({ href: detail.pathname + detail.search });
  }
}

export function createdCollection(router: AnyRouter, viewer: string, id: string) {
  visits.get(router)?.created(viewer, id);
}

export function openCollectionDirectory(router: AnyRouter, viewer: string | null | undefined, fallback: string) {
  const href = visits.get(router)?.resolve(viewer, fallback) ?? fallback;
  return router.navigate({ href });
}

export function restoreCollection(router: AnyRouter, region: HTMLElement, viewer: string, directory: string) {
  visits.get(router)?.restore(region, viewer, directory);
}
