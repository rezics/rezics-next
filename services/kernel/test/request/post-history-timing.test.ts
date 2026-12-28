import { expect, test } from 'bun:test';
import type { Pool, PoolClient } from 'pg';
import { ProblemError } from '../../src/http/problem-error.ts';
import { measurePostHistoryPhase } from '../../src/request/post-history-phase.ts';
import {
  checkoutWithPostHistoryTiming,
  postHistoryTimingSnapshot,
  withPostHistoryTiming,
} from '../../src/request/post-history-timing.ts';

test('attributes the first deadline to the inner phase and records it once', async () => {
  const failure = new ProblemError('deadline_exceeded');

  await withPostHistoryTiming(Date.now() + 500, async () => {
    await expect(
      measurePostHistoryPhase('revision_selection', () =>
        measurePostHistoryPhase('revision_candidates', async () => {
          throw failure;
        }),
      ),
    ).rejects.toBe(failure);
    expect(postHistoryTimingSnapshot()).toMatchObject({
      first_deadline: { phase: 'revision_candidates', elapsed_ms: expect.any(Number) },
      inclusive_phases_ms: { revision_selection: expect.any(Number), revision_candidates: expect.any(Number) },
    });
    expect(postHistoryTimingSnapshot()).toBeUndefined();
  });
});

test('keeps checkout measurements local to the request that started them', async () => {
  const lease = Promise.withResolvers<PoolClient>();
  const pool = { connect: () => lease.promise, waitingCount: 2 } as unknown as Pool;
  const client = {} as PoolClient;
  await withPostHistoryTiming(Date.now() + 500, async () => {
    const pending = checkoutWithPostHistoryTiming(pool);
    const isolated = await withPostHistoryTiming(Date.now() + 500, async () => {
      expect(withPostHistoryTiming(undefined, postHistoryTimingSnapshot)).toBeUndefined();
      return postHistoryTimingSnapshot();
    });
    expect(isolated?.pool_checkout).toMatchObject({ checkouts: 0, pending: 0 });
    lease.resolve(client);
    expect(await pending).toBe(client);
    expect(postHistoryTimingSnapshot()?.pool_checkout).toMatchObject({
      checkouts: 1,
      pending: 0,
      peak_waiting: 2,
      max_checkout_ms: expect.any(Number),
    });
  });
  expect(postHistoryTimingSnapshot()).toBeUndefined();
});
