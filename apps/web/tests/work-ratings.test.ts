import { expect, test } from 'bun:test';
import { workRatingBands } from '../src/features/pages/work-rating-distribution';
import { GLOBAL } from '../src/features/pages/subject-ratings';
import { ratingsFixtures } from '../src/kernel/fake/ratings';
import { animeWorkRatingSources } from '../src/stories/subjects/work-rating-sources';

test('the native vote histogram preserves totals and printed intervals on both standard and custom scales', () => {
  const { question, figure, figures } = ratingsFixtures['subject-ratings-global'].preview;
  const aggregate = figures[0]!;
  const bands = workRatingBands(question, aggregate, GLOBAL, figure)!;
  expect(bands).toHaveLength(10);
  expect(bands[8]).toEqual({ min: 8.5, max: 9, count: 860 });
  expect(bands.at(-1)).toEqual({ min: 9.5, max: 10, count: 43 });
  expect(bands[0]).toEqual({ min: 0, max: 1, count: 0 });
  expect(bands.reduce((total, bin) => total + bin.count, 0)).toBe(figure.count);
  const press = animeWorkRatingSources(false).questions![0]!;
  expect(
    workRatingBands(press.question, press.figure, press.id)?.map(({ min, max, count }) => [min, max, count]),
  ).toEqual([
    [1, 1, 0],
    [2, 2, 1],
    [3, 3, 1],
    [4, 4, 3],
    [5, 5, 7],
  ]);
});

test('a distribution requires compatible population, privacy, freshness, bin counts and publication', () => {
  const { question, figures, figure } = ratingsFixtures['subject-ratings-global'].preview;
  const aggregate = figures[0]!;
  for (const change of [
    { count: 2 },
    { remaining: 2 },
    { freshness: { asOf: null, updating: true } },
    { histogram: [1] },
    { histogram: Array(21).fill(0) },
    { mean: 100 },
  ])
    expect(workRatingBands(question, { ...aggregate, ...change }, GLOBAL)).toBeNull();
  expect(workRatingBands(question, aggregate, 'another population')).toBeNull();
  expect(workRatingBands(question, aggregate, GLOBAL, { ...figure, count: 15 })).toBeNull();
  expect(workRatingBands(question, aggregate, GLOBAL, { ...figure, state: 'insufficient_data' })).toBeNull();
});
