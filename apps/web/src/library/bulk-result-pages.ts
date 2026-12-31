import { firstCursorPage, nextCursorPage, type CursorPage } from '../search/visited-pages';

/** Called only for an accepted read of this exact operation. A direct cursor is never a page count. */
export function bulkResultPages(
  previous: CursorPage[] | undefined,
  offered: string | null | undefined,
  target: string | undefined,
) {
  if (target === undefined) return firstCursorPage();
  const pages = previous ?? firstCursorPage();
  const index = pages.findLastIndex(({ cursor }) => cursor === target);
  if (index >= 0) return pages.slice(0, index + 1);
  if (target === offered) return nextCursorPage(pages, target) ?? firstCursorPage(target);
  return firstCursorPage(target);
}
