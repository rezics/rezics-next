import type { LibraryBulkOperation } from './bulk-operation-recovery';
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

export type BulkResultRequest = { cursor: string | undefined; offered: string | null | undefined };

/** Keep the attempted coordinate across read failures. Advance the accepted trail only on success. */
export function bulkResultRequest(
  state: {
    request?: BulkResultRequest;
    read?: { state: string; page?: { next: string | null } };
    page?: { next: string | null } | undefined;
  },
  cursor: string | undefined,
): BulkResultRequest {
  const page = state.read?.page ?? state.page;
  return { cursor, offered: page ? page.next : state.request?.offered };
}

export function bulkWorkPending(operation: LibraryBulkOperation) {
  return ['queued', 'discovering', 'expanding', 'applying', 'reconciling'].includes(operation.phase);
}
