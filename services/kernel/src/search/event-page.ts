import { compareEvents, type EventCard, type EventSearchPage } from '@rezics/filter';
import type { CollectionWitness, OrderedCollectionSource } from '../library/contract/index.ts';
import type { openCollectionCoverage } from './collection-coverage.ts';
import type { EventPlan } from './event-admission.ts';
import type { EventCursor } from './event-cursor.ts';
import { orderKey } from './event-query.ts';
import { EVENT_BATCH, type EventSelections, restart, unavailable } from './event-selections.ts';
import type { SearchHit } from './query.ts';

type Coverage = Awaited<ReturnType<typeof openCollectionCoverage>>;
export type EventPage = {
  plan: EventPlan;
  cursor: EventCursor;
  selections: EventSelections;
  asOf: string;
  coverage(previous: string | null, source?: OrderedCollectionSource): Promise<Coverage>;
  finish(coverage: Coverage, witnesses?: readonly CollectionWitness[]): Promise<string>;
};

export function ready(asOf: string, events: EventCard[], next: string | null): EventSearchPage {
  return { representation: 'events-v1', state: 'ready', events, next, as_of: asOf };
}

export function preparing(next: string): EventSearchPage {
  return { representation: 'events-v1', state: 'preparing', next };
}

/** A small source includes a paid EOF. Only this complete population can be sorted in memory. */
export async function readDirectEventPage(
  page: EventPage,
  ids: readonly string[],
  opening?: Coverage,
): Promise<EventSearchPage> {
  const {
    cursor,
    selections,
    plan: { criteria, limit },
  } = page;
  const previous = cursor.current;
  if (previous && previous.mode !== 'direct') restart();
  if (ids.length > EVENT_BATCH) unavailable();
  const coverage = opening ?? (await page.coverage(previous?.watermark ?? null));
  const capture = await selections.select(ids);
  const sorted = [...capture.cards].sort((a, b) => compareEvents(a, b, criteria));
  const start = previous ? sorted.findIndex((event) => event.id === previous.after) + 1 : 0;
  if (previous && !start) restart();
  const result = sorted.slice(start, start + limit);
  await capture.confirm();
  const watermark = await page.finish(coverage);
  const next =
    start + result.length < sorted.length
      ? await cursor.next({ mode: 'direct', watermark, after: result.at(-1)!.id })
      : null;
  coverage.requireLive();
  return ready(page.asOf, result, next);
}

/** Seek one chronologically ordered candidate window. Sparse matches carry only authorized IDs.
 * Reopen them on every request. Lookahead is never consumed by the preceding result page.
 * Null means no provable ordered window. The opening request can use the native inventory instead. */
export async function readGlobalEventPage(
  page: EventPage,
  seek: (
    size: number,
    after?: readonly [string | null, string],
  ) => Promise<
    | {
        hits: readonly SearchHit[];
        asOf: string;
        confirm(ids: readonly string[]): Promise<boolean>;
      }
    | undefined
  >,
): Promise<EventSearchPage | null> {
  const {
    cursor,
    selections,
    plan: { criteria, limit },
  } = page;
  const previous = cursor.current;
  if (previous && previous.mode !== 'stream') restart();
  const coverage = await page.coverage(previous?.watermark ?? null);
  const pending = previous?.pending ?? [];
  const size = EVENT_BATCH * 2;
  const window = await seek(size, previous?.tuple);
  if (!window) return null;
  const { hits, asOf } = window;
  if (hits.length > size || pending.length > limit) unavailable();
  const ids = [...pending, ...hits.map((hit) => hit.id)];
  if (new Set(ids).size !== ids.length) restart();
  const capture = await selections.select(ids);
  const { cards } = capture;
  if (pending.some((id, i) => cards[i]?.id !== id)) restart();
  const indexed = new Map(hits.map((hit) => [hit.id, hit.sort[0]]));
  for (const [i, row] of cards.entries()) {
    if (i >= pending.length && indexed.get(row.id) !== orderKey(row.date, criteria)) return null;
    if (i && compareEvents(cards[i - 1]!, row, criteria) >= 0) restart();
  }
  await capture.confirm();
  if (!(await window.confirm(ids))) return null;
  const watermark = await page.finish(coverage);
  let pageResult: EventSearchPage;
  if (cards.length > limit) {
    const last = cards[limit - 1]!;
    const tuple: [string | null, string] = [orderKey(last.date, criteria), last.id];
    pageResult = ready(
      asOf,
      cards.slice(0, limit),
      await cursor.next({ mode: 'stream', watermark, tuple, pending: [] }),
    );
  } else if (hits.length < size) pageResult = ready(asOf, cards, null);
  else {
    const last = hits.at(-1)!;
    const key = last.sort[0];
    if (key !== null && typeof key !== 'string') unavailable();
    pageResult = preparing(
      await cursor.next({
        mode: 'stream',
        watermark,
        tuple: [key, last.id],
        pending: cards.map(({ id }) => id),
      }),
    );
  }
  coverage.requireLive();
  return pageResult;
}
