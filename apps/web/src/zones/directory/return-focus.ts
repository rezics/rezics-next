import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';

type Location = Pick<AnyRouter['state']['location'], 'state' | 'publicHref'>;
type Origin = { key: string; href: string; zoneId: string };

const origins = new WeakMap<AnyRouter, Origin>();
const arrivals = new WeakMap<AnyRouter, { origin: Origin; restore: (directory: HTMLElement) => void }>();

function matches(origin: Origin, location: Location) {
  return origin.key === location.state.__TSR_key && origin.href === location.publicHref;
}

export function rememberZoneDirectoryOpen(router: AnyRouter, zoneId: string, event: MouseEvent<HTMLAnchorElement>) {
  const { currentTarget: link } = event;
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    (link.target && link.target !== '_self') ||
    link.hasAttribute('download')
  )
    return;
  const current = router.state.resolvedLocation;
  if (!current) return;
  const history = router.history.location;
  const key = current.state.__TSR_key;
  if (key && key === history.state.__TSR_key && current.publicHref === history.href)
    origins.set(router, { key, href: current.publicHref, zoneId });
}

/** Capture attention before the blocking directory loader replaces the current page. */
export function beginZoneDirectoryReturn(router: AnyRouter, location: Location, document: Document) {
  const origin = origins.get(router);
  if (!origin || !matches(origin, location)) return;
  origins.delete(router);
  const { zoneId } = origin;

  const resting = (node: EventTarget | null) =>
    !node ||
    node === document.body ||
    node === document.documentElement ||
    node === document.getElementById('main-content');
  let moved = false;
  const cancel = () => {
    moved = true;
  };
  const focus = (event: FocusEvent) => {
    if (!resting(event.target)) cancel();
  };
  document.addEventListener('focusin', focus, true);
  document.addEventListener('keydown', cancel, true);
  document.addEventListener('pointerdown', cancel, true);

  const arrival = { origin, restore };
  arrivals.set(router, arrival);

  function dispose() {
    if (arrivals.get(router) === arrival) arrivals.delete(router);
    document.removeEventListener('focusin', focus, true);
    document.removeEventListener('keydown', cancel, true);
    document.removeEventListener('pointerdown', cancel, true);
  }

  function restore(directory: HTMLElement) {
    dispose();
    if (moved || !resting(document.activeElement)) return;
    const opener = Array.from(directory.querySelectorAll<HTMLAnchorElement>('a[data-zone-directory-open][href]')).find(
      (link) => link.dataset.zoneDirectoryOpen === zoneId,
    );
    (opener ?? directory.querySelector<HTMLElement>('[data-zone-directory-heading]'))?.focus();
  }

  return {
    dispose,
    preservesFocus(current: Location) {
      return matches(origin, current) && (moved || !resting(document.activeElement));
    },
  };
}

/** Called only by the directory mounted with the fresh result of the blocking read. */
export function restoreZoneDirectoryReturn(router: AnyRouter, directory: HTMLElement) {
  const arrival = arrivals.get(router);
  if (arrival && matches(arrival.origin, router.state.location)) arrival.restore(directory);
}
