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

/** A single cross-chapter action held only by the live Reader Router. */
export function createPassageReopen() {
  let pending: { owner: string; address: DevicePassageAddress; selection: string } | undefined;
  let stopWatching: (() => void) | undefined;
  const cancel = () => {
    pending = undefined;
    stopWatching?.();
    stopWatching = undefined;
  };
  return {
    stage(owner: string, address: DevicePassageAddress, href: string, watch?: (cancel: () => void) => () => void) {
      cancel();
      pending = { owner, address, selection: selection(href) };
      stopWatching = watch?.(cancel);
    },
    observe(href: string) {
      if (pending && pending.selection !== selection(href)) cancel();
    },
    take(owner: string, page: BookChapterPage) {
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
      return intent.address;
    },
    cancel,
  };
}
