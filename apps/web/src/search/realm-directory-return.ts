import type { AnyRouter } from '@tanstack/react-router';
import { useEffect, useMemo, type MouseEvent, type RefObject } from 'react';
import type { RealmDiscoveryWindow } from './realm-discovery-loader';
import { sameRealmDiscoveryOwner, type RealmDiscoveryOwner } from './realm-discovery-owner';

type Origin = {
  key: string;
  href: string;
  owner: RealmDiscoveryOwner;
  realmId: string;
  cursor: string | undefined;
};

// The current tab can return to one ranked window. The native read supplies every displayed row again.
const origins = new WeakMap<AnyRouter, Origin>();
const resultLink = 'a[data-slot="list-row-link"][href]';

export function isRealmDirectoryReturnEntry(
  router: AnyRouter,
  location: Pick<AnyRouter['state']['location'], 'state' | 'publicHref'>,
) {
  const origin = origins.get(router);
  return !!origin && origin.key === location.state.__TSR_key && origin.href === location.publicHref;
}

export function useRealmDirectoryReturn(
  router: AnyRouter | undefined,
  owner: RealmDiscoveryOwner,
  root: RefObject<HTMLElement | null>,
  page: RealmDiscoveryWindow,
  cursor: string | undefined,
) {
  const key = router?.history.location.state.__TSR_key;
  const href = router?.history.location.href;
  const origin = useMemo(() => {
    const point = router && origins.get(router);
    if (point && point.key === key && point.href === href && sameRealmDiscoveryOwner(point.owner, owner)) return point;
  }, [router, key, href, owner]);

  useEffect(() => {
    if (!router || !origin || origins.get(router) !== origin) return;
    const region = root.current?.querySelector<HTMLElement>('[data-slot="realm-discovery"]');
    if (!region) return;
    const location = router.history.location;
    if (location.state.__TSR_key !== origin.key || location.href !== origin.href) return;

    const document = region.ownerDocument;
    const restingFocus = (target: EventTarget | null) =>
      !target ||
      target === document.body ||
      target === document.documentElement ||
      target === document.getElementById('main-content');
    if (page.pending || page.state.kind === 'loading') {
      const cancel = () => {
        if (origins.get(router) === origin) origins.delete(router);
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
      return () => {
        document.removeEventListener('focusin', onFocus, true);
        document.removeEventListener('keydown', cancel, true);
        document.removeEventListener('pointerdown', cancel, true);
      };
    }

    origins.delete(router);
    if (!restingFocus(document.activeElement)) return;
    const target = Array.from(region.querySelectorAll<HTMLAnchorElement>(resultLink)).find(
      (link) => link.getAttribute('href') === `/${owner.locale}/realms/${origin.realmId}`,
    );
    (target ?? (page.retry ? region.querySelector<HTMLElement>('[data-realm-page-action]') : null) ?? region).focus();
  }, [router, origin, root, page, owner.locale]);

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
    origins.set(router, { key, href, owner, realmId: realm.realmId, cursor });
    void router.navigate({ href: destination });
  }

  return { startCursor: origin?.cursor, open };
}
