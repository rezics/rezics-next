import { test, expect } from 'bun:test';
import type { Pool } from 'pg';
import {
  observePageLinkCheckpoint,
  withComposedLinkPreparation,
} from '../../src/semantic/composed-link-preparation.ts';

test('only simultaneous observations of the same pool, Subject and causal vector share a checkpoint', async () => {
  const pool = {} as Pool;
  const components = [{ partition: 1, epoch: 2, position: 3n }];
  const deadline = Date.now() + 5000;
  let calls = 0;
  const read = async () => {
    calls++;
    return true;
  };
  await withComposedLinkPreparation(async () => {
    await Promise.all([
      observePageLinkCheckpoint(pool, 'target', components, deadline, read),
      observePageLinkCheckpoint(pool, 'target', components, deadline, read),
      observePageLinkCheckpoint(pool, 'other', components, deadline, read),
      observePageLinkCheckpoint(pool, 'target', [{ ...components[0]!, position: 4n }], deadline, read),
      observePageLinkCheckpoint({} as Pool, 'target', components, deadline, read),
    ]);
    expect(calls).toBe(4);
    await observePageLinkCheckpoint(pool, 'target', components, deadline, read);
    expect(calls).toBe(5);
  });
  await Promise.all([
    observePageLinkCheckpoint(pool, 'target', components, deadline, read),
    observePageLinkCheckpoint(pool, 'target', components, deadline, read),
  ]);
  expect(calls).toBe(7);
});

test('a sibling arriving after SQL dispatch takes a new observation while the first is outstanding', async () => {
  const pool = {} as Pool;
  const deadline = Date.now() + 5000;
  const entered = Promise.withResolvers<void>();
  const complete = Promise.withResolvers<boolean>();
  await withComposedLinkPreparation(async () => {
    const first = observePageLinkCheckpoint(pool, 'target', [], deadline, () => {
      entered.resolve();
      return complete.promise;
    });
    await entered.promise;
    expect(await observePageLinkCheckpoint(pool, 'target', [], deadline, async () => false)).toBe(false);
    complete.resolve(true);
    expect(await first).toBe(true);
  });
});

test('each sibling keeps its own deadline when the common source observation expires', async () => {
  const pool = {} as Pool;
  const early = Date.now() + 40;
  const later = early + 5000;
  const deadlines: number[] = [];
  const read = async (deadline: number) => {
    deadlines.push(deadline);
    if (deadline === early) {
      await Bun.sleep(Math.max(0, early - Date.now() + 1));
      throw new Error('Expired source observation');
    }
    return true;
  };
  await withComposedLinkPreparation(async () => {
    const jobs = await Promise.allSettled([
      observePageLinkCheckpoint(pool, 'target', [], early, read),
      observePageLinkCheckpoint(pool, 'target', [], later, read),
    ]);
    expect(jobs[0]?.status).toBe('rejected');
    expect(jobs[1]).toEqual({ status: 'fulfilled', value: true });
    expect(deadlines).toEqual([early, later]);
  });
});
