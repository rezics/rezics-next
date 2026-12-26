import { expect, test } from 'bun:test';
import { ledger } from './ledger';
import { backup } from '../src/archive';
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

  const other = { ...file, version: crypto.randomUUID() };
  rows.set(chunkKey(vault, other.version, 0), rows.get(first)!);
  await expect(readAttachment(store, other).next()).rejects.toThrow();
});

test('a metadata change retains the same encrypted file and a backup emits its chunks once', async () => {
  const { store, timeline, host, write, reads, blocks } = await ledger();
  const item = crypto.randomUUID();
  const attachment = new File(['document'], 'proposal.txt');
  const original = await write({ item, parents: [], value: { kind: 'note', title: 'Proposal' }, attachment });
  const first = original.revisions[0]!;
  const value = (await timeline().entry(first.id))!.value;
  reads.length = 0;
  const update = await write({ item, parents: [first.id], value: { ...value, notes: 'Approved' } });
  const second = update.revisions[0]!;
  expect(second.fileVersion).toBe(first.id);
  expect(second.chunks).toEqual(first.chunks);
  expect(reads.filter((k) => k.startsWith('c/o/'))).toHaveLength(0);
  expect([...blocks.keys()].filter((k) => k.startsWith('c/o/'))).toHaveLength(1);
  const latest = (await timeline().entry(second.id))!.value.file!;
  expect(latest.revision).toBe(second.id);
  expect(latest.version).toBe(first.id);
  let copy = '';
  for await (const line of backup(host, store.reader(), () => {})) copy += line;
  expect(JSON.parse(copy).records.filter(([tag]: string[]) => tag === 'chunk')).toHaveLength(1);
  await expect(
    write({ item, parents: [second.id], value: { ...value, file: { ...latest, key: 'invalid' } } }),
  ).rejects.toThrow('current attachment');
});
