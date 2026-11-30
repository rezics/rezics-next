import { matchesCheckpointChapter } from './checkpoint-position';
import type { PassageBookmarkAddress } from './passage-bookmarks';
import type { BookChapterPage } from './source';

function selection(href: string) {
  const url = new URL(href, 'https://reader.invalid');
  return JSON.stringify([
    url.pathname,
    ...['view', 'subject', 'release', 'occurrence', 'bodyLanguage', 'bodyPost', 'bodyRevision', 'bodySha256'].map(
      (field) => url.searchParams.get(field),
    ),
  ]);
}

/** A single cross-chapter action held only by the live Reader Router. */
export function createPassageReopen() {
  let pending: { owner: string; address: PassageBookmarkAddress; selection: string } | undefined;
  let stopWatching: (() => void) | undefined;
  const cancel = () => {
    pending = undefined;
    stopWatching?.();
    stopWatching = undefined;
  };
  return {
    stage(owner: string, address: PassageBookmarkAddress, href: string, watch?: (cancel: () => void) => () => void) {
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
      cancel();
      if (intent.owner === owner && matchesCheckpointChapter(intent.address, page)) return intent.address;
    },
    cancel,
  };
}
