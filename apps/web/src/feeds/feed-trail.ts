import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';

export type Position = { cursor: string | undefined; trail: PageTrail };
export const feedTrailLimit = 160;

export function firstPosition(): Position {
  return { cursor: undefined, trail: startTrail(undefined) };
}

// A single opaque address can be tens of KiB. Keep the nearest addresses first and leave room
// for a second independent reading after the reader asks for new items.
export function advanceFeedTrail(
  trail: PageTrail,
  current: string | undefined,
  target: string | undefined,
  move: PageMove,
): PageTrail {
  const next = advanceTrail(trail, current, target, move, feedTrailLimit);
  let remaining = 320_000;
  for (let i = next.prior.length - 1; i >= 0; i--) {
    remaining -= next.prior[i]?.length ?? 0;
    if (remaining < 0) return { page: next.page, prior: next.prior.slice(i + 1) };
  }
  return next;
}

export function targetPosition(from: Position, cursor: string | undefined, move: PageMove): Position {
  return { cursor, trail: advanceFeedTrail(from.trail, from.cursor, cursor, move) };
}

// An undefined address means the first page. An empty trail means no known previous page.
export function previousPosition(from: Position): Position | undefined {
  if (!from.cursor || !from.trail.prior.length) return;
  const cursor = from.trail.prior.at(-1);
  return { cursor, trail: advanceFeedTrail(from.trail, from.cursor, cursor, 'previous') };
}
