import { expect, test } from 'bun:test';
import { expectedChoices } from './support/scheduled-votes.ts';
import { replayJourneys, scoreJourneys, type Observation } from './support/scheduled-journeys.ts';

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
  expect(rows.map((r) => [r.dispatchedMs, r.completedMs, r.error])).toEqual([
    [0, 26, undefined],
    [null, null, undefined],
    [null, null, undefined],
    [30, 30, 'incorrect edition'],
  ]);
  const unfinished: Observation = { name: 'open', dueMs: 40, budgetMs: 12, dispatchedMs: 41, completedMs: null };
  expect(scoreJourneys([...rows, unfinished]).open).toEqual({
    offered: 5,
    unissued: 2,
    unfinished: 1,
    failed: 1,
    late: 1,
    timely: 0,
    arrivalMs: { p50: null, p95: null, p99: null },
    correctServiceMs: { p50: 26, p95: 26, p99: 26 },
  });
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
