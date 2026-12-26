import { expect, test } from 'bun:test';
import { Store, fresh, log, root, position } from '../src/storage';
import { chunkKey } from '../src/objects';
import { storage } from './memory';

const actor = crypto.randomUUID(),
  device = crypto.randomUUID(),
  vault = crypto.randomUUID();
const directory = { id: vault, owner: actor, epoch: 1, head: 3, members: [], destroyKey: '' };
const original = { id: crypto.randomUUID(), seq: 3, actor, device, recorded: '', created: '', revisions: [] };

test('opening a ledger checks missing rows without loading history or pending payloads', async () => {
  const { host, blocks, reads } = storage();
  const a = new Store(host),
    commits = log(),
    pending = log();
  await a.reader().append(commits, [original]);
  await a.reader().append(pending, [{ id: crypto.randomUUID(), created: '', revisions: [] }]);
  const r = { directory, commits, pending, cursor: 3, published: true };
  await a.put(a.state, { ...fresh(), device, replicas: [r] });
  const b = new Store(host);
  reads.length = 0;
  await b.load();
  expect(b.state.replicas).toEqual([r]);
  expect(reads).toEqual([]);
  const ack = { ...original, id: crypto.randomUUID(), seq: 6 };
  const next = { ...r, commits: { ...commits, length: 2 }, pending: log(), cursor: 6 };
  await a.put(a.state, { ...a.state, replicas: [next] }, true, { log: commits, batches: [ack] });
  await expect(b.put(b.state, fresh())).rejects.toThrow('another window');
  expect(b.state.replicas).toEqual([next]);
  expect(await b.reader().batch(next.commits, 2)).toEqual(ack);
  blocks.delete(root(commits) + 'b/' + position(1));
  await expect(new Store(host).load()).rejects.toThrow('Incomplete');
});

test('interrupted epoch rescan cannot replace live rows or overwrite a competing local edit', async () => {
  const { host, blocks } = storage();
  const first = new Store(host),
    commits = log();
  await first.reader().append(commits, [original]);
  const live = { directory, commits, pending: log(), cursor: 3, published: true };
  await first.put(first.state, {
    ...fresh(),
    device,
    server: 'https://sync.example.org',
    account: 'owner',
    replicas: [live],
  });
  const tab = new Store(host);
  await tab.load();
  const r = { ...live, directory: { ...directory, epoch: 2, head: 65 }, cursor: 0, commits: log() };
  const replacement = { ...original, id: crypto.randomUUID() };
  await first.checkpoint(first.state, r, { head: 65, next: 64, epoch: 2, commits: [replacement] });
  const edit = { id: crypto.randomUUID(), created: '', revisions: [] };
  const pending = { ...live.pending, length: 1 };
  await tab.put(tab.state, { ...tab.state, replicas: [{ ...live, pending }] }, false, {
    log: live.pending,
    batches: [edit],
  });
  const resumed = new Store(host);
  await resumed.load();
  expect(await resumed.reader().batch(live.commits, 1)).toEqual(original);
  const part = resumed.resume(vault)!;
  expect(part.cursor).toBe(64);
  expect(await resumed.reader().batch(part.commits, 1)).toEqual(replacement);
  const last = { ...original, id: crypto.randomUUID(), seq: 65 };
  await resumed.checkpoint(resumed.state, r, { head: 65, next: 65, epoch: 2, commits: [last] });
  await resumed.put(resumed.state, { ...resumed.state, replicas: [{ ...r, pending }] }, true);
  const final = new Store(host);
  await final.load();
  expect(final.resuming).toBe(false);
  expect(await final.reader().batch(pending, 1)).toEqual(edit);
  expect(await final.reader().batch(r.commits, 2)).toEqual(last);
  expect(blocks.has(root(commits) + 'b/' + position(1))).toBe(false);
});

test('disconnect drops the incoming file references without removing a retained version of the same file', async () => {
  const { host, blocks } = storage();
  const store = new Store(host);
  const commits = log();
  const file = (fileVersion: string) => ({
    id: crypto.randomUUID(),
    item: crypto.randomUUID(),
    parents: [],
    ciphertext: 'sealed',
    keys: [],
    fileVersion,
    chunks: ['checksum'],
  });
  const a = file(crypto.randomUUID());
  const b = file(crypto.randomUUID());
  const kept = chunkKey(vault, a.fileVersion, 0);
  const dropped = chunkKey(vault, b.fileVersion, 0);
  await store.chunk(store.state, kept, 'live');
  await store.reader().append(commits, [{ ...original, revisions: [a] }]);
  const live = { directory, commits, pending: log(), cursor: 3, published: true };
  await store.put(store.state, { ...store.state, server: 'https://sync.example.org', replicas: [live] });
  await store.chunk(store.state, dropped, 'download');
  const edit = {
    ...original,
    id: crypto.randomUUID(),
    seq: 4,
    revisions: [{ ...a, id: crypto.randomUUID(), parents: [a.id] }, b],
  };
  await store.checkpoint(store.state, { ...live }, { epoch: 1, next: 4, head: 5, commits: [edit] });
  await store.put(store.state, { ...store.state, server: undefined });
  expect(blocks.get(kept)).toBe('live');
  expect(blocks.has(dropped)).toBe(false);
  expect([...blocks.keys()].filter((k) => k.startsWith(root(commits) + 'o/'))).toEqual([
    root(commits) + 'o/' + a.fileVersion + '/' + position(1),
  ]);
});
