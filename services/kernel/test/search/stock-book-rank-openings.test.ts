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

test('a queued Book dispatch shares one opening with its live readers within the normal queue bound', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4, normalQueue: 4 });
  const deadline = Date.now() + 5_000;
  const unblock = await holdNormalPermit(admission, { deadline });
  const observed = Promise.withResolvers<number>();
  const finishOpening = Promise.withResolvers<void>();
  const openingDeadlines: number[] = [];
  const open = createStockBookRankOpenings<string, string>(async (bound) => {
    openingDeadlines.push(bound);
    observed.resolve(bound);
    await finishOpening.promise;
  });
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  const abort = new AbortController();
  const seen: string[] = [];
  const request = (name: string, at: number, signal?: AbortSignal) =>
    open(
      'same Book query',
      admission,
      { deadline: at, ...(signal && { signal }) },
      {
        async prepare(_permit, groupsOpened) {
          seen.push(`${name}:${groupsOpened === true}`);
          return name;
        },
        async read(_permit, value, stock) {
          if (stock?.kind === 'open') stock.retained(rank);
          return value;
        },
      },
    );

  const first = request('first', deadline - 500);
  const other = admission.run('normal', { deadline }, () => 'ordinary');
  const originals = Promise.allSettled([
    first,
    request('cancelled', deadline - 500, abort.signal),
    request('peer', deadline),
  ]);
  expect(admission.waiting).toBe(4);
  await expect(request('over limit', deadline)).rejects.toMatchObject({
    admission: { lane: 'normal', stage: 'entry', reason: 'lane_queue_full' },
  });
  await unblock();
  try {
    expect(await observed.promise).toBe(deadline);
    abort.abort(new Error('Cancelled while the shared opening read was active'));
    const late = request('late', deadline);
    finishOpening.resolve();
    expect(await late).toBe('late');
  } finally {
    finishOpening.resolve();
  }
  expect(await originals).toEqual([
    { status: 'fulfilled', value: 'first' },
    { status: 'rejected', reason: abort.signal.reason },
    { status: 'fulfilled', value: 'peer' },
  ]);
  expect(await other).toBe('ordinary');
  expect(openingDeadlines).toEqual([deadline]);
  expect(seen).toEqual(['first:true', 'peer:true', 'late:false']);
  expect(admission.waiting).toBe(0);
  expect(admission.running.normal).toBe(0);
});
