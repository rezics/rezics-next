import { expect, test } from 'bun:test';
import { Store, fresh, type Replica } from '../src/storage';
import type { Snapshot } from '../src/ports';

test('a receipt moves only that pending batch, including across a competing tab and a restart', async () => {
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
