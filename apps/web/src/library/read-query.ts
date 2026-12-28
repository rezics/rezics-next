/** One rendered library list page. The kernel allows at most 100. */
export const LIBRARY_PAGE_LIMIT = 100;

/** FULL view for a single library record. */
export function libraryFullQuery(): { view: 'FULL' } {
  return { view: 'FULL' };
}

/** FULL view for one library list page, omitting a cursor the caller does not have. */
export function libraryListQuery(
  cursor?: string,
  limit = LIBRARY_PAGE_LIMIT,
): { view: 'FULL'; limit: number; cursor?: string } {
  return cursor ? { view: 'FULL', limit, cursor } : { view: 'FULL', limit };
}
