import { readWithin } from '../kernel/read-deadline';
import type { BodyRead, BodyRequest, BodyRow } from './body-read';
import type { KnowledgeNavigationReader } from './navigation-model';
import type { KnowledgeNotebookRow } from './navigation-read';

export type DirectoryBodyReader = (
  request: BodyRequest & { notebookId: string },
  signal: AbortSignal,
) => Promise<BodyRead>;

type BookPosition = Pick<KnowledgeNotebookRow, 'notebookId' | 'structureRevisionId'> & { cursor: string | null };
type Place = { directory: string | null; book?: BookPosition; skipped?: boolean };
export type DirectoryPosition = {
  q: string;
  page: number;
  here: Place;
  previous: readonly Place[];
};

export type DirectoryProgress = {
  position: DirectoryPosition;
  examined: number;
  notebook?: KnowledgeNotebookRow;
  peers?: readonly string[];
};

type Group = {
  state: 'ready';
  rows: BodyRow[];
  next?: Place | undefined;
  skip?: Place | undefined;
};
type Outcome = Group | { state: 'unavailable' | 'changed' | 'denied' | 'signed-out' | 'retired' };

export function startDirectoryScan(q: string): DirectoryPosition {
  return { q, page: 1, here: { directory: null }, previous: [] };
}

export function advanceDirectoryScan(position: DirectoryPosition, next: Place): DirectoryPosition {
  return {
    ...position,
    page: position.page + 1,
    here: next,
    previous: [...position.previous, position.here].slice(-8),
  };
}

function locate(notebook: KnowledgeNotebookRow, cursor: string | null = null): BookPosition {
  return { notebookId: notebook.notebookId, structureRevisionId: notebook.structureRevisionId, cursor };
}

/**
 * Search from a directory address, never a remembered list of notebooks. A page with hits
 * always has a precise supplying window. Reopen only that window on Back, even if now empty.
 */
export async function scanDirectory(
  initial: DirectoryPosition,
  subjectId: string | undefined,
  directory: KnowledgeNavigationReader,
  find: DirectoryBodyReader,
  signal: AbortSignal,
  restore: boolean,
  progress: (step: DirectoryProgress) => void,
): Promise<Outcome> {
  const { q, previous, page } = initial;
  let { here } = initial;
  let examined = 0;
  const directories = new Set(previous.map((place) => place.directory));
  const changed = { state: 'changed' } as const;
  const empty: Group = { state: 'ready', rows: [] };
  const limit = 8;
  for (let reads = 0; reads < limit;) {
    signal.throwIfAborted();
    const cursor = here.directory;
    const skipped = here.skipped ? { skipped: true } : {};
    progress({ position: { q, page, previous, here }, examined });
    const listing = await readWithin(
      (abort) =>
        directory({ kind: 'owned', ...(subjectId ? { subjectId } : {}), ...(cursor ? { cursor } : {}) }, abort),
      signal,
      20_000,
    );
    reads++;
    if (listing.state !== 'ready') return listing;
    if (listing.page.kind !== 'owned') return changed;
    const { notebooks, next } = listing.page;
    const peers = notebooks.map((book) => book.notebookId);
    if (new Set(peers).size !== peers.length) return changed;
    directories.add(cursor);
    if (next && directories.has(next)) return changed;
    const following = next ? { directory: next, ...skipped } : undefined;
    let index = here.book ? peers.indexOf(here.book.notebookId) : 0;
    if (index < 0) return changed;
    for (; index < notebooks.length; index++) {
      const notebook = notebooks[index]!;
      const first = here.book ?? locate(notebook);
      if (first.structureRevisionId !== notebook.structureRevisionId || first.notebookId !== notebook.notebookId)
        return changed;
      const after = notebooks[index + 1];
      const onward = after ? { directory: cursor, book: locate(after), ...skipped } : following;
      // Cursor strings are opaque within their own notebook, never comparable between readers.
      const windows = new Set(
        previous.flatMap(({ book }) => (book?.notebookId === first.notebookId ? [book.cursor] : [])),
      );
      for (let book = first; ;) {
        const place = { directory: cursor, book, ...skipped };
        if (reads === limit) return { ...empty, next: place };
        signal.throwIfAborted();
        progress({ position: { q, page, previous, here: place }, examined, notebook, peers });
        const result = await readWithin(
          (abort) => find({ notebookId: book.notebookId, q, cursor: book.cursor }, abort),
          signal,
          20_000,
        );
        reads++;
        if (result.state !== 'ready') return result;
        windows.add(book.cursor);
        if (result.structureRevisionId !== book.structureRevisionId || (result.next && windows.has(result.next)))
          return changed;
        examined += result.examined;
        progress({ position: { q, page, previous, here: place }, examined, notebook, peers });
        const more = result.next ? locate(notebook, result.next) : undefined;
        if (result.rows.length || restore || reads === limit) {
          return {
            state: 'ready',
            rows: result.rows,
            next: more ? { ...place, book: more } : onward,
            skip: more && onward ? { ...onward, skipped: true } : undefined,
          };
        }
        if (!more) break;
        book = more;
      }
      if (!onward) return empty;
      here = onward;
    }
    if (!following) return empty;
    if (reads === limit) return { ...empty, next: following };
    here = following;
  }
  return changed;
}
