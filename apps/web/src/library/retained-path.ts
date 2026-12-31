import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';

type Cursor = string | null;
type Path = { path: Cursor[]; firstRank?: number | null };

/** History navigation may revisit an earlier coordinate without staging another read. */
export function retainedTrail(visit: Path | undefined, current: Cursor): PageTrail {
  if (!visit || current === null) return startTrail(current ?? undefined);
  const index = visit.path.lastIndexOf(current);
  if (index < 0) return startTrail(current);
  const start = visit.path[0] === null ? 1 : visit.firstRank;
  return {
    page: start ? start + index : null,
    prior: visit.path.slice(0, index).map((cursor) => cursor ?? undefined),
  };
}

/** Commit after the owning reader accepts the requested coordinate and scope. */
export function acceptPath(
  visit: Path,
  stage: { from: Cursor; target: Cursor; direction: PageMove },
  limit: number,
): Path {
  const current = retainedTrail(visit, stage.from);
  const target = stage.target ?? undefined;
  const move = current.prior.includes(target) ? 'previous' : stage.direction;
  const next = advanceTrail(current, stage.from ?? undefined, target, move, limit);
  return {
    path: [...next.prior.map((cursor) => cursor ?? null), stage.target],
    firstRank: next.page === null ? null : next.page - next.prior.length,
  };
}
