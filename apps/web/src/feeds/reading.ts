import { compareDates } from '../features/feed/page-sort';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
import { mergePages, type FeedPage, type Frontier } from './model';

export type ActivityOrder = 'new' | 'oldest' | 'title';
export type Position = { cursor: string | undefined; trail: PageTrail };
export type Batch = FeedPage & { position: Position; stalled?: boolean };
export type Movement = { target: Position; append: boolean };
export type Reading = { pages: Batch[]; omitted?: string[]; failed?: Position };
export const windowSize = 4;

export function firstPosition(): Position {
  return { cursor: undefined, trail: startTrail(undefined) };
}

// These keys never enter URLs or history. A null population must stay exhausted on a revisit.
export function address(frontier: Frontier | null) {
  if (!frontier || !Object.values(frontier).some(Boolean)) return;
  const { follows, organizations, members, books } = frontier;
  return JSON.stringify({ follows, organizations, members, books });
}

export function targetPosition(from: Position, cursor: string | undefined, move: PageMove): Position {
  return { cursor, trail: advanceTrail(from.trail, from.cursor, cursor, move) };
}

export function offered(batch: Batch) {
  if (batch.stalled) return;
  const next = address(batch.next);
  if (next && next !== batch.position.cursor && !batch.position.trail.prior.includes(next)) return next;
}

export function appendActivity(previous: Reading, page: Batch): Reading {
  const pages = previous.pages.slice(1 - windowSize);
  const retired = new Set(previous.omitted);
  if (pages.length < previous.pages.length) for (const item of previous.pages[0]!.entries) retired.add(item.id);
  pages.push(page);
  // Keep an overlap suppressed only while its duplicate is still mounted.
  const omitted = pages.flatMap((batch) => batch.entries.filter((item) => retired.has(item.id)).map((item) => item.id));
  return { pages, omitted };
}

/** Sources have a traversal order, not an event-date cursor. Keep the first position and all
 * disclosed paths for each event. Later reads can contribute newer releases below older ones. */
export function activityGroups(reading: Reading, order: ActivityOrder, locale: string) {
  const merged = new Map(mergePages(reading.pages).entries.map((entry) => [entry.id, entry]));
  for (const id of reading.omitted ?? []) merged.delete(id);
  const collator = order === 'title' ? new Intl.Collator(locale, { numeric: true }) : null;
  return reading.pages.map((page) => {
    const items = page.entries.flatMap(({ id }) => {
      const item = merged.get(id);
      merged.delete(id);
      return item ? [item] : [];
    });
    items.sort((a, b) => (order === 'title' ? collator!.compare(a.title, b.title) : compareDates(a.at, b.at, order)));
    return { page, items };
  });
}
