export type PageMove = 'next' | 'previous' | 'first';
type Cursor = string | undefined;
export type PageTrail = { readonly page: number | null; readonly prior: readonly Cursor[] };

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
