import { expect, test } from 'bun:test';
import { arrivalBudget, offeredByOperation } from './arrival-budget.js';

test('assigns missing and extra boundary arrivals in the same order as the issuer', () => {
  const mix = ['detail', 'search', 'detail', 'create'];
  expect(offeredByOperation(mix, 0)).toEqual({ detail: 0, search: 0, create: 0 });
  expect(offeredByOperation(mix, 20)).toEqual({ detail: 10, search: 5, create: 5 });
  expect(offeredByOperation(mix, 22)).toEqual({ detail: 11, search: 6, create: 5 });
});

test('charges unsuccessful, unfinished and undispatched slots to the latency objective', () => {
  expect(arrivalBudget(101, 95, 100)).toEqual({
    budgetMs: 100,
    offered: 101,
    withinBudget: 95,
    missedBudget: 6,
    meetsP95: false,
  });
  expect(arrivalBudget(100, 95, 100).meetsP95).toBe(true);
  expect(arrivalBudget(0, 0, 100).meetsP95).toBeNull();
});
