import type { ChapterQueueReturn } from './chapter-queue';
import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter, RouterHistory } from '@tanstack/react-router';
import type { Locale } from '../../paraglide/runtime.js';
import type { CheckpointReturnPage } from './hosted-checkpoint-window';
import type { ReadingPick } from './reading-order';

type Origin = {
  key: string;
  // Only an indirect work link needs to resolve its read intent before entering the reader.
  page: CheckpointReturnPage | null;
  direct?: true;
  queue?: ChapterQueueReturn;
  readingNow?: true;
  current: (client: QueryClient, locale: Locale, viewer: string | null) => boolean;
};
type Visit = Origin & {
  index: number;
  href: string;
  readerKey?: string;
  advancing?: { href: string; pick: ReadingPick };
  preview: boolean | 'books';
  subjectId: string;
  retire: () => void;
};

// One cursor and live reader visit per router. Neither the checkpoint nor the list address enters history state.
const visits = new WeakMap<AnyRouter, Visit>();

// A detour through interactive reading remains part of the same Book visit.
// Keep the private return in memory and check the reader again on the way back.
function sameBook(reader: string, address: { pathname: string; href: string }, subjectId: string) {
  if (address.pathname === reader) return true;
  return (
    address.pathname === reader.replace(/\/read$/, '/play') &&
    new URL(address.href, 'https://rezics.invalid').searchParams.get('subject') === subjectId
  );
}

export function rememberSavedChapter(
  router: AnyRouter,
  expected: string,
  origin: Origin & Pick<Visit, 'preview' | 'subjectId'>,
) {
  visits.get(router)?.retire();
  const history: RouterHistory = router.history;
  const { href, state } = history.location;
  const index = state.__TSR_index;
  if (!Number.isSafeInteger(index) || state.__TSR_key !== origin.key) return;
  let book: string | undefined;
  // An entry opens the work's private read intent. Only its immediate replacement with
  // the same subject's reader may acquire a return. Details and choosers are ordinary visits.
  let resolving = origin.page === null && !origin.direct;
  const stop = history.subscribe(({ action, location }) => {
    const { __TSR_key: key, __TSR_index: step } = location.state;
    if (!key || !Number.isSafeInteger(step)) return retire();
    if (book === undefined) {
      if (
        action.type !== 'PUSH' ||
        step !== index + 1 ||
        new URL(location.href, 'https://rezics.invalid').href !== new URL(expected, 'https://rezics.invalid').href
      )
        return retire();
      book = location.pathname;
      expected = '';
      if (resolving) return;
    } else if (resolving) {
      const url = new URL(location.href, 'https://rezics.invalid');
      if (
        action.type !== 'REPLACE' ||
        step !== index + 1 ||
        !/^\/[^/]+\/books\/[^/]+\/read$/.test(url.pathname) ||
        url.searchParams.get('subject') !== origin.subjectId ||
        url.searchParams.get('catalogueReturn') !== '1'
      )
        return retire();
      resolving = false;
      book = location.pathname;
    } else if (
      action.type === 'REPLACE' &&
      step === index + 1 &&
      visit.readerKey &&
      visit.advancing &&
      visit.queue?.order &&
      new URL(location.href, 'https://rezics.invalid').href ===
        new URL(visit.advancing.href, 'https://rezics.invalid').href
    ) {
      // Only the exact destination just chosen at a chapter ending can cross between books.
      const { pick } = visit.advancing;
      delete visit.advancing;
      book = location.pathname;
      visit.subjectId = pick.subjectId;
      visit.queue = {
        ...visit.queue,
        subjectId: pick.subjectId,
        revision: pick.revision,
        occurrence: pick.occurrence,
        order: { ...visit.queue.order, opened: pick },
      };
    } else if (key === origin.key && location.href === href && step === index) {
      // Forward may revisit the same chapter. A fresh push from the shelf needs a fresh opener.
      delete visit.readerKey;
      return;
    } else if (
      !sameBook(book, location, origin.subjectId) ||
      step <= index ||
      (!visit.readerKey && (action.type === 'PUSH' || action.type === 'REPLACE'))
    ) {
      return retire();
    }
    visit.readerKey = key;
  });
  function retire() {
    stop();
    if (origin.queue?.order) window.removeEventListener('pagehide', retire);
    if (visits.get(router) === visit) visits.delete(router);
  }
  const visit: Visit = { ...origin, href, index, retire };
  visits.set(router, visit);
  if (origin.queue?.order) window.addEventListener('pagehide', retire);
}

export function savedChapterOrigin(router: AnyRouter) {
  const visit = visits.get(router);
  const { href, state } = router.history.location;
  return visit?.page && visit.key === state.__TSR_key && visit.href === href && visit.index === state.__TSR_index
    ? visit
    : undefined;
}

export type SavedChapterExit = { preview: Visit['preview']; go: () => void; saved: () => void };

/** Reuse the reader's existing return. Replace a single direct entry, never an intervening visit. */
export function readingOrderStep(
  router: AnyRouter,
  client: QueryClient,
  locale: Locale,
  viewer: string,
  subjectId: string,
) {
  const visit = visits.get(router);
  const order = visit?.queue?.order;
  const state = router.history.location.state;
  if (!visit || !order?.opened || order.mode !== 'review' || state.__TSR_index !== visit.index + 1) return;
  const exit = savedChapterExit(router, client, locale, viewer, subjectId);
  const index = order.items.indexOf(order.opened);
  if (!exit || index < 0 || order.opened.subjectId !== subjectId) return;
  const pick = order.items[index + 1];
  const current = () =>
    visits.get(router) === visit &&
    visit.queue?.order === order &&
    state.__TSR_key === router.history.location.state.__TSR_key &&
    visit.current(client, locale, viewer);
  return {
    index,
    total: order.items.length,
    opened: order.opened,
    pick,
    back: exit.go,
    current,
    async advance(href: string) {
      if (
        !pick ||
        visit.advancing ||
        !current() ||
        !href.startsWith(`/${locale}/books/`) ||
        new URL(href, window.location.origin).searchParams.get('subject') !== pick.subjectId
      )
        return;
      const pending = { href, pick };
      visit.advancing = pending;
      try {
        await router.navigate({ href, replace: true });
      } finally {
        if (visit.advancing === pending) delete visit.advancing;
      }
    },
  };
}

/** Only cross the uninterrupted sequence of reader entries that followed a confirmed same-tab push. */
export function savedChapterExit(
  router: AnyRouter,
  client: QueryClient,
  locale: Locale,
  viewer: string,
  subjectId: string,
): SavedChapterExit | undefined {
  const visit = visits.get(router);
  const { history } = router;
  const current = history.location.state;
  if (
    !visit?.readerKey ||
    visit.readerKey !== current.__TSR_key ||
    current.__TSR_index <= visit.index ||
    visit.subjectId !== subjectId ||
    !visit.current(client, locale, viewer)
  )
    return;
  const active = () =>
    visits.get(router) === visit &&
    history.location.state.__TSR_key === current.__TSR_key &&
    visit.current(client, locale, viewer);
  return {
    preview: visit.preview,
    saved() {
      // A confirmed save moves this work above the boundary of every later page.
      if (visit.page && active()) {
        visit.page = { cursor: null, path: [] };
        visit.queue?.places.clear();
      }
    },
    go() {
      if (active()) history.go(visit.index - current.__TSR_index);
    },
  };
}
