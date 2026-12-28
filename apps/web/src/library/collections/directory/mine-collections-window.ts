import { getLocale } from '../../../paraglide/runtime.js';
import { dynamicCollectionTitle } from '../reader/dynamic-collection';
import { LIBRARY_PAGE_LIMIT } from '../../read-query';
import { COLLECTION_PREVIEW_PAGE_LIMIT } from './collection-preview';
import type { MineCollectionsSearch } from './mine-collections-address';
import type { MineCollection } from './mine-collections';
import { readMineCollectionsViewerPage, type MineCollectionsViewerPage } from './mine-collections-route';

export type CollectionWindow = MineCollectionsViewerPage & {
  preparation?: {
    cursor: string;
    width: number;
    matches: MineCollection[];
  };
};

/** A loader, refresh or preparation tick performs exactly one private read.
 * The current viewer's query retains the frontier through transient errors. */
export async function readCollectionWindow(
  data: MineCollectionsSearch,
  signal?: AbortSignal,
  prior?: CollectionWindow,
): Promise<CollectionWindow> {
  const progress = prior?.preparation;
  const step = await readMineCollectionsViewerPage({
    data: progress ? { ...data, cursor: progress.cursor, remaining: progress.width } : data,
    ...(signal ? { signal } : {}),
  });
  if (!data.title) return step;
  const page = step.page;
  if (progress && prior) {
    if (
      step.sessionSubject !== prior.sessionSubject ||
      !page.signedIn ||
      page.state === 'denied' ||
      step.requested.cursor !== progress.cursor ||
      step.requested.title !== data.title ||
      step.requested.layout !== data.layout ||
      page.cursorReset ||
      page.next === progress.cursor
    ) {
      return {
        ...step,
        requested: prior.requested,
        page: { signedIn: page.signedIn, state: 'unavailable', collections: [], next: null },
      };
    }
    if (page.state !== 'loaded')
      return { ...prior, page: { ...prior.page, state: page.state === 'error' ? 'error' : 'unavailable' } };
  } else if (page.state !== 'loaded') return step;

  const { requested, sessionSubject, pins, page: original } = prior && progress ? prior : step;
  const envelope = { requested, sessionSubject, pins };
  const limit = data.layout === 'previews' ? COLLECTION_PREVIEW_PAGE_LIMIT : LIBRARY_PAGE_LIMIT;
  const prefix = data.title.normalize('NFKC').toLowerCase();
  const locale = getLocale();
  const settled = progress?.matches ?? [];
  const matches = page.collections.filter(
    (item) =>
      !item.builtinKind || dynamicCollectionTitle(item, locale).normalize('NFKC').toLowerCase().startsWith(prefix),
  );
  const pending = (cursor: string, width: number, retained: MineCollection[]): CollectionWindow => ({
    ...envelope,
    page: { ...original, state: 'preparing', collections: [], navigationCollections: [], next: null },
    preparation: { cursor, width, matches: retained },
  });
  const complete = (collections: MineCollection[], next: string | null): CollectionWindow => ({
    ...envelope,
    page: { ...original, state: 'loaded', collections, navigationCollections: collections, next },
  });

  const room = limit - settled.length;
  // A full logical window needs a witness. Skip wholly negative probes and
  // keep the opaque position immediately before the first positive probe.
  if (progress && !room && matches.length) return complete(settled, progress.cursor);
  if (progress && matches.length > room) {
    // Obtain the exact native cursor at the cut, without retaining overflow
    // or turning a sparse suffix into a series of single-descriptor requests.
    const cut = page.collections.indexOf(matches[room - 1]!) + 1;
    return pending(progress.cursor, cut, settled);
  }
  const collections = [...settled, ...matches];
  if (!page.next) return complete(collections, null);
  // Once stored titles begin, every remaining row is an indexed hit.
  if (!page.collections.at(-1)?.builtinKind) {
    if (collections.length === limit) return complete(collections, page.next);
    return pending(page.next, limit - collections.length, collections);
  }
  return pending(page.next, limit, collections);
}
