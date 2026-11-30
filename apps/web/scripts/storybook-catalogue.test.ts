import { expect, test } from 'bun:test';
import { catalogueRebuildQueue } from '../.storybook/catalogue-rebuild';

test('a locale burst compiles once and changes received during that compile settle after one fresh pass', async () => {
  const firstStarted = Promise.withResolvers<void>();
  const releaseFirst = Promise.withResolvers<void>();
  const changes: number[] = [];
  let generation = 0;
  const queue = catalogueRebuildQueue(async () => {
    changes.push(generation);
    if (changes.length === 1) {
      firstStarted.resolve();
      await releaseFirst.promise;
    }
  }, 0);
  const inputs = Array.from({ length: 8 }, () => {
    generation++;
    return queue.change();
  });
  await firstStarted.promise;
  expect(changes).toEqual([8]);
  for (let i = 0; i < 8; i++) {
    generation++;
    inputs.push(queue.change());
  }
  releaseFirst.resolve();
  await Promise.all(inputs);
  expect(changes).toEqual([8, 16]);
  await queue.close();
});

test('closing a preview cancels its compiler and drops any queued edit', async () => {
  const started = Promise.withResolvers<void>();
  let calls = 0;
  const queue = catalogueRebuildQueue(
    (signal) =>
      new Promise<void>((resolve) => {
        calls++;
        signal.addEventListener('abort', () => resolve(), { once: true });
        started.resolve();
      }),
    0,
  );
  const first = queue.change();
  await started.promise;
  const newest = queue.change();
  await queue.close();
  await Promise.all([first, newest, queue.change()]);
  expect(calls).toBe(1);
});
