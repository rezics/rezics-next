import { expect, test } from 'bun:test';
import { runSelectedFollowsWitness } from './support/selected-follows.ts';

test('staged native selection guards writes and retains identity scope through publication', async () => {
  const observations = await runSelectedFollowsWitness({ reserveAdoptions: true, reserveIdentityAdmission: true });
  const report = JSON.stringify(observations, null, 2);
  expect(
    observations.flatMap(({ violations }) => violations),
    report,
  ).toEqual([]);
  const concurrent = observations.find(({ name }) => name.startsWith('concurrently adopted'));
  expect(concurrent?.operations.at(-1), report).toMatchObject({ reserved: [expect.any(String), expect.any(String)] });
  expect(concurrent?.operations.slice(4, 6), report).toEqual(
    expect.arrayContaining([expect.objectContaining({ status: 200 }), expect.objectContaining({ status: 409 })]),
  );
  const global = observations.find(({ name }) => name.startsWith('Global selection after an overlay'));
  expect(global?.operations, report).toEqual([
    expect.objectContaining({ status: 200 }),
    expect.objectContaining({ status: 409 }),
  ]);

  const refused = observations.find(({ name }) => name.startsWith('Context reaccept is refused'));
  expect(refused?.operations.at(-1), report).toMatchObject({ status: 409 });
  const restored = observations.find(({ name }) => name.startsWith('The same Context reaccept restores'));
  expect(restored?.operations, report).toEqual([expect.objectContaining({ status: 200 })]);
  const refusedRestore = observations.find(({ name }) => name.startsWith('Candidate restore is refused'));
  expect(refusedRestore?.operations.at(-1), report).toMatchObject({ status: 409 });
  const candidateRestored = observations.find(({ name }) => name.startsWith('The same candidate restore succeeds'));
  expect(candidateRestored?.operations, report).toEqual([expect.objectContaining({ status: 200 })]);
  const compact = observations.find(({ name }) => name.startsWith('Compact creation reserves'));
  expect(compact?.operations, report).toEqual([
    expect.objectContaining({ status: 201 }),
    { reserved: [expect.any(String)] },
  ]);

  const refusedMerge = observations.find(({ name }) => name.startsWith('A to B to C after attempting'));
  expect(refusedMerge?.operations, report).toEqual([
    expect.objectContaining({ status: 409 }),
    { binding: false, job: false },
  ]);
  const cancelledMerge = observations.find(({ name }) => name.startsWith('A stale Follows write loses'));
  const contention = expect.objectContaining({
    status: 503,
    body: expect.objectContaining({ code: 'transaction_retry_exhausted', retryable: true }),
  });
  expect(cancelledMerge?.operations, report).toEqual([
    expect.objectContaining({ status: 202 }),
    expect.objectContaining({ state: 'preparing', vertices: expect.any(Array) }),
    contention,
    expect.objectContaining({ state: 'cancelling', vertices: expect.any(Array) }),
    contention,
    expect.objectContaining({ state: 'cancelled', vertices: expect.any(Array) }),
    expect.objectContaining({ status: 200 }),
  ]);
  const publishedMerge = observations.find(({ name }) => name.startsWith('The same endpoint merge publishes'));
  expect(publishedMerge?.operations, report).toEqual([
    expect.objectContaining({ status: 202 }),
    expect.objectContaining({ state: 'preparing', vertices: expect.any(Array) }),
    expect.objectContaining({ status: 503 }),
    expect.objectContaining({ status: 200 }),
    expect.objectContaining({ state: 'published', vertices: expect.any(Array) }),
    expect.objectContaining({ status: 409 }),
  ]);
  const originalAlias = observations.find(({ name }) => name.startsWith('An independent identity job retains'));
  expect(originalAlias?.operations, report).toEqual([
    expect.objectContaining({ status: 202 }),
    expect.objectContaining({ state: 'preparing', vertices: expect.any(Array) }),
    expect.objectContaining({ state: 'cancelled', vertices: expect.any(Array) }),
  ]);
}, 360_000);
