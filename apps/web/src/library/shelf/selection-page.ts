import type { ShelfPosition } from './entries-window-navigation';
import { readShelfLabelReviewPage, samePersonalLibraryAddress } from './personal-library-server';
import type { ShelfLabelPopulation } from './shelf-label-selection';
import { shelfTitleFilter, type ShelfSearch } from './shelf-params';

export async function readSelectionPage(
  address: ShelfLabelPopulation,
  viewer: string,
  position: ShelfPosition,
  inventory?: AbortSignal,
) {
  const { type, state, orderBy, direction } = address;
  const cursor = typeof position === 'string' ? position : null;
  const numbered = typeof position === 'number' ? { page: position } : {};
  const requested = { ...address, cursor, ...numbered };
  const search: ShelfSearch = {
    orderBy,
    direction,
    ...shelfTitleFilter(address),
    ...(type ? { type } : {}),
    ...(state ? { state } : {}),
    ...(cursor ? { cursor } : numbered.page ? { page: String(numbered.page) } : {}),
  };
  const page = await readShelfLabelReviewPage(
    inventory ? { data: { search, viewer, inventory: true }, signal: inventory } : { data: { search, viewer } },
  );
  return page?.sessionSubject === viewer && samePersonalLibraryAddress(page.requested, requested) ? page.entries : null;
}

/** Re-read the exact current window after a suggested native preview. */
export const statusSelectionReader = { read: readSelectionPage };
