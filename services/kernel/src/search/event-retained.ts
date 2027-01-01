import type { EventSearchPage } from '@rezics/filter';
import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import type { CollectionWitness, OrderedCollectionSource } from '../library/contract/index.ts';
import { openRetainedOrder } from './collection-visit-store.ts';
import { preparing, readDirectEventPage, ready, type EventPage } from './event-page.ts';
import { eventOrderBytes } from './event-query.ts';
import { EVENT_BATCH, restart, unavailable } from './event-selections.ts';
import type { ScopeWork } from './scope-work.ts';

type EventInput = {
  pool: Pool;
  prefix: string;
  deadline: number;
  work: ScopeWork;
} & (
  | { source: OrderedCollectionSource }
  | { source?: never; candidates(after: string | null, limit: number): Promise<Inventory> }
);
type Inventory = { ids: readonly string[]; next: string | null };

/** A Context may replace Global dates, titles and any relation. Complete the selected ordering
 * before seeking a public page. One step owns at most one immutable source slice and one CAS. */
export async function readRetainedEventPage(page: EventPage, input: EventInput): Promise<EventSearchPage> {
  const { pool, prefix, deadline, work, source } = input;
  const {
    cursor,
    plan: { limit, criteria },
    selections,
  } = page;
  // A standalone selection over a small publication should not consume one of the shared visit slots.
  // Open the same change barrier before the first seek and reuse the paid prefix when it overflows.
  let opening: Awaited<ReturnType<EventPage['coverage']>> | undefined;
  let initial: Inventory | undefined;
  if ('candidates' in input && (!cursor.current || cursor.current.mode === 'direct')) {
    opening = await page.coverage(cursor.current?.watermark ?? null);
    initial = await input.candidates(null, EVENT_BATCH);
    if (initial.next === null) return readDirectEventPage(page, initial.ids, opening);
    if (cursor.current) restart();
  }
  const { nonce, commitment, resume } = cursor.order();
  const seek = resume?.mode === 'page' ? resume : undefined;
  const turn = await openRetainedOrder(
    {
      pool,
      prefix,
      deadline,
      charge: (value) => work.consume(value),
      ...(seek && { episode: seek.episode, after: seek.after }),
    },
    commitment,
  );

  let closing = false;
  try {
    if (resume && resume.episode !== turn.episode) restart();
    if (opening && (turn.kind !== 'building' || turn.watermark !== null || turn.after !== null)) restart();
    const coverage = opening ?? (await page.coverage(turn.watermark, source));
    if (turn.kind === 'building') {
      if (seek || turn.reader !== null) restart();
      let witnesses: readonly CollectionWitness[];
      let next: string | null;
      if (!('candidates' in input)) {
        const slice = await input.source.advance(turn.after, EVENT_BATCH, work.remaining(), coverage.reader);
        work.native(slice.work);
        witnesses = slice.witnesses;
        next = slice.next;
      } else {
        const slice = initial ?? (await input.candidates(turn.after, EVENT_BATCH));
        witnesses = slice.ids.map((terminal) => ({ terminal, original: terminal, occurrence: terminal }));
        next = slice.next;
      }
      if (witnesses.length > EVENT_BATCH || (next !== null && (!next || next === turn.after))) unavailable();
      const originals = new Map(witnesses.map((row) => [row.terminal, row]));
      const capture = await selections.select(witnesses.map((row) => row.terminal));
      const rows = capture.cards.map(({ id, date }) => ({
        ...(originals.get(id) ?? unavailable()),
        key: eventOrderBytes(date, criteria),
      }));
      await capture.confirm();
      const watermark = await page.finish(coverage, witnesses);
      coverage.requireLive();
      closing = true;
      await turn.commit({ rows, watermark, next, reader: null });
      const position = await cursor.next({
        mode: 'prepare',
        nonce,
        episode: turn.episode,
        step: (resume?.mode === 'prepare' ? resume.step : 0) + 1,
      });
      coverage.requireLive();
      return preparing(position);
    }

    if (seek && (seek.count !== turn.count || seek.delivered % limit !== 0)) restart();
    const rows = await turn.seek(seek?.after ?? null, limit, coverage.reader);
    const before = seek?.delivered ?? 0;
    if (rows.length !== Math.min(turn.count - before, limit)) restart();
    const capture = await selections.select(rows.map((row) => row.terminal));
    if (capture.cards.length !== rows.length) restart();
    for (const [index, card] of capture.cards.entries()) {
      const row = rows[index]!;
      if (row.terminal !== card.id || !eventOrderBytes(card.date, criteria).equals(row.key)) restart();
    }
    await capture.confirm();
    const delivered = before + rows.length;
    const next =
      delivered < turn.count
        ? await cursor.next({
            mode: 'page',
            nonce,
            episode: turn.episode,
            count: turn.count,
            after: rows.at(-1)!.terminal,
            delivered,
          })
        : null;
    const watermark = await page.finish(coverage, rows);
    coverage.requireLive();
    closing = true;
    await turn.finish(watermark);
    coverage.requireLive();
    return ready(page.asOf, capture.cards, next);
  } catch (error) {
    if (error instanceof ProblemError && (error.code === 'search_restart_required' || error.code === 'stale_cursor')) {
      if (!closing)
        await turn.retire().catch((cause: unknown) => {
          if (!(cause instanceof ProblemError && cause.code === 'stale_cursor')) throw cause;
        });
      restart();
    }
    throw error;
  }
}
