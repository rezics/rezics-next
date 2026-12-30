import {
  BOOK_ANCESTOR_LIMIT,
  BOOK_CONTENTS_LIMIT,
  BOOK_CURSOR_LIMIT,
  bookAddressWithinBounds,
  bookPageMatches,
  samePublication,
  type BookChapterPage,
  type BookContentsAddress,
  type BookOccurrence,
  type HostedBookSource,
} from './source';
import { sameBookLanguagePreference } from './languages';

type Parent = string | null;
type Window = { cursor: string | null; around?: string };
type Page = {
  request: Window;
  rows: readonly BookOccurrence[];
  before: Window | undefined;
  after: Window | undefined;
};
type Edge = 'before' | 'after';
type Branch = {
  parent: Parent;
  expanded: boolean;
  pages: Page[];
  pending: Partial<Record<Edge, AbortController>>;
  failed: Set<Edge>;
  first: Window;
};
export type ChapterLine = {
  key: string;
  depth: number;
  path: readonly BookOccurrence[];
  fetch?: { parent: Parent; side: Edge }[];
} & (
  | { kind: 'row'; row: BookOccurrence; expanded: boolean }
  | { kind: 'edge'; parent: Parent; side: Edge; failed: boolean; busy: boolean }
);

const pageLimit = 9;
const branchLimit = 64;
const edgeKey = (parent: Parent, side: Edge) => side + ':' + (parent ?? '');
const frontier = (branch: Branch, side: Edge) =>
  side === 'before' ? branch.pages[0]?.before : branch.pages.length ? branch.pages.at(-1)?.after : branch.first;

/** Only the drawer owns these pages. The canonical Contents visit keeps its own return and cursor history. */
export function createReadingTree(
  source: HostedBookSource,
  chapter: BookChapterPage,
  locale: string,
  current: () => boolean,
) {
  const branches = new Map<Parent, Branch>();
  const listeners = new Set<() => void>();
  const active = chapter.address.selection.occurrenceId;
  const releaseParent = chapter.releaseParentOccurrenceId;
  let path = releaseParent === null ? [active] : [...chapter.ancestors.map((item) => item.occurrenceId), active];
  let live = false;
  let locating = 0;
  let revision = 0;
  let snapshot = { lines: [] as ChapterLine[], locate: 0, loading: true };
  const address = (parentOccurrenceId: Parent, cursor: string | null): BookContentsAddress => ({
    ...chapter.contents,
    parentOccurrenceId,
    cursor,
    selection: null,
  });

  function publish() {
    if (!live || !current()) return;
    const lines: ChapterLine[] = [];
    const emitted = new Set<string>();
    const visit = (parent: Parent, trail: readonly BookOccurrence[]) => {
      const branch = branches.get(parent);
      if (!branch?.expanded || trail.length > BOOK_ANCESTOR_LIMIT) return;
      const base = { depth: trail.length, path: trail };
      const first = lines.length;
      const edge = (side: Edge) => {
        if (!frontier(branch, side)) return;
        const failed = branch.failed.has(side);
        // Keep an occurrence, never an edge placeholder, at the scroll anchor when prepending.
        if (!failed && lines.length > first) {
          if (!branch.pending[side])
            (lines[side === 'before' ? first : lines.length - 1]!.fetch ??= []).push({ parent, side });
          return;
        }
        const row: ChapterLine = {
          kind: 'edge',
          ...base,
          key: edgeKey(parent, side),
          parent,
          side,
          failed,
          busy: !!branch.pending[side],
        };
        if (side === 'before') lines.splice(first, 0, row);
        else lines.push(row);
      };
      for (const page of branch.pages)
        for (const row of page.rows) {
          const key = row.occurrenceId;
          if (emitted.has(key)) continue;
          emitted.add(key);
          const expanded = !!branches.get(key)?.expanded;
          lines.push({ kind: 'row', key, row, expanded, ...base });
          if (expanded && 'contents' in row) visit(key, [...trail, row]);
        }
      edge('before');
      edge('after');
    };
    visit(null, []);
    snapshot = { lines, locate: revision, loading: !!locating };
    for (const listener of listeners) listener();
  }

  function cancel(branch: Branch) {
    for (const controller of Object.values(branch.pending)) controller.abort();
    branch.pending = {};
  }

  function ensure(parent: Parent, around?: string) {
    const known = branches.get(parent);
    branches.delete(parent);
    const branch: Branch = known ?? {
      parent,
      pages: [],
      expanded: true,
      pending: {},
      failed: new Set(),
      first: { cursor: null },
    };
    if (around && !branch.pages.some((page) => page.rows.some((row) => row.occurrenceId === around))) {
      cancel(branch);
      branch.pages = [];
      branch.first = { cursor: null, around };
      branch.failed.clear();
    }
    branch.expanded = true;
    branches.set(parent, branch);
    if (branches.size > branchLimit) {
      // Retain the current path and the ancestors of the newly opened branch.
      const keep = new Set([
        null,
        ...path,
        ...(snapshot.lines.find((line) => line.key === parent)?.path.map((p) => p.occurrenceId) ?? []),
        parent,
      ]);
      const candidates = [...branches.values()].filter((b) => !keep.has(b.parent));
      const oldest = candidates.find((b) => !b.expanded) ?? candidates[0];
      if (oldest) {
        cancel(oldest);
        branches.delete(oldest.parent);
      }
    }
    return branch;
  }

  async function read(parent: Parent, request: Window, signal: AbortSignal) {
    const input = {
      address: address(parent, request.cursor),
      locale,
      limit: BOOK_CONTENTS_LIMIT,
      ancestorLimit: BOOK_ANCESTOR_LIMIT,
      outlineWindow: true,
      ...(request.around ? { around: request.around } : {}),
    } as const;
    const result = await source.read(input, signal);
    if (
      signal.aborted ||
      !live ||
      !current() ||
      result.state !== 'ready' ||
      result.page.kind !== 'contents' ||
      !bookPageMatches(input, result.page)
    )
      throw new Error('Contents unavailable');
    return result.page;
  }

  async function load(parent: Parent, side: Edge, retry = false) {
    const branch = branches.get(parent);
    if (!live || !current() || !branch?.expanded || branch.pending[side] || (!retry && branch.failed.has(side))) return;
    const start = frontier(branch, side);
    if (!start) return;
    const controller = new AbortController();
    branch.pending[side] = controller;
    branch.failed.delete(side);
    publish();
    try {
      const response = await read(parent, start, controller.signal);
      if (controller.signal.aborted || !live || !current()) return;
      // An older release can place this occurrence in a different volume from the live edition.
      if (parent && parent === releaseParent && start.around === active) {
        path = [...response.ancestors.map((row) => row.occurrenceId), parent, active];
      }
      const page: Page = {
        request: start,
        rows: response.rows,
        before: response.previousCursor === undefined ? undefined : { cursor: response.previousCursor },
        after: response.continuation.state === 'more' ? { cursor: response.continuation.cursor } : undefined,
      };
      const oldKeys = new Set(branch.pages.flatMap((item) => item.rows.map((row) => row.occurrenceId)));
      const advanced = page.rows.some((row) => !oldKeys.has(row.occurrenceId));
      if (side === 'before') branch.pages.unshift(page);
      else branch.pages.push(page);
      if (branch.pages.length > pageLimit) {
        const removed = side === 'before' ? branch.pages.pop()! : branch.pages.shift()!;
        if (side === 'before') branch.pages.at(-1)!.after = removed.request;
        else branch.pages[0]!.before = removed.request;
      }
      // A sparse or duplicate-only continuation must never cause an unbounded refill loop.
      if (!advanced && frontier(branch, side)) branch.failed.add(side);
      if (response.continuation.state === 'unavailable') {
        page.after = start;
        branch.failed.add('after');
      }
    } catch {
      if (!controller.signal.aborted) branch.failed.add(side);
    } finally {
      if (branch.pending[side] === controller) {
        delete branch.pending[side];
        publish();
      }
    }
  }

  async function locate() {
    const ticket = ++revision;
    locating = ticket;
    if (releaseParent) {
      const target = ensure(releaseParent, active);
      if (!target.pages.length) await load(releaseParent, 'after', true);
      if (!live || !current() || ticket !== locating) return;
    }
    // Fetch one sibling window per level, including a late target in a very long branch.
    for (let i = 0; i < path.length; i += 4) {
      await Promise.all(
        path.slice(i, i + 4).map(async (id, j) => {
          const branch = ensure(path[i + j - 1] ?? null, id);
          if (!branch.pages.length) await load(branch.parent, 'after', true);
        }),
      );
      if (!live || !current() || ticket !== locating) return;
    }
    const parent = path.at(-2) ?? null;
    const branch = branches.get(parent);
    const rows = branch?.pages.flatMap((page) => page.rows) ?? [];
    const index = rows.findIndex((row) => row.occurrenceId === active);
    if (index >= 0)
      await Promise.all([index < 8 && load(parent, 'before'), index >= rows.length - 8 && load(parent, 'after')]);
    if (ticket !== locating) return;
    locating = 0;
    publish();
  }

  /** Walk only metadata for providers without a title index. Pause after a bounded number of sparse windows. */
  async function* search(text: string, signal: AbortSignal) {
    if (source.searchContents) {
      let cursor: string | null = null;
      do {
        const result = await source.searchContents({ address: chapter.address, locale, text, cursor }, signal);
        if (!live || !current() || signal.aborted) return;
        if (
          result.rows.length > BOOK_CONTENTS_LIMIT ||
          (result.nextCursor !== null &&
            (!result.nextCursor || result.nextCursor.length > BOOK_CURSOR_LIMIT || result.nextCursor === cursor))
        )
          throw new Error('Invalid chapter search window');
        yield result.rows.filter(
          (row) =>
            'chapter' in row &&
            row.occurrenceId === row.chapter.selection.occurrenceId &&
            bookAddressWithinBounds(row.chapter) &&
            samePublication(row.chapter.publication, chapter.address.publication) &&
            sameBookLanguagePreference(row.chapter.languagePreference, chapter.address.languagePreference),
        );
        cursor = result.nextCursor;
      } while (cursor !== null);
      return;
    }
    const needle = text.normalize('NFKC').toLocaleLowerCase(locale);
    const pending: { parent: Parent; cursor: string | null; depth: number }[] = [
      { parent: null, cursor: null, depth: 0 },
    ];
    while (pending.length && !signal.aborted) {
      const item = pending.pop()!;
      const page = await read(item.parent, { cursor: item.cursor }, signal);
      if (page.continuation.state === 'more') pending.push({ ...item, cursor: page.continuation.cursor });
      if (item.depth < BOOK_ANCESTOR_LIMIT)
        for (const row of [...page.rows].reverse())
          if ('contents' in row) pending.push({ parent: row.occurrenceId, cursor: null, depth: item.depth + 1 });
      yield page.rows.filter(
        (row) => 'chapter' in row && row.title.normalize('NFKC').toLocaleLowerCase(locale).includes(needle),
      );
    }
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => snapshot,
    connect() {
      live = true;
      void locate();
      return () => {
        live = false;
        locating = 0;
        for (const branch of branches.values()) cancel(branch);
      };
    },
    locate,
    load,
    search,
    toggle(row: BookOccurrence) {
      if (!('contents' in row)) return;
      const branch = branches.get(row.occurrenceId);
      if (branch?.expanded) {
        branch.expanded = false;
        cancel(branch);
        publish();
        return;
      }
      const opened = ensure(row.occurrenceId);
      if (!opened.pages.length) void load(opened.parent, 'after', true);
      else publish();
    },
  };
}
export type ReadingTree = ReturnType<typeof createReadingTree>;
