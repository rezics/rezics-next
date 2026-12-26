import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useLayoutEffect, type MouseEvent, type RefObject } from 'react';
import { browserObservation } from '../reader/lifetime';
import { rememberSavedChapter } from './hosted-checkpoint-return';
import { useSession } from '../session';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../shell/history-return-focus';
import type { ShelfColumnId } from '@rezics/ui/shelf-table';
import type { ShelfSort } from './shelf-params';

const entries = new WeakMap<AnyRouter, { viewer: string; key: string }>();
const sortFocus = new WeakMap<AnyRouter, { viewer: string; key: string; field: ShelfColumnId }>();

// The same author can appear under several titles or as a work in their own right.
function workLink(region: HTMLElement, key: string) {
  return Array.from(region.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) =>
    link.dataset.shelfCredit ? link.dataset.shelfCredit === key : link.pathname.includes('/subjects/' + key + '/'),
  );
}

export function useShelfReturn(
  region: RefObject<HTMLDivElement | null>,
  current: (() => boolean) | undefined,
  sort?: ShelfSort,
) {
  const router = useRouter({ warn: false });
  const client = useContext(QueryClientContext);
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : undefined;
  const owner = JSON.stringify([viewer, sort?.orderBy, sort?.direction]);
  useLayoutEffect(() => {
    const page = region.current;
    if (!router || !viewer || !page || typeof requestAnimationFrame === 'undefined') return;
    // Sorting replaces the entire window. Only the exact next visit may take focus
    // back to the activated header, and only if the reader hasn't moved on.
    const sorted = sortFocus.get(router);
    if (sorted) {
      sortFocus.delete(router);
      if (
        sorted.viewer === viewer &&
        sorted.key === router.history.location.state.__TSR_key &&
        page.ownerDocument.activeElement === page.ownerDocument.body &&
        (!current || current())
      ) {
        page.querySelector<HTMLButtonElement>(`th[data-shelf-column="${sorted.field}"][aria-sort] button`)?.focus();
      }
    }
    // Let the shelf settle after the phone navigation measures its clearance.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (region.current !== page || (current && !current())) return;
        restoreHistoryReturnFocus(router, 'library-shelf', page, owner, (id) => workLink(page, id));
      });
    });
    return () => cancelAnimationFrame(frame);
  });

  return {
    rememberSort(field: ShelfColumnId) {
      if (!router || !viewer || !region.current?.querySelector(`th[data-shelf-column="${field}"] button:focus`)) return;
      const stop = router.history.subscribe(({ action, location }) => {
        stop();
        const key = location.state.__TSR_key;
        if (action.type === 'PUSH' && key) sortFocus.set(router, { viewer, key, field });
      });
    },
    openWork(event: MouseEvent<HTMLDivElement>) {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
      const key = link?.dataset.shelfCredit ?? link?.pathname.match(/\/subjects\/([^/]+)\//)?.[1];
      if (!router || !viewer || !link || !key || link.origin !== location.origin || (current && !current())) return;
      if (!rememberHistoryReturnFocus(router, 'library-shelf', event, owner, { link, key })) return;
      event.preventDefault();
      const href = link.getAttribute('href')!;
      const origin = router.history.location.state.__TSR_key;
      if (client && origin && link.search === '?open=read') {
        const session = browserObservation(client);
        const captured = session.getSnapshot();
        const locale = link.pathname.split('/')[1];
        if (captured.state === 'signed-in' && captured.observation.subject === viewer)
          rememberSavedChapter(router, href, {
            key: origin,
            subjectId: key,
            preview: true,
            page: null,
            current: (cache, language, subject) =>
              cache === client && language === locale && subject === viewer && session.getSnapshot() === captured,
          });
      }
      void router.navigate({ href });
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
