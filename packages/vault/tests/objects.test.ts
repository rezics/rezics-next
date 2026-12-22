import { expect, test } from 'bun:test';
import { chunkBytes } from '../src/protocol';
import { chunkKey, readAttachment, writeAttachment, type ObjectStore } from '../src/objects';

test('a restored file is independently readable after erasure and authenticates each position before delivery', async () => {
  const vault = crypto.randomUUID();
  const item = crypto.randomUUID();
  const rows = new Map<string, string>();
  const reads: string[] = [];
  const store: ObjectStore = {
    async get(key) {
      reads.push(key);
      return rows.get(key);
    },
    async put(key, data) {
      rows.set(key, data);
    },
  };
  const source = new File([new Uint8Array(chunkBytes).fill(1), new Uint8Array(chunkBytes).fill(2)], 'example');
  const original = await writeAttachment(store, vault, { item, id: crypto.randomUUID() }, source);
  const restored = await writeAttachment(store, vault, { item, id: crypto.randomUUID() }, original.file);
  expect(restored.file.key).not.toBe(original.file.key);
  for (const index of original.chunks.keys()) rows.delete(chunkKey(vault, original.file.revision, index));

  reads.length = 0;
  const file = restored.file;
  const first = chunkKey(vault, file.revision, 0);
  const second = chunkKey(vault, file.revision, 1);
  const reader = readAttachment(store, file);
  const head = await reader.next();
  if (head.done) throw Error('Missing first chunk.');
  expect(head.value[0]).toBe(1);
  expect(reads).toEqual([first]);
  const tail = await reader.next();
  if (tail.done) throw Error('Missing second chunk.');
  expect(tail.value[0]).toBe(2);
  expect((await reader.next()).done).toBe(true);

  rows.set(second, rows.get(first)!);
  const damaged = readAttachment(store, file);
  await damaged.next();
  await expect(damaged.next()).rejects.toThrow();

  const other = { ...file, revision: crypto.randomUUID() };
  rows.set(chunkKey(vault, other.revision, 0), rows.get(first)!);
  await expect(readAttachment(store, other).next()).rejects.toThrow();
});
