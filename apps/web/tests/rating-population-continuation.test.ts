import { expect, test } from 'bun:test';
import {
  acceptPopulationPage,
  nextPopulationPage,
  previousPopulationPage,
  startPopulationProgress,
} from '../src/features/pages/rating-population-progress';

test('only continuations within the native request bound can advance progress', () => {
  const first = startPopulationProgress();
  const tooLong = 'x'.repeat(4097);
  const rejected = acceptPopulationPage(first, first.request, tooLong);
  expect(rejected.unusableContinuation).toBe(true);
  expect(rejected.cursors).toBeUndefined();
  expect(nextPopulationPage(rejected, tooLong).request).toEqual(first.request);

  const exact = 'x'.repeat(4096);
  const admitted = acceptPopulationPage(first, first.request, exact);
  expect(nextPopulationPage(admitted, exact).request.cursor).toBe(exact);
  expect(nextPopulationPage(acceptPopulationPage(first, first.request, ''), '').request.cursor).toBe('');
});

test('returning to a known empty token allows the forward branch again', () => {
  let current = startPopulationProgress();
  current = acceptPopulationPage(current, current.request, '');
  for (const [cursor, next] of [
    ['', 'b'],
    ['b', 'c'],
    ['c', null],
  ] as const) {
    current = nextPopulationPage(current, cursor);
    current = acceptPopulationPage(current, current.request, next);
  }
  expect(current.trail.page).toBe(4);
  expect(previousPopulationPage(current, 'unseen')).toBe(current);
  const returning = previousPopulationPage(current, '');
  expect(returning.request.cursor).toBe('');
  const earlier = acceptPopulationPage(returning, returning.request, 'b');
  expect(earlier.trail.page).toBe(2);
  expect(earlier.stopped).toBeUndefined();
  expect(nextPopulationPage(earlier, 'b').request.cursor).toBe('b');
});
