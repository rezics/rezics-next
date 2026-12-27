import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useLayoutEffect, type MouseEvent, type RefObject } from 'react';
import { browserObservation, browserSessionOwner } from '../reader/lifetime';
import { rememberSavedChapter } from './hosted-checkpoint-return';
import { useSession } from '../session';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../shell/history-return-focus';
import type { ShelfColumnId } from '@rezics/ui/shelf-table';
import type { PersonalLibraryEntry } from './entries-read';
import type { ShelfRow } from './shelf-rows';
import type { ShelfSort } from './shelf-params';

const entries = new WeakMap<AnyRouter, { viewer: string; key: string }>();
const sortFocus = new WeakMap<AnyRouter, { viewer: string; key: string; field: ShelfColumnId | 'menu' }>();

// The same author can appear under several titles or as a work in their own right.
function workLink(region: HTMLElement, key: string) {
  return Array.from(region.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) =>
    link.dataset.shelfCredit ? link.dataset.shelfCredit === key : link.pathname.includes('/subjects/' + key + '/'),
  );
}

export type OpenShelfChapter = (event: MouseEvent<HTMLAnchorElement>, entry: PersonalLibraryEntry) => void;

// Only an in-memory focus key. A fresh entry for the same edition cannot inherit this return.
function chapterKey(entry: PersonalLibraryEntry) {
  return 'chapter:' + entry.subjectId + ':' + entry.incarnationId + ':' + browserSessionOwner.getSnapshot().revision;
}

// The toolbar survives a preparing or unavailable read, even when the result rows do not.
export function useShelfSortReturn(region: RefObject<HTMLElement | null>, current?: () => boolean) {
  const router = useRouter({ warn: false });
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : undefined;
  useLayoutEffect(() => {
    const page = region.current;
    if (!router || !viewer || !page || (current && !current())) return;
    const sorted = sortFocus.get(router);
    if (!sorted) return;
    sortFocus.delete(router);
    if (
      sorted.viewer !== viewer ||
      sorted.key !== router.history.location.state.__TSR_key ||
      page.ownerDocument.activeElement !== page.ownerDocument.body
    )
      return;
    const header =
      sorted.field !== 'menu'
        ? page.querySelector<HTMLButtonElement>(`th[data-shelf-column="${sorted.field}"][aria-sort] button`)
        : null;
    const control = header ?? page.querySelector<HTMLButtonElement>('[data-shelf-sort] button');
    const collapsed = control?.closest('details:not([open])');
    if (collapsed) collapsed.querySelector('summary')?.focus();
    else control?.focus();
  });

  return (field: ShelfColumnId | 'menu') => {
    if (!router || !viewer || (current && !current())) return;
    if (field !== 'menu' && !region.current?.querySelector(`th[data-shelf-column="${field}"] button:focus`)) return;
    const stop = router.history.subscribe(({ action, location }) => {
      stop();
      const key = location.state.__TSR_key;
      if (action.type === 'PUSH' && key) sortFocus.set(router, { viewer, key, field });
    });
  };
}

export function useShelfReturn(
  region: RefObject<HTMLDivElement | null>,
  current: (() => boolean) | undefined,
  sort?: ShelfSort,
  rows?: readonly ShelfRow[],
) {
  const router = useRouter({ warn: false });
  const client = useContext(QueryClientContext);
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : undefined;
  const owner = JSON.stringify([viewer, sort?.orderBy, sort?.direction]);
  useLayoutEffect(() => {
    const page = region.current;
    if (!router || !viewer || !page || typeof requestAnimationFrame === 'undefined') return;
    // Let the shelf settle after the phone navigation measures its clearance.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (region.current !== page || (current && !current())) return;
        restoreHistoryReturnFocus(router, 'library-shelf', page, owner, (id) => {
          if (!id.startsWith('chapter:')) return workLink(page, id);
          const row = rows?.find(({ entry }) => entry.incarnationId && chapterKey(entry) === id);
          if (row && row.entry.subject?.id === row.entry.subjectId) return workLink(page, row.entry.subjectId);
        });
      });
    });
    return () => cancelAnimationFrame(frame);
  });

  function rememberReader(link: HTMLAnchorElement, subjectId: string, direct = false) {
    const key = router?.history.location.state.__TSR_key;
    if (!router || !client || !viewer || !key) return false;
    const observation = browserObservation(client);
    const captured = observation.getSnapshot();
    if (captured.state !== 'signed-in' || captured.observation.subject !== viewer) return false;
    const locale = link.pathname.split('/')[1];
    rememberSavedChapter(router, link.getAttribute('href')!, {
      key,
      subjectId,
      ...(direct ? { direct: true as const } : {}),
      preview: true,
      page: null,
      current: (cache, language, subject) =>
        cache === client && language === locale && subject === viewer && observation.getSnapshot() === captured,
    });
    return true;
  }

  return {
    openChapter(event: MouseEvent<HTMLAnchorElement>, entry: PersonalLibraryEntry) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      const link = event.currentTarget;
      if (
        !router ||
        link.origin !== location.origin ||
        (current && !current()) ||
        !rememberReader(link, entry.subjectId, true)
      )
        return;
      const title = region.current && workLink(region.current, entry.subjectId);
      if (title && entry.incarnationId)
        rememberHistoryReturnTarget(router, 'library-shelf', chapterKey(entry), owner, title);
      void router.navigate({ href: link.getAttribute('href')! });
    },
    openWork(event: MouseEvent<HTMLDivElement>) {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
      const key = link?.dataset.shelfCredit ?? link?.pathname.match(/\/subjects\/([^/]+)\//)?.[1];
      if (!router || !viewer || !link || !key || link.origin !== location.origin || (current && !current())) return;
      if (!rememberHistoryReturnFocus(router, 'library-shelf', event, owner, { link, key })) return;
      event.preventDefault();
      const href = link.getAttribute('href')!;
      if (link.search === '?open=read') rememberReader(link, key);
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
