import { expect, test } from 'bun:test';
import { runSelectedFollowsWitness } from './support/selected-follows.ts';

test('staged native selection guards adoption, Context reaccept, candidate restore and compact creation', async () => {
  const observations = await runSelectedFollowsWitness({ reserveAdoptions: true });
  const report = JSON.stringify(observations, null, 2);
  const merge = observations.at(-1)!;
  expect(
    observations.slice(0, -1).flatMap(({ violations }) => violations),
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

  // Identity publication still bypasses the staged selection reservation.
  expect(merge.operations[0], report).toMatchObject({ status: 202 });
  expect(merge.violations, report).toContainEqual(expect.stringContaining('native Follows graph is cycle'));
}, 360_000);
