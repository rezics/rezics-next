import { expect, test } from 'bun:test';
import { closeNativeContentPhases } from './native-system-cleanup.ts';

test('native fixture teardown names a failed phase and still releases the remaining owned resources', async () => {
  const observations: string[] = [];
  const released: string[] = [];
  const poolFailure = new Error('pool drain refused');
  let failure: unknown;
  try {
    await closeNativeContentPhases(
      [
        [
          'Auth host stop',
          async () => {
            released.push('Auth host');
          },
        ],
        [
          'app pool end',
          async () => {
            throw poolFailure;
          },
        ],
        [
          'owned app database drop',
          async () => {
            released.push('app database');
          },
        ],
      ],
      (phase, state) => {
        observations.push(`${state} ${phase}`);
        if (phase === 'app pool end' && state === 'starting') throw new Error('diagnostic observer failed');
      },
    );
  } catch (error) {
    failure = error;
  }
  expect(released).toEqual(['Auth host', 'app database']);
  expect(observations).toEqual([
    'starting Auth host stop',
    'completed Auth host stop',
    'starting app pool end',
    'failed app pool end',
    'starting owned app database drop',
    'completed owned app database drop',
  ]);
  expect(failure).toBeInstanceOf(AggregateError);
  expect((failure as AggregateError).errors).toHaveLength(1);
  expect((failure as AggregateError).errors[0]).toMatchObject({
    message: 'Native Content cleanup failed during app pool end',
    cause: poolFailure,
  });
});
