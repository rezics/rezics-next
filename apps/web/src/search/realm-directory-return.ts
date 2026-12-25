import type { AnyRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import { browserSessionOwner } from '../session/browser-state';
import type { RealmDiscoveryWindow } from './realm-discovery-loader';
import { sameRealmDiscoveryOwner, type RealmDiscoveryOwner } from './realm-discovery-owner';

type Origin = {
  key: string;
  href: string;
  owner: RealmDiscoveryOwner;
  realmId?: string;
  revision: number;
  cursor: string | undefined;
};

// Retain one position per sort. Each arrival reads the rows again and gets one focus attempt.
const origins = new WeakMap<AnyRouter, Map<RealmDiscoveryOwner['sort'], Origin>>();

function remember(router: AnyRouter, origin: Omit<Origin, 'revision'>) {
  let positions = origins.get(router);
  if (!positions) {
    positions = new Map();
    origins.set(router, positions);
  }
  positions.set(origin.owner.sort, { ...origin, revision: browserSessionOwner.getSnapshot().revision });
}

function matches(origin: Origin, key: string | undefined, href: string | undefined) {
  return origin.key === key && origin.href === href && origin.revision === browserSessionOwner.getSnapshot().revision;
}

const resultLink = 'a[data-slot="list-row-link"][href]';

export function isRealmDirectoryReturnEntry(
  router: AnyRouter,
  location: Pick<AnyRouter['state']['location'], 'state' | 'publicHref'>,
) {
  const positions = origins.get(router);
  if (!positions) return false;
  for (const origin of positions.values()) {
    if (matches(origin, location.state.__TSR_key, location.publicHref)) return true;
  }
  return false;
}

export function useRealmDirectoryReturn(
  router: AnyRouter | undefined,
  owner: RealmDiscoveryOwner,
  root: RefObject<HTMLElement | null>,
  page: RealmDiscoveryWindow,
  cursor: string | undefined,
) {
  // A pending destination can already own browser history while the previous rows are still mounted.
  const key = router?.state.location.state.__TSR_key;
  const href = router?.state.location.publicHref;
  const origin = useMemo(() => {
    const point = router && origins.get(router)?.get(owner.sort);
    if (point && matches(point, key, href) && sameRealmDiscoveryOwner(point.owner, owner)) return point;
  }, [router, key, href, owner]);
  const finished = useRef<Origin | undefined>(undefined);

  useEffect(() => {
    if (!router || !origin || finished.current === origin) return;
    const region = root.current?.querySelector<HTMLElement>('[data-slot="realm-discovery"]');
    if (!region) return;
    const location = router.history.location;
    if (!matches(origin, location.state.__TSR_key, location.href)) return;

    const document = region.ownerDocument;
    const restingFocus = (target: EventTarget | null) =>
      !target ||
      target === document.body ||
      target === document.documentElement ||
      target === document.getElementById('main-content');
    if (page.pending || page.state.kind === 'loading') {
      const cancel = () => {
        finished.current = origin;
      };
      if (!restingFocus(document.activeElement)) {
        cancel();
        return;
      }
      const onFocus = (event: FocusEvent) => {
        if (!restingFocus(event.target)) cancel();
      };
      document.addEventListener('focusin', onFocus, true);
      document.addEventListener('keydown', cancel, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('wheel', cancel, { capture: true, passive: true });
      return () => {
        document.removeEventListener('focusin', onFocus, true);
        document.removeEventListener('keydown', cancel, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('wheel', cancel, true);
      };
    }

    finished.current = origin;
    if (!restingFocus(document.activeElement)) return;
    const target = origin.realmId
      ? Array.from(region.querySelectorAll<HTMLAnchorElement>(resultLink)).find(
          (link) => link.getAttribute('href') === `/${owner.locale}/realms/${origin.realmId}`,
        )
      : undefined;
    (target ?? (page.retry ? region.querySelector<HTMLElement>('[data-realm-page-action]') : null) ?? region).focus();
  }, [router, origin, root, page, owner.locale]);

  useEffect(() => {
    if (!router || !key || !href || page.pending || page.state.kind === 'loading') return;
    const current = router.history.location;
    if (current.state.__TSR_key !== key || current.href !== href) return;
    // Sort switches can leave a continuation without opening a row. Save only accepted positions.
    const positions = origins.get(router);
    const previous = positions?.get(owner.sort);
    if (previous?.key === key && (page.restart || page.state.kind === 'closed')) {
      positions?.delete(owner.sort);
    } else if (page.state.kind === 'ready' && !page.retry) {
      if (previous?.key === key && previous.cursor === cursor) return;
      if (cursor) remember(router, { key, href, owner, cursor });
      else if (previous?.key === key) positions?.delete(owner.sort);
    }
  }, [router, key, href, owner, page, cursor]);

  function open(event: MouseEvent<HTMLElement>) {
    if (
      !router ||
      !key ||
      !href ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      page.state.kind !== 'ready'
    )
      return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(resultLink) : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const destination = link.getAttribute('href');
    const realm = page.state.realms.find((row) => destination === `/${owner.locale}/realms/${row.realmId}`);
    if (
      !destination ||
      !realm ||
      key !== router.history.location.state.__TSR_key ||
      href !== router.history.location.href
    )
      return;
    event.preventDefault();
    remember(router, { key, href, owner, realmId: realm.realmId, cursor });
    void router.navigate({ href: destination });
  }

  return { startCursor: origin?.cursor, open };
}
