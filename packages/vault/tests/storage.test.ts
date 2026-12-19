import { expect, test } from 'bun:test';
import { Store, fresh, type Replica } from '../src/storage';
import type { Snapshot } from '../src/ports';

function storage() {
  let manifest: string | null = null;
  const blocks = new Map<string, string>();
  const patches: Snapshot[] = [];
  const host = {
    async read() {
      return manifest === null ? null : { manifest, records: Array.from(blocks.entries()).reverse() };
    },
    async swap(expected: string | null, next: Snapshot, remove: string[]) {
      if (expected !== manifest) return false;
      manifest = next.manifest;
      patches.push(next);
      for (const key of remove) blocks.delete(key);
      for (const [key, body] of next.records) blocks.set(key, body);
      return true;
    },
  };
  return { host, patches, blocks };
}
test('a receipt moves only that pending batch, including across a competing tab and a restart', async () => {
  const { host, patches, blocks } = storage();
  const a = new Store(host),
    b = new Store(host);
  const device = crypto.randomUUID(),
    actor = crypto.randomUUID();
  const first = { id: crypto.randomUUID(), created: '2026-01-01T00:00:00.000Z', revisions: [] };
  const commit = { ...first, recorded: first.created, seq: 3, actor, device };
  const second = { ...first, id: crypto.randomUUID() };
  const third = { ...first, id: crypto.randomUUID() };
  const r: Replica = {
    published: true,
    directory: { id: crypto.randomUUID(), owner: actor, members: [], epoch: 1, head: 3, destroyKey: '' },
    cursor: 3,
    commits: [commit],
    pending: [second, third],
  };
  await a.put(a.state, { ...fresh(), device, replicas: [r] });
  await b.load();
  const accepted = { ...second, recorded: second.created, seq: 6, actor, device };
  const updated = {
    ...r,
    commits: [commit, accepted],
    pending: [third],
    cursor: 6,
    directory: { ...r.directory, head: 6 },
  };
  await a.put(a.state, { ...a.state, replicas: [updated] });
  expect(patches[1]?.records.map(([, v]) => JSON.parse(v))).toEqual([accepted]);
  await expect(b.put(b.state, fresh())).rejects.toThrow('another window');
  expect(b.state.replicas).toEqual([updated]);
  const restarted = new Store(host);
  await restarted.load();
  expect(restarted.state.replicas).toEqual([updated]);
  blocks.delete(patches[1]!.records[0]![0]);
  await expect(new Store(host).load()).rejects.toThrow('Incomplete');
});

test('an interrupted access rescan cannot replace live rows or overwrite a competing local edit', async () => {
  const { host, patches, blocks } = storage();
  const first = new Store(host);
  const device = crypto.randomUUID(),
    actor = crypto.randomUUID();
  const vault = crypto.randomUUID();
  const original = { seq: 1, id: crypto.randomUUID(), actor, device, recorded: '', created: '', revisions: [] };
  const directory = { id: vault, owner: actor, members: [], epoch: 1, head: 1, destroyKey: '' };
  const live = { published: true, directory, cursor: 1, commits: [original], pending: [] };
  await first.put(first.state, {
    ...fresh(),
    device,
    server: 'https://sync.example.org',
    account: 'owner',
    replicas: [live],
  });
  const tab = new Store(host);
  await tab.load();
  const replacement = { ...original, id: crypto.randomUUID() };
  const updated = { ...directory, epoch: 2, head: 65 };
  await first.checkpoints(first.state).append(updated, 0, { head: 65, next: 64, epoch: 2, commits: [replacement] });
  expect(blocks.size).toBe(2);
  const pending = { id: crypto.randomUUID(), created: '', revisions: [] };
  await tab.put(tab.state, { ...tab.state, replicas: [{ ...live, pending: [pending] }] });
  const resumed = new Store(host);
  await resumed.load();
  expect(resumed.state.replicas[0]).toEqual({ ...live, pending: [pending] });
  const part = resumed.checkpoints(resumed.state).resume(vault)!;
  expect(part.cursor).toBe(64);
  expect(part.commits).toEqual([replacement]);
  const last = { ...original, id: crypto.randomUUID(), seq: 65 };
  await resumed.put(
    resumed.state,
    {
      ...resumed.state,
      replicas: [{ ...live, directory: updated, cursor: 65, commits: [...part.commits, last], pending: [pending] }],
    },
    true,
  );
  expect(patches.at(-1)?.records.map(([, body]) => JSON.parse(body))).toEqual([last]);
  const final = new Store(host);
  await final.load();
  expect(final.resuming).toBe(false);
  expect(final.state.replicas[0]?.commits).toEqual([replacement, last]);
  expect(blocks.size).toBe(3);
});
