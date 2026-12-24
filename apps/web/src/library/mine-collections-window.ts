import { getLocale } from '../paraglide/runtime.js';
import { dynamicCollectionTitle } from './dynamic-collection';
import { LIBRARY_PAGE_LIMIT } from './reads';
import { COLLECTION_PREVIEW_PAGE_LIMIT } from './collection-preview';
import type { MineCollectionsSearch } from './mine-collections-address';
import type { MineCollectionsPage } from './mine-collections';
import { readMineCollectionsViewerPage } from './mine-collections-route';

// Logical states have localized labels only at Web. Retain matches while advancing
// their opaque frontier in separate bounded reads. Never expose an intermediate window.
export async function readCollectionWindow(data: MineCollectionsSearch, signal?: AbortSignal) {
  const first = await readMineCollectionsViewerPage({ data, ...(signal ? { signal } : {}) });
  if (!data.title || first.page.state !== 'loaded') return first;
  const locale = getLocale();
  const prefix = data.title.normalize('NFKC').toLowerCase();
  const limit = data.layout === 'previews' ? COLLECTION_PREVIEW_PAGE_LIMIT : LIBRARY_PAGE_LIMIT;
  const collections: MineCollectionsPage['collections'] = [];
  let page = first.page;
  let next = page.next;
  for (;;) {
    const matches = page.collections.filter(
      (item) =>
        !item.builtinKind || dynamicCollectionTitle(item, locale).normalize('NFKC').toLowerCase().startsWith(prefix),
    );
    // A full logical page needs a witness that another localized match exists.
    if (collections.length === limit && matches.length) break;
    collections.push(...matches);
    next = page.next;
    if (!next || (collections.length === limit && !page.collections.at(-1)?.builtinKind)) break;
    signal?.throwIfAborted();
    const step = await readMineCollectionsViewerPage({
      data: { ...data, cursor: next, remaining: limit - collections.length || limit },
      ...(signal ? { signal } : {}),
    });
    if (
      step.sessionSubject !== first.sessionSubject ||
      step.page.cursorReset ||
      step.requested.cursor !== next ||
      step.requested.title !== data.title ||
      step.requested.layout !== data.layout ||
      step.page.next === next
    )
      throw new Error('Collection continuation changed');
    if (step.page.state !== 'loaded') return { ...step, requested: first.requested };
    page = step.page;
  }
  return { ...first, page: { ...first.page, collections, navigationCollections: collections, next } };
}
