import assert from 'node:assert/strict';
import { expect, test } from 'bun:test';
import { createCatalogueDelivery } from '../../src/search/catalogue-delivery.ts';
import { deadlineFor, withRequestDeadline } from '../../src/request/deadline.ts';

function timers() {
  let now = 0;
  let pending: { due: number; run: () => Promise<void> } | undefined;
  return {
    now: () => now,
    schedule(run: () => Promise<void>, delay: number) {
      assert(!pending, 'Overlapping catalogue timers');
      assert(delay > 0, 'Catalogue delivery did not yield');
      pending = { due: now + delay, run };
      return () => {
        pending = undefined;
      };
    },
    due: () => pending?.due,
    tick() {
      assert(pending, 'No catalogue turn scheduled');
      const { due, run } = pending;
      pending = undefined;
      now = due;
      return run();
    },
  };
}

test('one writer wake drains a burst fairly, including a longer home, and leaves no idle timer', async () => {
  const time = timers();
  const backlog = new Map<number, number>();
  const settled: number[] = [];
  const errors: unknown[] = [];
  const worker = createCatalogueDelivery(
    {
      async seek(_index, after, deadline) {
        expect(deadline).toBe(time.now() + 2000);
        expect(deadlineFor(1)).toBe(deadline);
        return [...backlog.keys()].find((home) => home > after);
      },
      async settle(_index, home, deadline) {
        expect(deadlineFor(1)).toBe(deadline);
        settled.push(home);
        const remaining = backlog.get(home)! - 1;
        if (remaining) backlog.set(home, remaining);
        else backlog.delete(home);
        return true;
      },
      report: (error) => errors.push(error),
    },
    time,
  );
  worker.discover('current');
  await time.tick();
  expect(time.due()).toBeUndefined();
  const homes = Array.from({ length: 13 }, (_, i) => i);
  for (const home of homes) backlog.set(home, home === 0 ? 3 : 1);
  worker.wake('retired');
  expect(time.due()).toBeUndefined();
  withRequestDeadline(1, () => {
    for (let i = 0; i < homes.length; i++) worker.wake('current');
  });
  for (let turn = 0; time.due() !== undefined && turn < 25; turn++) await time.tick();
  expect(errors).toEqual([]);
  expect(settled).toEqual([...homes, 0, 0]);
  expect(backlog.size).toBe(0);
  expect(time.now()).toBeLessThan(5000);
  expect(time.due()).toBeUndefined();
  await worker.stop();
});

test('a blocked receiver and a failed receipt back off independently of ready homes and repeated wakes', async () => {
  const time = timers();
  const dirty = new Set([1, 2, 3]);
  const attempts: number[] = [];
  const errors: unknown[] = [];
  const failure = new Error('lost settlement');
  const worker = createCatalogueDelivery(
    {
      async seek(_index, after) {
        return [...dirty].find((home) => home > after);
      },
      async settle(_index, home) {
        attempts.push(home);
        if (home === 1) return false;
        if (home === 2 && attempts.length === 2) throw failure;
        dirty.delete(home);
        return true;
      },
      report: (error) => errors.push(error),
    },
    time,
  );
  worker.discover('current');
  while ((time.due() ?? Infinity) < 250) await time.tick();
  expect(errors).toEqual([failure]);
  expect(attempts).toEqual([1, 2, 3]);
  dirty.add(4);
  worker.wake('current');
  while ((time.due() ?? Infinity) < 250) await time.tick();
  expect(attempts).toEqual([1, 2, 3, 4]);
  for (let i = 0; i < 5; i++) await time.tick();
  expect(attempts).toEqual([1, 2, 3, 4, 1, 2]);
  expect(time.due()! - time.now()).toBeGreaterThan(400);
  await worker.pause();
  worker.wake('current');
  expect(time.due()).toBeUndefined();
  await worker.stop();
});

test('pause drains the admitted receipt, replacement drops a stale seek and shutdown cancels resume', async () => {
  const time = timers();
  const seeking = Promise.withResolvers<number>();
  const admitted = Promise.withResolvers<void>();
  const done = Promise.withResolvers<boolean>();
  const attempts: string[] = [];
  const errors: unknown[] = [];
  const worker = createCatalogueDelivery(
    {
      async seek(index) {
        return index === 'old' ? seeking.promise : 7;
      },
      async settle(index) {
        attempts.push(index);
        admitted.resolve();
        return done.promise;
      },
      report: (error) => errors.push(error),
    },
    time,
  );
  worker.discover('old');
  const stale = time.tick();
  worker.discover('new');
  seeking.resolve(2);
  await stale;
  expect(attempts).toEqual([]);
  const receipt = time.tick();
  await admitted.promise;
  worker.wake('new');
  worker.discover('new');
  let drained = false;
  const paused = worker.pause().then(() => {
    drained = true;
  });
  await Promise.resolve();
  expect(drained).toBe(false);
  done.resolve(true);
  await Promise.all([paused, receipt]);
  expect(attempts).toEqual(['new']);
  expect(time.due()).toBeUndefined();
  worker.resume();
  expect(time.due()).toBeDefined();
  await worker.stop();
  worker.resume();
  worker.wake('new');
  worker.discover('new');
  expect(time.due()).toBeUndefined();
  expect(errors).toEqual([]);
});

test('failed seeks retain their cursor and a paused refresh replaces the target without work', async () => {
  const time = timers();
  const seeks: [string, number][] = [];
  const failure = new Error('database unavailable');
  const errors: unknown[] = [];
  const worker = createCatalogueDelivery(
    {
      async seek(index, after) {
        seeks.push([index, after]);
        if (seeks.length === 2) throw failure;
        return seeks.length === 1 ? 4 : undefined;
      },
      settle: async () => true,
      report: (error) => errors.push(error),
    },
    time,
  );
  worker.discover('old');
  await time.tick();
  await time.tick();
  worker.wake('old');
  expect(time.due()).toBe(time.now() + 1000);
  await time.tick();
  await worker.pause();
  worker.discover('new');
  expect(time.due()).toBeUndefined();
  worker.resume();
  await time.tick();
  expect(seeks).toEqual([
    ['old', -1],
    ['old', 4],
    ['old', 4],
    ['new', -1],
  ]);
  expect(errors).toEqual([failure]);
  expect(time.due()).toBeUndefined();
  await worker.stop();
});
