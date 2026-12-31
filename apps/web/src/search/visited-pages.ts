/** Maximum length of one opaque Search cursor, independent of the number of retained positions. */
export const SEARCH_CURSOR_LIMIT = 4864;

export type PageMove = 'next' | 'previous' | 'first';
type Cursor = string | undefined;
export type PageTrail = { readonly page: number | null; readonly prior: readonly Cursor[] };

/** Keep a Brent checkpoint for cycles longer than the retained page addresses. */
export type CursorCheckpoint = Readonly<{ anchor: string; span: number; distance: number }>;

export function advanceCheckpoint(previous: CursorCheckpoint | undefined, cursor: string): CursorCheckpoint {
  if (!previous) return { anchor: cursor, span: 1, distance: 0 };
  const distance = previous.distance + 1;
  return distance === previous.span
    ? { anchor: cursor, span: Math.min(previous.span * 2, Number.MAX_SAFE_INTEGER), distance: 0 }
    : { ...previous, distance };
}

/** Forward-only readers need no page bodies or full traversal history to detect a broken continuation. */
export const RECENT_CURSOR_LIMIT = 12;
export type CursorHistory = CursorCheckpoint & { readonly recent: readonly string[] };

export function seenCursor(history: CursorHistory | undefined, cursor: string): boolean {
  return !!history && (history.anchor === cursor || history.recent.includes(cursor));
}

export function rememberCursor(history: CursorHistory | undefined, cursor: string): CursorHistory {
  return {
    ...advanceCheckpoint(history, cursor),
    recent: [...(history?.recent ?? []).slice(1 - RECENT_CURSOR_LIMIT), cursor],
  };
}

/** Replacing page readers can walk back, then use the same forward cursor again. */
export type CursorPage = Readonly<{ cursor?: string; checkpoint?: CursorCheckpoint; page?: number }>;

export function firstCursorPage(cursor?: string): CursorPage[] {
  return [cursor ? { cursor, checkpoint: advanceCheckpoint(undefined, cursor) } : {}];
}

export function nextCursorPage(pages: readonly CursorPage[], cursor: string): CursorPage[] | undefined {
  const current = pages.at(-1);
  const checkpoint = current?.checkpoint;
  if (checkpoint?.anchor === cursor || pages.some((page) => page.cursor === cursor)) return;
  const page = current?.cursor ? current.page : 1;
  return [
    ...pages.slice(-8),
    { cursor, checkpoint: advanceCheckpoint(checkpoint, cursor), ...(page === undefined ? {} : { page: page + 1 }) },
  ];
}

/** A clipped address keeps its original rank. Deep links stay unnumbered until restart. */
export function cursorPageNavigation(
  pages: readonly CursorPage[],
  offered: string | null | undefined,
  select: (pages: CursorPage[], trigger: HTMLButtonElement, keyboard: boolean) => void,
) {
  const current = pages.at(-1);
  const prior = pages.slice(0, -1).map((page) => page.cursor);
  const forward = offered ? nextCursorPage(pages, offered) : undefined;
  return {
    current: current?.cursor,
    offered: forward ? offered : null,
    trail: { page: current?.cursor ? (current.page ?? null) : 1, prior },
    onSelect(target: string | undefined, move: PageMove, trigger: HTMLButtonElement, keyboard = false) {
      if (move === 'first') return select(firstCursorPage(), trigger, keyboard);
      if (move === 'next') {
        if (forward && target === offered) select(forward, trigger, keyboard);
        return;
      }
      const index = prior.lastIndexOf(target);
      if (index >= 0) select(pages.slice(0, index + 1), trigger, keyboard);
    },
  };
}

export function startTrail(cursor: Cursor, returning?: number | null): PageTrail {
  return { page: cursor ? (returning ?? null) : 1, prior: [] };
}

/** Only the owner of a successful read can commit a movement. Keep no rows or unvisited addresses. */
export function advanceTrail(trail: PageTrail, current: Cursor, target: Cursor, move: PageMove, limit = 8): PageTrail {
  if (move === 'first') return startTrail(target);
  const { page, prior } = trail;
  if (move === 'previous') {
    const at = prior.lastIndexOf(target);
    if (at < 0) return startTrail(target);
    return { page: page === null ? null : page - (prior.length - at), prior: prior.slice(0, at) };
  }
  if (target === current) return trail;
  return { page: page === null ? null : page + 1, prior: [...prior, current].slice(-limit) };
}
