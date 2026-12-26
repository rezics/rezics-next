import { feedTrailLimit } from './feed-trail';
import { positionKey } from './position-key';
import type { ActivityOrder, Position } from './reading';

export type FeedPlace = Position & {
  order?: ActivityOrder | 'default';
  replay?: string;
  anchor?: { key: string; top: number };
  before?: boolean;
  after?: boolean;
  start?: boolean;
};
export type FeedVisit = { entry: string; current: FeedPlace; previous?: FeedPlace };

const storageKey = 'rezics.feeds.places';
const maxStored = 1_048_576;
const maxPlaces = 8;
const keyPattern = /^[0-9a-f]{64}$/;

function place(value: unknown): FeedPlace | undefined {
  if (!value || typeof value !== 'object') return;
  const { cursor, trail, order, anchor, before, after, replay, start } = value as FeedPlace;
  const address = (item: unknown) => typeof item === 'string' && item.length > 0 && item.length <= 100_000;
  if (
    (cursor !== undefined && !address(cursor)) ||
    (replay !== undefined && (!address(replay) || replay.length > 32_768)) ||
    !trail ||
    (trail.page !== null && (!Number.isSafeInteger(trail.page) || trail.page <= 0)) ||
    !Array.isArray(trail.prior) ||
    trail.prior.length > feedTrailLimit ||
    !trail.prior.every((item) => item === null || address(item)) ||
    (trail.page !== null && trail.page <= trail.prior.length) ||
    (anchor !== undefined &&
      (!anchor ||
        typeof anchor.key !== 'string' ||
        !keyPattern.test(anchor.key) ||
        !Number.isFinite(anchor.top) ||
        Math.abs(anchor.top) > 100_000)) ||
    (order !== undefined && !['new', 'oldest', 'title', 'default'].includes(order))
  )
    return;
  return {
    cursor,
    trail: { page: trail.page, prior: trail.prior.map((item) => item ?? undefined) },
    ...(order && { order }),
    ...(replay && { replay }),
    ...(anchor && { anchor: { key: anchor.key, top: anchor.top } }),
    ...(before === true && { before }),
    ...(after === true && { after }),
    ...(start === true && { start }),
  };
}

// A same-entry reload may resume automatically. On a new visit offer the last place explicitly.
export function readingEntry() {
  const key = window.history.state?.__TSR_key;
  return positionKey(typeof key === 'string' ? key : window.location.href);
}

type Stored = { key: string } & FeedVisit;
function entries(): Stored[] {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const value: unknown = raw && raw.length <= maxStored ? JSON.parse(raw) : undefined;
    if (!Array.isArray(value) || value.length > maxPlaces) return [];
    return value.flatMap((item) => {
      if (
        typeof item?.key !== 'string' ||
        !keyPattern.test(item.key) ||
        typeof item.entry !== 'string' ||
        !keyPattern.test(item.entry)
      )
        return [];
      const current = place(item.current);
      const previous = place(item.previous);
      return current ? [{ key: item.key, entry: item.entry, current, ...(previous && { previous }) }] : [];
    });
  } catch {
    return [];
  }
}

export function readFeedVisit(scope?: string): FeedVisit | undefined {
  if (!scope || typeof window === 'undefined') return;
  const key = positionKey(scope);
  return entries().find((item) => item.key === key);
}

export function savedFeedPosition(scope?: string) {
  const visit = readFeedVisit(scope);
  if (visit && visit.entry === readingEntry()) return visit.current;
}

function shorten(place: FeedPlace): FeedPlace {
  const { trail } = place;
  return { ...place, trail: { ...trail, prior: trail.prior.slice(Math.ceil(trail.prior.length / 2)) } };
}

export function writeFeedVisit(scope: string, visit?: FeedVisit) {
  const key = positionKey(scope);
  const retained = entries().filter((item) => item.key !== key);
  if (visit) retained.unshift({ key, ...visit });
  retained.splice(maxPlaces);
  // Evict the least recently visited selection first. Even under quota pressure prioritize
  // both return points ahead of the optional trail for reverse scrolling.
  for (;;) {
    const encoded = JSON.stringify(retained);
    if (new TextEncoder().encode(encoded).length <= maxStored) {
      try {
        window.sessionStorage.setItem(storageKey, encoded);
        return;
      } catch {
        // The mounted return still works if session storage is unavailable.
      }
    }
    if (retained.length > 1) {
      retained.pop();
      continue;
    }
    const latest = retained[0];
    if (!latest || (!latest.current.trail.prior.length && !latest.previous?.trail.prior.length)) return;
    latest.current = shorten(latest.current);
    if (latest.previous) latest.previous = shorten(latest.previous);
  }
}
