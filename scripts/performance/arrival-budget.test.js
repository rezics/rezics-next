import { expect, test } from 'bun:test';
import { arrivalBudget, offeredByOperation, productArrivals, timeoutResponse } from './arrival-budget.js';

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

test('a product block interleaves all seven classes and assigns actors before dispatch', () => {
  const block = productArrivals();
  const names = block.map(({ name }) => name);
  expect(offeredByOperation(names, 100)).toEqual({
    forum: 35,
    wiki: 25,
    chapter: 15,
    search: 10,
    vote: 10,
    reply: 4,
    create: 1,
  });
  for (const name of new Set(names)) {
    const selected = block.filter((row) => row.name === name);
    expect(selected.map(({ ordinal }) => ordinal)).toEqual(selected.map((_, i) => i));
    for (let n = 1; n <= 100; n++) {
      const count = names.slice(0, n).filter((lane) => lane === name).length;
      expect(Math.abs(count - (n * selected.length) / 100)).toBeLessThanOrEqual(1);
    }
  }
});

test('dispatch lag loses the scheduled budget even with fast service', async () => {
  const { arrivalTiming, arrivalCounts } = await import('./arrival-budget.js');
  expect(arrivalTiming(1000, 10, 3, 1360, 1430)).toEqual({ dispatchDelayMs: 60, serviceMs: 70, arrivalMs: 130 });
  expect(arrivalCounts(4, 3, 1, 1, 1, 2)).toMatchObject({
    unissued: 1, unfinished: 1, timedOut: 1, completed: 2, correctPerSecond: 0.5, allCorrect: false,
  });
});

test('both k6 reports count a Kernel deadline without treating every refusal as a timeout', () => {
  expect(timeoutResponse({ status: 503, json: () => ({ code: 'deadline_exceeded' }) })).toBe(true);
  expect(timeoutResponse({ status: 503, json: () => ({ code: 'overloaded' }) })).toBe(false);
  expect(timeoutResponse({ status: 503, json: () => JSON.parse('') })).toBe(false);
  expect(timeoutResponse({ status: 0, error_code: 1050 })).toBe(true);
});
