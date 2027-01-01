import type { HostedDiscoveryPage } from './discovery';
import { rememberCursor, seenCursor, startTrail, type CursorHistory, type PageTrail } from '../../search/visited-pages';

// A single visible row on a sparse or later page is still a choice.
export function solePublication(page: HostedDiscoveryPage, cursor?: string) {
  const [book] = page.items;
  return !cursor && !page.nextCursor && page.items.length === 1 && book?.sourceRevisionId ? book : null;
}

export const BOOK_CATALOGUE_PREDECESSORS = 8;

/** Public discovery operands only; the route binds their Subject, locale and credential lifetime. */
export type BookCatalogueCoordinate = Readonly<{ cursor: string | null }>;
export type BookCatalogueReturn = BookCatalogueCoordinate & Readonly<{ subjectId: string }>;
type Movement = 'next' | 'exact' | 'first' | 'skip';
type Staged = BookCatalogueCoordinate & Readonly<{ movement: Movement; from: BookCatalogueCoordinate | null }>;
type Window = Readonly<{
  pages: readonly BookCatalogueCoordinate[];
  firstPage: number | null;
  current: BookCatalogueCoordinate | null;
  staged: Staged | null;
}>;

function observedWindow(window: Window, cursor: string | null): Window {
  // Rerendering the old admitted page while a new read is pending must retain that staged traversal.
  if (window.current?.cursor === cursor && window.staged?.cursor !== cursor) return window;
  const target = { cursor };
  const staged = window.staged?.cursor === cursor ? window.staged : null;
  let { pages, firstPage } = window;
  if (staged?.movement === 'first') {
    pages = [target];
    firstPage = 1;
  } else if (staged?.movement === 'skip' && staged.from) {
    // A filtered-out page is not a destination. Keep its rank and previous useful rows' addresses.
    const index = pages.findIndex((page) => page.cursor === staged.from!.cursor);
    pages = [...pages.slice(0, Math.max(index, 0)), target];
    if (index < 0) firstPage = null;
  } else if (staged?.movement === 'next' && staged.from) {
    const index = pages.findIndex((page) => page.cursor === staged.from!.cursor);
    const path = [...(index >= 0 ? pages.slice(0, index + 1) : [staged.from]), target];
    pages = path.slice(-(BOOK_CATALOGUE_PREDECESSORS + 1));
    if (index < 0) firstPage = staged.from.cursor === null ? 1 : null;
    if (firstPage !== null) firstPage += path.length - pages.length;
  } else if (!pages.some((page) => page.cursor === cursor)) {
    // Reload/direct entry starts here. Browser Back/Forward can reuse an already observed position.
    pages = [target];
    firstPage = cursor === null ? 1 : null;
  }
  return { pages, firstPage, current: target, staged: null };
}

/** Eight predecessors plus the current/staged coordinates. No rows, response cache or inferred cursors. */
export function createBookCatalogueNavigation() {
  let scope: string | null = null;
  let generation = 0;
  const empty: Window = { pages: [], firstPage: null, current: null, staged: null };
  let window = empty;
  // A replacement can remount the entire chooser. Keep its read budget here, not in that component.
  let sparse: { cursor: string; count: number; history: CursorHistory } | undefined;
  const retire = () => {
    generation += 1;
    scope = null;
    sparse = undefined;
    window = empty;
  };
  return {
    getSnapshot: () => window,
    generation: () => generation,
    retire,
    bind(identity: string) {
      const changed = scope !== null && scope !== identity;
      if (changed) retire();
      scope = identity;
      return changed;
    },
    sparseVisit(cursor: string | null, next: string) {
      const prior = sparse?.cursor === cursor ? sparse : undefined;
      const stalled = cursor === next || seenCursor(prior?.history, next);
      return {
        count: prior?.count ?? 0,
        stalled,
        stage() {
          if (stalled || window.current?.cursor !== cursor || window.staged) return false;
          const history = prior?.history ?? (cursor ? rememberCursor(undefined, cursor) : undefined);
          sparse = { cursor: next, count: (prior?.count ?? 0) + 1, history: rememberCursor(history, next) };
          window = { ...window, staged: { cursor: next, movement: 'skip', from: window.current } };
          return true;
        },
      };
    },
    stage(cursor: string | null, movement: Exclude<Movement, 'skip'> = 'exact') {
      sparse = undefined;
      window = { ...window, staged: { cursor, movement, from: window.current } };
    },
    observe(cursor: string | null, empty = false) {
      window = observedWindow(window, cursor);
      if (!window.staged && (!empty || sparse?.cursor !== cursor)) sparse = undefined;
    },
    bound: (identity: string | null) => identity !== null && identity === scope,
    trailForVisit(identity: string | null, cursor: string | null, admitted: boolean): PageTrail {
      if (identity === null || scope !== identity) return startTrail(cursor ?? undefined);
      const view = admitted ? observedWindow(window, cursor) : window;
      const index = view.pages.findIndex((page) => page.cursor === cursor);
      if (!admitted) {
        // An unsuccessful address is retryable but has no newly admitted number.
        const forward = view.staged?.movement === 'next' && view.staged.cursor === cursor;
        const skip = view.staged?.movement === 'skip' && view.staged.cursor === cursor;
        const from = skip ? view.pages.findIndex((page) => page.cursor === view.current?.cursor) : index;
        const back = from > 0 ? view.pages[from - 1] : forward ? view.staged?.from : null;
        return { page: null, prior: back?.cursor && back.cursor !== cursor ? [back.cursor] : [] };
      }
      if (index < 0) return startTrail(cursor ?? undefined);
      return {
        page: view.firstPage === null ? null : view.firstPage + index,
        prior: view.pages.slice(0, index).map((page) => page.cursor ?? undefined),
      };
    },
  };
}

/** A first-page return needs its own marker: absence of a cursor alone is not chooser evidence. */
export function bookCatalogueReturn(search: {
  subject?: string | undefined;
  catalogueReturn?: '1' | undefined;
  catalogueCursor?: string | undefined;
}): BookCatalogueReturn | null {
  return search.subject && search.catalogueReturn === '1'
    ? { subjectId: search.subject, cursor: search.catalogueCursor ?? null }
    : null;
}

/** Add independent chooser operands without changing the reader's release, occurrence or contents grammar. */
export function withBookCatalogueReturn(href: string, origin: BookCatalogueReturn | null): string {
  if (!origin) return href;
  const [path, query] = href.split('?');
  const search = new URLSearchParams(query);
  search.set('subject', origin.subjectId);
  search.set('catalogueReturn', '1');
  if (origin.cursor !== null) search.set('catalogueCursor', origin.cursor);
  else search.delete('catalogueCursor');
  return `${path}?${search}`;
}
