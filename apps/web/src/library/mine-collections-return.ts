import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';

// One same-tab visit. Keep the private address out of both history state and storage.
const visits = new WeakMap<
  AnyRouter,
  {
    dispose: () => void;
    restore: (region: HTMLElement, owner: string, address: string) => void;
  }
>();

export function rememberCollection(router: AnyRouter, event: MouseEvent, viewer: string, directory: string) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  if (
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    (link.target && link.target !== '_self')
  )
    return;
  const row = link.closest<HTMLElement>('[data-collection-row],[data-collection-preview],[data-directory-pin]');
  const pin = row?.dataset.directoryPin;
  const id = pin ?? row?.dataset.collectionRow ?? row?.dataset.collectionPreview;
  const detail = new URL(link.href);
  if (!id || detail.origin !== link.ownerDocument.location.origin) return;
  const preview = link.closest<HTMLElement>('[data-preview-subject]')?.dataset.previewSubject;
  const entry = router.state.location.state.__TSR_key;
  if (preview) {
    // Public Subject links must stay free of private return addresses. Only browser Back can resume this visit.
    if (!entry || detail.search || detail.hash || !detail.pathname.includes('/subjects/')) return;
  } else if (
    !link.matches('[data-slot="list-row-link"]') ||
    detail.searchParams.get('returnTo') !== directory ||
    !detail.pathname.endsWith('/collections/' + encodeURIComponent(id))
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
    if (!arrival && destination.pathname === detail.pathname) {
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
        doc.querySelector<HTMLAnchorElement>('#mine-collections-directory-heading a');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    },
  });
}

export function restoreCollection(router: AnyRouter, region: HTMLElement, viewer: string, directory: string) {
  visits.get(router)?.restore(region, viewer, directory);
}
