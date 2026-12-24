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
  const link =
    event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[data-slot="list-row-link"]');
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
  const row = link.closest<HTMLElement>('[data-collection-row],[data-collection-preview]');
  const id = row?.dataset.collectionRow ?? row?.dataset.collectionPreview;
  const detail = new URL(link.href);
  if (
    !id ||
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
      const result = [...region.querySelectorAll<HTMLElement>('[data-collection-row],[data-collection-preview]')].find(
        (item) => (item.dataset.collectionRow ?? item.dataset.collectionPreview) === id,
      );
      const target =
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
