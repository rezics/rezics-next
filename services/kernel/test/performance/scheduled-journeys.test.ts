import { expect, test } from 'bun:test';
import { expectedChoices } from './support/scheduled-votes.ts';
import { QueryIntervals } from './support/product-reads.ts';
import { clientOccupancy, replayJourneys, scoreJourneys, type Observation } from './support/scheduled-journeys.ts';

test('an overloaded reader cannot improve the score by losing slow arrivals', async () => {
  let now = 0;
  const rows = await replayJourneys(
    [0, 0, 10, 30].map((dueMs) => ({
      name: 'open',
      dueMs,
      budgetMs: 12,
      run: async () => {
        if (dueMs === 0) {
          await Promise.resolve();
          now = 26;
        } else throw new Error('incorrect edition');
      },
    })),
    10,
    1,
    {
      now: () => now,
      wait: async (ms) => {
        now += ms;
        await Bun.sleep(0);
      },
    },
  );
  expect(rows.map((row) => row.unissued)).toEqual([undefined, 'concurrency', 'window', undefined]);
  expect(rows.map((row) => row.occupiedBy)).toEqual([undefined, ['open'], undefined, undefined]);
  expect(rows.map((r) => [r.dispatchedMs, r.completedMs, r.error])).toEqual([
    [0, 26, undefined],
    [null, null, undefined],
    [null, null, undefined],
    [30, 30, 'incorrect edition'],
  ]);
  const unfinished: Observation = { name: 'open', dueMs: 40, budgetMs: 12, dispatchedMs: 41, completedMs: null };
  expect(scoreJourneys([...rows, unfinished]).open).toEqual({
    offered: 5,
    dispatched: 3,
    completed: 2,
    timedOut: 0,
    dispatchDelayMs: { p50: 0, p95: 1, p99: 1 },
    unissued: 2,
    unfinished: 1,
    failed: 1,
    late: 1,
    timely: 0,
    arrivalMs: { p50: null, p95: null, p99: null },
    correctServiceMs: { p50: 26, p95: 26, p99: 26 },
  });
});

test('client slot time includes failures, separates the drain and samples actual occupants at refusal', () => {
  const open = { name: 'open', dueMs: 0, budgetMs: 3, dispatchedMs: 1, completedMs: 12 };
  const missing = { ...open, name: 'search', dispatchedMs: null, completedMs: null };
  expect(
    clientOccupancy(
      [
        open,
        { ...open, name: 'wiki', dispatchedMs: 2, completedMs: 7, error: 'wrong selection' },
        { ...open, dispatchedMs: 3, completedMs: null },
        { ...missing, unissued: 'both', occupiedBy: ['open', 'wiki', 'open'] },
        { ...missing, unissued: 'window' },
      ],
      10,
    ),
  ).toEqual({
    windowMs: 10,
    meanActive: 2.1,
    slotMs: 21,
    tailMs: 2,
    full: 1,
    unfinished: 1,
    lanes: {
      open: { slotMs: 16, tailMs: 2, atFull: 2 },
      wiki: { slotMs: 5, tailMs: 0, atFull: 1 },
      search: { slotMs: 0, tailMs: 0, atFull: 0 },
    },
  });
});

test('overlapping Wiki lookups occupy one interval and a late callback cannot change a returned page', () => {
  const sql = new QueryIntervals();
  const slow = sql.begin(1);
  const short = sql.begin(3);
  short(6);
  short(7);
  slow(10);
  const late = sql.begin(12);
  sql.close(17);
  late(19);
  expect(sql).toMatchObject({ count: 3, runs: 2, peak: 2, busy: 14, sum: 12, outstanding: 1 });
});

test('time waiting to dispatch belongs to the original action', () => {
  const base = { name: 'open', dueMs: 0, budgetMs: 5, dispatchedMs: 3, completedMs: 5 };
  const scores = scoreJourneys([base, { ...base, completedMs: 6 }, { ...base, name: 'post' }]);
  expect(scores.open).toMatchObject({
    offered: 2,
    timely: 1,
    late: 1,
    arrivalMs: { p50: 5, p95: 6, p99: 6 },
    correctServiceMs: { p50: 2, p95: 3, p99: 3 },
  });
  expect(scores.post).toMatchObject({ offered: 1, timely: 1 });
});

test('a skipped clear retains the last confirmed vote and a lost reply needs private readback', () => {
  const sent: Observation = { name: 'vote', dueMs: 0, budgetMs: 250, dispatchedMs: 0, completedMs: 40 };
  const skipped = { ...sent, dispatchedMs: null, completedMs: null };
  const failed = { ...sent, error: 'response lost' };
  const rows = [sent, sent, { ...sent, name: 'chapter' }, sent, sent, skipped, failed];
  const last = expectedChoices(rows, [null, null]);
  expect(last).toEqual(['downvote', undefined]);
  expect(expectedChoices([skipped, sent], last)).toEqual(['downvote', 'upvote']);
  expect(expectedChoices([sent, sent, sent, sent, sent, sent], last)).toEqual([null, null]);
  expect(scoreJourneys(rows).vote).toMatchObject({ offered: 6, timely: 4, failed: 1, unissued: 1 });
});
