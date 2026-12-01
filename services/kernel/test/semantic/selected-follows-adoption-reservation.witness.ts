import { expect, test } from 'bun:test';
import { runSelectedFollowsWitness } from './support/selected-follows.ts';

test('staged native adoption checks both owner orders and exposes the remaining writer dependencies', async () => {
  const observations = await runSelectedFollowsWitness({ reserveAdoptions: true });
  const report = JSON.stringify(observations, null, 2);
  const merge = observations.at(-1)!;
  const decision = observations.find(({ name }) => name.startsWith('A Context decision restores'));
  expect(
    observations.filter((item) => item !== merge && item !== decision).flatMap(({ violations }) => violations),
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

  // Both other owners still bypass this staged adoption reservation.
  expect(decision?.operations, report).toEqual(
    Array.from({ length: 4 }, () => expect.objectContaining({ status: 200 })),
  );
  expect(decision?.violations, report).toContainEqual(expect.stringContaining('native Follows graph is cycle'));
  expect(merge.operations[0], report).toMatchObject({ status: 202 });
  expect(merge.violations, report).toContainEqual(expect.stringContaining('native Follows graph is cycle'));
}, 360_000);
