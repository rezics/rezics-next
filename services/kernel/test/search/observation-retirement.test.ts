import { expect, test } from 'bun:test';
import { settleObservationCloses } from '../../src/search/observation-retirement.ts';

test('shared pool retirement drains every observation after a failed close, in input order', async () => {
  const pool = { options: { max: 2 } };
  const failure = new Error('failed transfer');
  const started: number[] = [];
  const barrier = Promise.withResolvers<void>();
  let active = 0;
  let peak = 0;
  async function close(id: number) {
    started.push(id);
    peak = Math.max(peak, ++active);
    try {
      await barrier.promise;
      if (id === 2) throw failure;
      return id;
    } finally {
      active--;
    }
  }
  const first = settleObservationCloses(pool, [1, 2, 3, 4], close);
  const second = settleObservationCloses(pool, [5, 6, 7], close);
  expect(started).toEqual([1, 2]);
  barrier.resolve();
  const ok = (value: number) => ({ status: 'fulfilled' as const, value });
  expect(await first).toEqual([ok(1), { status: 'rejected', reason: failure }, ok(3), ok(4)]);
  expect(await second).toEqual([ok(5), ok(6), ok(7)]);
  expect(peak).toBe(2);
  expect(started.toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(await settleObservationCloses(pool, [8], close)).toEqual([ok(8)]);
});

test('separate owner pools do not block each other', async () => {
  const wait = Promise.withResolvers<number>();
  const first = settleObservationCloses({ options: { max: 1 } }, [1], () => wait.promise);
  const second = await settleObservationCloses({ options: { max: 1 } }, [2], async (id) => id);
  wait.resolve(1);
  expect(second).toEqual([{ status: 'fulfilled', value: 2 }]);
  expect(await first).toEqual([{ status: 'fulfilled', value: 1 }]);
});
