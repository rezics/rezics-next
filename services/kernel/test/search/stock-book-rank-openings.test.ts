import { expect, test } from 'bun:test';
import { Admission } from '../../src/http/admission.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import { createStockBookRankOpenings } from '../../src/search/http/stock-book-rank-openings.ts';
import type { StockBookRankLocator } from '../../src/search/stock-book-rank-window.ts';

async function holdNormalPermit(admission: Admission, job: { deadline: number }) {
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const blocking = admission.run('normal', job, async () => {
    started.resolve();
    await finish.promise;
  });
  await started.promise;
  return async () => {
    finish.resolve();
    await blocking;
  };
}

test('the Book opener runs before its followers prepare their independent Access', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  const order: string[] = [];
  // This permit scheduler routes a locator without opening or decoding it.
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  const first = open('same Book query', admission, job, {
    async prepare() {
      order.push('prepare opener');
      return 'opener';
    },
    async read(_permit, prepared, stock) {
      order.push('read opener');
      expect(stock?.kind).toBe('open');
      if (stock?.kind === 'open') {
        expect(stock.members).toHaveLength(2);
        stock.retained(rank);
      }
      return prepared;
    },
  });
  const next = open('same Book query', admission, job, {
    async prepare() {
      order.push('prepare follower');
      return 'follower';
    },
    async read(_permit, prepared, stock) {
      order.push('read follower');
      expect(stock?.kind).toBe('borrow');
      if (stock?.kind === 'borrow') expect(stock.rank).toBe(rank);
      return prepared;
    },
  });
  const denied = open('same Book query', admission, job, {
    async prepare() {
      order.push('prepare denied follower');
      throw new ProblemError('forbidden');
    },
    async read() {
      throw new Error('Denied follower attempted a rank read');
    },
  });
  const outcomes = Promise.allSettled([first, next, denied]);
  await unblock();
  expect(await outcomes).toEqual([
    { status: 'fulfilled', value: 'opener' },
    { status: 'fulfilled', value: 'follower' },
    { status: 'rejected', reason: expect.objectContaining({ code: 'forbidden' }) },
  ]);
  expect(order).toEqual([
    'prepare opener',
    'read opener',
    'prepare follower',
    'read follower',
    'prepare denied follower',
  ]);
  expect(admission.waiting).toBe(0);
});

test('a missing shared Book rank sends the follower to ordinary admission with one preparation', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 3 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  let preparedFollower = 0;
  const first = open('same Book query', admission, job, {
    async prepare() {
      return 'opener';
    },
    async read(_permit, prepared, stock) {
      expect(stock?.kind).toBe('open');
      return prepared;
    },
  });
  const next = open('same Book query', admission, job, {
    async prepare() {
      preparedFollower++;
      return 'follower';
    },
    async read(_permit, prepared, stock) {
      expect(stock).toBeUndefined();
      return prepared;
    },
  });
  const results = Promise.all([first, next]);
  await unblock();
  expect(await results).toEqual(['opener', 'follower']);
  expect(preparedFollower).toBe(1);
  expect(admission.waiting).toBe(0);
});
