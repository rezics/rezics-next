import { passageBookmarkChapterOf, samePassageChapter } from './passage-bookmarks';
import type { DevicePassageAddress } from './device-passage-bookmarks';
import type { BookChapterPage } from './source';

function selection(href: string) {
  const url = new URL(href, 'https://reader.invalid');
  return JSON.stringify([
    url.pathname,
    ...[
      'view',
      'subject',
      'release',
      'occurrence',
      'bodyLanguage',
      'bodyPost',
      'bodyDocument',
      'bodyRevision',
      'bodySha256',
    ].map((field) => url.searchParams.get(field)),
  ]);
}

/** No private block, bookmark name or excerpt travels through the chapter URL or browser history. */
export type PassageOrigin = { address: DevicePassageAddress; href: string; historyKey?: string | undefined };

type Journey = { owner: string; address: DevicePassageAddress; selection: string; origin?: PassageOrigin | undefined };

/** One deliberate detour and at most one return, owned by the live Reader Router. */
export function createPassageReopen() {
  let pending: Journey | undefined;
  let away: Journey | undefined;
  let stopWatching: (() => void) | undefined;
  const cancel = () => {
    pending = undefined;
    away = undefined;
    stopWatching?.();
    stopWatching = undefined;
  };
  return {
    stage(
      owner: string,
      address: DevicePassageAddress,
      href: string,
      watch?: (cancel: () => void) => () => void,
      origin?: PassageOrigin,
    ) {
      cancel();
      pending = { owner, address, selection: selection(href), origin };
      stopWatching = watch?.(cancel);
    },
    observe(href: string, historyKey?: string) {
      if (away) {
        const { origin, owner } = away;
        cancel();
        // Only an actual return to this entry, never a fresh link to the same text.
        if (historyKey && historyKey === origin?.historyKey)
          pending = { owner, address: origin.address, selection: selection(href) };
      } else if (pending && pending.selection !== selection(href)) cancel();
    },
    take(owner: string, page: BookChapterPage, onOrigin?: (origin: PassageOrigin) => void) {
      const intent = pending;
      if (!intent) return;
      if (intent.owner !== owner) {
        cancel();
        return;
      }
      // The outgoing chapter can still render while the exact destination is loading.
      const chapter = passageBookmarkChapterOf(page);
      if (!chapter || !samePassageChapter(intent.address, chapter)) return;
      cancel();
      if (intent.origin) {
        if (intent.origin.historyKey) away = intent;
        onOrigin?.(intent.origin);
      }
      return intent.address;
    },
    cancel,
  };
}
