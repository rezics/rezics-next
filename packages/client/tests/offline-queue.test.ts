import { expect, test } from 'bun:test';
import { offlineQueue } from '../src/offline-queue';

function fixture() {
  const rows = new Map<string, unknown>();
  let now = 1000;
  const open = () =>
    offlineQueue(
      {
        async load(accountId) {
          return rows.get(accountId);
        },
        async save(accountId, value) {
          rows.set(accountId, structuredClone(value));
        },
      },
      (value): value is number => typeof value === 'number',
      () => now,
    );
  return {
    open,
    advance: () => {
      now += 60_000;
    },
  };
}

test('an interrupted write reuses its key and payload across restarts, with a bounded retry budget', async () => {
  const { open, advance } = fixture();
  const queue = open();
  const item = await queue.enqueue('owner', 42);
  const sent: string[] = [];
  const attempt = () =>
    open().send('owner', item.key, async (command) => {
      sent.push(command.key);
      expect(command.payload).toBe(42);
      expect((await open().list('owner'))[0]?.attempts).toBe(sent.length);
      throw new Error('Private transport details');
    });
  await expect(attempt()).rejects.toThrow('unconfirmed');
  await expect(attempt()).rejects.toThrow('Wait');
  expect(await open().list('other')).toEqual([]);
  for (let index = 2; index <= 5; index++) {
    advance();
    await expect(attempt()).rejects.toThrow(index === 5 ? 'stopped' : 'unconfirmed');
  }
  advance();
  await expect(attempt()).rejects.toThrow('Review');
  expect(sent).toEqual(Array(5).fill(item.key));
  const replacement = await open().enqueue('owner', 44, item.key);
  expect(replacement.key).not.toBe(item.key);
  await open().send('owner', replacement.key, async (command) => {
    expect(command.payload).toBe(44);
  });
  expect(await queue.list('owner')).toEqual([]);
});

test('concurrent edits survive a conflict, discarding one never delivers its sibling', async () => {
  const { open } = fixture();
  const queue = open();
  const [one, two] = await Promise.all([queue.enqueue('owner', 1), queue.enqueue('owner', 2)]);
  await expect(
    queue.send('owner', one.key, async () => {
      throw { status: 409 };
    }),
  ).rejects.toThrow('Compare');
  expect((await queue.list('owner')).map((item) => item.status)).toEqual(['conflict', 'queued']);
  await queue.discard('owner', one.key);
  expect(await queue.list('owner')).toEqual([two]);
});
