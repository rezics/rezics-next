import { afterAll, expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import type { DiscoveryProjection } from '../../src/search/account-discovery.ts';
import type { DiscoveryKey } from '../../src/search/discovery.ts';
import { createDiscoveryIndexer } from '../../src/search/indexer.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the check services');
const pool = createPool(databaseUrl);
afterAll(() => pool.end());

test('credit invalidations project every dependent in its own home before the source checkpoint advances', async () => {
  const partition = 761;
  const consumer = `credit_dependents_${crypto.randomUUID().replaceAll('-', '')}`;
  const creator = newId(partition * 16);
  const release = 'sha256:' + 'a'.repeat(64);
  const work = (home: number): DiscoveryKey => ({
    owner: 'semantic',
    kind: 'schema:Book',
    route: home * 16,
    id: newId(home * 16),
  });
  const first = work(partition + 1);
  const last = work(partition + 2);
  const local = work(partition);
  const linked = Array.from({ length: 32 }, () => work(partition + 1));
  const requests: Array<{ home: number; keys: readonly DiscoveryKey[]; floor: bigint }> = [];
  let fail = true;
  const projection = {
    target: { prefix: 'credit-relay-', generation: 1 },
    async creditDependents(query: { creators: string[] } | { staleRelease: string }) {
      if ('creators' in query) {
        expect(query.creators).toEqual([creator]);
        return [first, last, local, ...linked];
      }
      expect(query.staleRelease).toBe(release);
      return [first, local];
    },
    async project(
      home: number,
      keys: readonly DiscoveryKey[],
      floor: bigint,
      repair?: boolean,
      births?: ReadonlySet<string>,
    ) {
      requests.push({ home, keys, floor });
      expect(keys.every((key) => partitionOf(key.route) === home)).toBe(true);
      if (home === partition) {
        expect(repair).toBe(false);
        expect([...(births ?? [])]).toEqual([creator]);
      } else expect(births).toBeUndefined();
      if (home === partition + 2 && fail) throw new Error('Last dependent pending');
    },
  } as unknown as DiscoveryProjection;
  const relay = createDiscoveryIndexer(pool, projection, consumer);
  const event = await runCommand(pool, { partition }, async () => ({
    value: null,
    events: [
      { type: 'com.rezics.subject.created.v1', subject: creator, data: { id: creator } },
      { type: 'com.rezics.definitions.activated.v1', data: { digest: release, head: 1 } },
    ],
  }));
  try {
    await expect(relay.run(partition)).rejects.toThrow('Last dependent pending');
    const checkpoint = () =>
      pool.query('SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [
        consumer,
        partition,
      ]);
    expect((await checkpoint()).rows).toEqual([{ position: '0' }]);
    fail = false;
    requests.length = 0;
    expect(await relay.run(partition)).toMatchObject({ status: 'read', position: event.position });
    expect(requests).toEqual([
      { home: partition, keys: [local, local], floor: event.position },
      { home: partition + 1, keys: [first, ...linked, first], floor: 0n },
      { home: partition + 2, keys: [last], floor: 0n },
    ]);
    expect((await checkpoint()).rows).toEqual([{ position: String(event.position) }]);
  } finally {
    await pool.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [
      consumer,
      partition,
    ]);
    await pool.query('DELETE FROM core.outbox WHERE partition_no=$1 AND position=$2', [
      partition,
      String(event.position),
    ]);
  }
});
