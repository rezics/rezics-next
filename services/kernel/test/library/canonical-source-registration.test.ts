import { expect, test } from 'bun:test';
import { registrationHandoff, runSourceSegment } from '../../src/library/canonical-source-registration.ts';

test('registration hands off the last committed advance once, including a stall at the segment boundary', async () => {
  let turn = 0;
  const successors: string[] = [];
  const run = () =>
    runSourceSegment(async (last, previous) => {
      turn++;
      const { step, successor } = registrationHandoff('A', turn <= 31 ? String(turn) : undefined, last, previous);
      if (step) return step;
      if (successor) successors.push(successor);
      return 'more';
    });

  await run();
  expect(turn).toBe(16);
  await run();
  expect(turn).toBe(32);
  await run();
  expect(turn).toBe(33);
  expect(successors).toEqual(['16', '31']);
  expect(registrationHandoff('B', undefined, true, { fence: 'A', transaction: '31' }).successor).toBeUndefined();
});
