import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, type MouseEvent, type RefObject } from 'react';
import { useSession } from '../session';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../shell/history-return-focus';
import type { ShelfSort } from './shelf-params';

const entries = new WeakMap<AnyRouter, { viewer: string; key: string }>();

function workLink(region: HTMLElement, subjectId: string) {
  return Array.from(region.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) =>
    link.pathname.includes('/subjects/' + subjectId + '/'),
  );
}

export function useShelfReturn(
  region: RefObject<HTMLDivElement | null>,
  current: (() => boolean) | undefined,
  sort?: ShelfSort,
) {
  const router = useRouter({ warn: false });
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : undefined;
  const owner = JSON.stringify([viewer, sort?.orderBy, sort?.direction]);
  useLayoutEffect(() => {
    const page = region.current;
    if (!router || !viewer || !page || typeof requestAnimationFrame === 'undefined') return;
    // The compact list and measured phone clearance can replace the initial table during commit.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (region.current !== page || (current && !current())) return;
        restoreHistoryReturnFocus(router, 'library-shelf', page, owner, (id) => workLink(page, id));
      });
    });
    return () => cancelAnimationFrame(frame);
  });

  return {
    openWork(event: MouseEvent<HTMLDivElement>) {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
      const key = link?.pathname.match(/\/subjects\/([^/]+)\//)?.[1];
      if (!router || !viewer || !link || !key || link.origin !== location.origin || (current && !current())) return;
      if (!rememberHistoryReturnFocus(router, 'library-shelf', event, owner, { link, key })) return;
      event.preventDefault();
      void router.navigate({ href: link.getAttribute('href')! });
    },
    remember(subjectId: string, entry = false) {
      if (!router || !viewer || !region.current || (current && !current())) return;
      const link = workLink(region.current, subjectId);
      if (!link || !rememberHistoryReturnTarget(router, 'library-shelf', subjectId, owner, link) || !entry) return;
      // Only this exact push can turn the management page's Library link into a Back action.
      const history = router.history;
      const from = history.location.state.__TSR_index;
      const stop = history.subscribe(({ action, location }) => {
        stop();
        const key = location.state.__TSR_key;
        if (
          action.type === 'PUSH' &&
          key &&
          location.state.__TSR_index === from + 1 &&
          location.state.libraryShelfReturn?.subjectId === subjectId
        )
          entries.set(router, { viewer, key });
      });
    },
  };
}

export function returnToShelf(router: AnyRouter, viewer: string, event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const visit = entries.get(router);
  if (visit?.viewer !== viewer || router.history.location.state.__TSR_key !== visit.key) return;
  event.preventDefault();
  router.history.back();
}
