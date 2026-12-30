import { sameBookLanguagePreference } from './languages';
import { BOOK_OUTLINE_WINDOW_SIZE } from './outline-state';
import {
  BOOK_ANCESTOR_LIMIT,
  BOOK_CONTENTS_LIMIT,
  BOOK_CURSOR_LIMIT,
  bookAddressWithinBounds,
  bookPageMatches,
  samePublication,
  type BookChapterAddress,
  type BookContentsPage,
  type BookOccurrence,
  type HostedBookSource,
} from './source';

export type BookTitleDirection = 'before' | 'after';
type Position =
  | { kind: 'index'; cursor: string | null }
  | { kind: 'siblings'; parent: string | null; cursor: string | null; last?: true; around?: string };
type Window = {
  rows: readonly BookOccurrence[];
  before: Position | undefined;
  after: Position | undefined;
};
type Edge = 'end' | 'more' | 'loading' | 'paused' | 'failed';
export type BookTitleResults = Readonly<{
  pages: readonly (readonly BookOccurrence[])[];
  before: Edge;
  after: Edge;
  retired: boolean;
}>;

const scanLimit = 8;
const retainedRows = 3 * BOOK_CONTENTS_LIMIT;

function siblings(parent: string | null, cursor: string | null): Position {
  return { kind: 'siblings', parent, cursor };
}

/** One segment in preorder, ending at the next readable or structural branch. On ascent the
 * child's occurrence seeks its parent window again. No stack of prior pages or matches is needed. */
function segment(page: BookContentsPage, direction: BookTitleDirection, around: string | undefined): Window {
  const { rows, address, continuation, previousCursor } = page;
  const parent = address.parentOccurrenceId;
  const marker = around === undefined ? -1 : rows.findIndex((row) => row.occurrenceId === around && 'contents' in row);
  if ((around !== undefined && marker < 0) || continuation.state === 'unavailable')
    throw new Error('Missing title search boundary');

  const up: Position | undefined =
    parent === null
      ? undefined
      : {
          kind: 'siblings',
          parent: page.ancestors.at(-1)?.occurrenceId ?? null,
          cursor: null,
          around: parent,
        };
  const branch = (row: BookOccurrence) => 'contents' in row;
  const left =
    direction === 'after' ? marker : rows.findLastIndex((row, i) => (marker < 0 || i < marker) && branch(row));
  const right = direction === 'before' ? marker : rows.findIndex((row, i) => i > marker && branch(row));
  if (parent !== null && page.ancestors.length + 1 >= BOOK_ANCESTOR_LIMIT && (left >= 0 || right >= 0))
    throw new Error('Title search exceeds the outline depth');

  // A volume can have its own text. It belongs just before its children, exactly once in both directions.
  return {
    rows: rows.slice(left + 1, right < 0 ? rows.length : right + 1),
    before:
      left >= 0
        ? { kind: 'siblings', parent: rows[left]!.occurrenceId, cursor: null, last: true }
        : previousCursor !== undefined
          ? siblings(parent, previousCursor)
          : up,
    after:
      right >= 0
        ? siblings(rows[right]!.occurrenceId, null)
        : continuation.state === 'more'
          ? siblings(parent, continuation.cursor)
          : up,
  };
}

/** A private visit for one query and one admission. Every step reads current metadata, including on return. */
export function createBookTitleSearch(
  source: HostedBookSource,
  address: BookChapterAddress,
  locale: string,
  text: string,
  current: () => boolean,
) {
  const observation = source.getSnapshot();
  const initial: Position = source.searchContents ? { kind: 'index', cursor: null } : siblings(null, null);
  const fold = (value: string) => value.normalize('NFKC').toLocaleLowerCase(locale);
  const needle = fold(text);
  const listeners = new Set<() => void>();
  const positions: Record<BookTitleDirection, Position | undefined> = { before: undefined, after: initial };
  const windows: Window[] = [];
  const retained = new Set<string>();
  let snapshot: BookTitleResults = { pages: [], before: 'end', after: 'more', retired: false };
  let request: AbortController | undefined;
  const publish = (next: BookTitleResults) => {
    snapshot = next;
    for (const notify of listeners) notify();
  };
  const active = () => observation.state === 'current' && source.getSnapshot() === observation && current();
  function retire() {
    request?.abort();
    request = undefined;
    windows.length = 0;
    retained.clear();
    positions.before = positions.after = undefined;
    publish({ pages: [], before: 'end', after: 'end', retired: true });
  }

  async function read(position: Position, side: BookTitleDirection, signal: AbortSignal): Promise<Window | null> {
    const { cursor } = position;
    if (position.kind === 'index') {
      if (!source.searchContents) return null;
      const result = await source.searchContents({ address, locale, text, cursor }, signal);
      const boundary = (value: string | null | undefined): Position | undefined => {
        if (value === undefined) return;
        if (value !== null && (!value || value.length > BOOK_CURSOR_LIMIT || value === cursor))
          throw new Error('Invalid title search cursor');
        return { kind: 'index', cursor: value };
      };
      if (result.rows.length > BOOK_CONTENTS_LIMIT || (cursor === null) !== (result.previousCursor === undefined))
        throw new Error('Invalid title search window');
      return {
        rows: result.rows,
        before: boundary(result.previousCursor),
        after: result.nextCursor === null ? undefined : boundary(result.nextCursor),
      };
    }
    const input = {
      address: { ...address, kind: 'contents', parentOccurrenceId: position.parent, cursor, selection: null },
      locale,
      limit: BOOK_CONTENTS_LIMIT,
      ancestorLimit: BOOK_ANCESTOR_LIMIT,
      outlineWindow: position.last ? 'last' : true,
      ...(position.around ? { around: position.around } : {}),
    } as const;
    const result = await source.read(input, signal);
    if (result.state === 'unavailable') throw new Error('Title search unavailable');
    if (result.state !== 'ready') return null;
    if (
      result.page.kind !== 'contents' ||
      !bookPageMatches(input, result.page) ||
      (cursor !== null && result.page.previousCursor === undefined) ||
      (position.last && result.page.continuation.state !== 'end')
    )
      throw new Error('Invalid title search metadata');
    return segment(result.page, side, position.around);
  }

  async function load(side: BookTitleDirection, beforeInsert?: () => boolean) {
    if (request || !positions[side] || snapshot.retired) return;
    if (!active()) return retire();
    const controller = new AbortController();
    request = controller;
    publish({ ...snapshot, [side]: 'loading' });
    if (controller.signal.aborted) return;
    // The source owns a disjoint occurrence order. Guard overlaps within the retained and incoming windows.
    const fresh = new Set<string>();
    const pending: Window[] = [];
    let frontier: Position | undefined = positions[side];
    let failed = false;
    try {
      for (let count = 0; count < scanLimit && frontier && fresh.size < BOOK_OUTLINE_WINDOW_SIZE; count++) {
        const from: Position = frontier;
        const page = await read(from, side, controller.signal);
        if (controller.signal.aborted) return;
        if (!page || !active()) return retire();
        const rows = page.rows.filter((row) => {
          if (
            !('chapter' in row) ||
            row.occurrenceId !== row.chapter.selection.occurrenceId ||
            !bookAddressWithinBounds(row.chapter) ||
            !samePublication(row.chapter.publication, address.publication) ||
            !sameBookLanguagePreference(row.chapter.languagePreference, address.languagePreference) ||
            (from.kind === 'siblings' && !fold(row.title).includes(needle)) ||
            retained.has(row.occurrenceId) ||
            fresh.has(row.occurrenceId)
          )
            return false;
          fresh.add(row.occurrenceId);
          return true;
        });
        // Advance only after a successful read. A late failure still publishes all earlier matches.
        frontier = page[side];
        if (rows.length) pending.push({ ...page, rows });
        else if (!pending.length) positions[side] = frontier;
      }
    } catch {
      if (controller.signal.aborted) return;
      if (!active()) return retire();
      failed = true;
    } finally {
      if (request === controller) request = undefined;
    }
    if (pending.length && beforeInsert && !beforeInsert()) {
      publish({ ...snapshot, [side]: 'more' });
      return;
    }
    positions[side] = frontier;
    const trimmed = retained.size + fresh.size > retainedRows;
    while (retained.size + fresh.size > retainedRows) {
      const removed = side === 'after' ? windows.shift()! : windows.pop()!;
      for (const row of removed.rows) retained.delete(row.occurrenceId);
    }
    for (const page of pending) {
      if (side === 'after') windows.push(page);
      else windows.unshift(page);
    }
    for (const id of fresh) retained.add(id);
    if (trimmed) {
      if (side === 'after') positions.before = windows[0]!.before;
      else positions.after = windows.at(-1)!.after;
    }
    const edge = (key: BookTitleDirection): Edge => {
      if (!positions[key]) return 'end';
      if (key === side) return failed ? 'failed' : pending.length ? 'more' : 'paused';
      return trimmed ? 'more' : snapshot[key];
    };
    publish({
      pages: pending.length ? windows.map((page) => page.rows) : snapshot.pages,
      before: edge('before'),
      after: edge('after'),
      retired: false,
    });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    connect() {
      if (snapshot.retired && active()) {
        positions.after = initial;
        publish({ pages: [], before: 'end', after: 'more', retired: false });
      }
      const stop = source.subscribe(retire);
      if (!active()) retire();
      return () => {
        stop();
        retire();
      };
    },
    load,
  };
}
