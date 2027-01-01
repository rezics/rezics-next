import { readWithin } from '../kernel/read-deadline';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor, type CursorHistory } from '../search/visited-pages';
import type { KnowledgeNavigationRequest, KnowledgeNavigationResult } from './navigation-read';

/** One visible group at an exact parent. Carry the supplying address even when a later read fails. */
export async function readNavigationWindow(
  start: KnowledgeNavigationRequest,
  read: (request: KnowledgeNavigationRequest, signal: AbortSignal) => Promise<KnowledgeNavigationResult>,
  signal: AbortSignal,
  options: {
    current: () => boolean;
    follow?: () => boolean;
    revision?: string | undefined;
    history?: CursorHistory | undefined;
    prior?: readonly (string | undefined)[];
  },
) {
  let request = start;
  let revision = options.revision;
  let replaced = false;
  let paused = false;
  const group = await readSparseWindows<KnowledgeNavigationResult>({
    ...options,
    follow: () => {
      paused = options.follow?.() === false;
      return !paused;
    },
    cursor: start.cursor ?? null,
    signal,
    async read(cursor, signal) {
      if (cursor !== (start.cursor ?? null) && cursor !== null) request = { ...start, cursor };
      let result: KnowledgeNavigationResult;
      try {
        result = await readWithin((active) => read(request, active), signal, 15_000);
      } catch (error) {
        if (isPlatformClosedError(error)) throw error;
        return { state: 'unavailable' };
      }
      if (result.state !== 'ready') return result;
      const { page } = result;
      if (page.kind !== request.kind) return { state: 'unavailable' };
      if (page.kind === 'outline') {
        if (
          request.kind !== 'outline' ||
          page.notebookId !== request.notebookId ||
          page.parentPlacementId !== request.parentPlacementId
        )
          return { state: 'unavailable' };
        if (revision !== undefined && page.structureRevisionId !== revision) {
          replaced = true;
          return { state: 'changed' };
        }
        revision = page.structureRevisionId;
      }
      return result;
    },
    next(result) {
      if (result.state !== 'ready') return;
      const { page } = result;
      const rows = page.kind === 'owned' ? (page.documents ?? page.notebooks) : page.placements;
      return rows.length ? null : page.next;
    },
  });
  let result = group.value;
  if (
    result.state === 'ready' &&
    result.page.next &&
    (group.reason === 'cycle' ||
      seenCursor(group.history, result.page.next) ||
      options.prior?.includes(result.page.next))
  ) {
    // A loop is not an empty collection. Keep admitted rows and suppress only its invalid continuation.
    const { page } = result;
    const rows = page.kind === 'owned' ? (page.documents ?? page.notebooks) : page.placements;
    result = rows.length ? { state: 'ready', page: { ...page, next: null } } : { state: 'unavailable' };
  }
  return { request, result, revision, history: group.history, replaced, paused };
}
