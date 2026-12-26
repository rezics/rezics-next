import { afterAll, expect, test } from 'bun:test';
import { runCommand, type CommandEvent } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import type { ProjectionTrace } from '../../src/events/log.ts';
import { withRelayTransportParking } from '../../src/events/relay-transport.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { DiscoveryProjection } from '../../src/search/account-discovery.ts';
import { CreditDependentRun } from '../../src/search/credit-dependent-run.ts';
import { discoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import type { DiscoveryKey } from '../../src/search/discovery.ts';
import { searchIdentityWriterChanged } from '../../src/search/identity-epoch-participant-events.ts';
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
  let readingWithoutGrant = false;
  let finishReverse: (() => void) | undefined;
  let fail = true;
  const projection = {
    target: { prefix: 'credit-relay-', generation: 1 },
    async creditDependents(query: { creators: string[] } | { staleRelease: string }) {
      if ('creators' in query) {
        expect(readingWithoutGrant).toBe(false);
        expect(query.creators).toEqual([creator]);
        await new Promise<void>((resolve) => (finishReverse = resolve));
        return [first, last, local, ...linked];
      }
      expect(readingWithoutGrant).toBe(false);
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
      expect(readingWithoutGrant).toBe(false);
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
  const run = () =>
    withRelayTransportParking(
      pool,
      async (read) => {
        expect(readingWithoutGrant).toBe(false);
        readingWithoutGrant = true;
        try {
          expect(finishReverse).toBeDefined();
          finishReverse?.();
          return await read();
        } finally {
          readingWithoutGrant = false;
        }
      },
      () => relay.run(partition),
    );
  const event = await runCommand(pool, { maintenance: true, partition }, async () => ({
    value: null,
    events: [
      { type: 'com.rezics.subject.created.v1', subject: creator, data: { id: creator } },
      { type: 'com.rezics.definitions.activated.v1', data: { digest: release, head: 1 } },
    ],
  }));
  try {
    await expect(run()).rejects.toThrow('Last dependent pending');
    const checkpoint = () =>
      pool.query('SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [
        consumer,
        partition,
      ]);
    expect((await checkpoint()).rows).toEqual([{ position: '0' }]);
    fail = false;
    requests.length = 0;
    expect(await run()).toMatchObject({ status: 'read', position: event.position });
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

test('a failed foreign batch keeps the origin pending and replay uses only the new reverse walk', async () => {
  const partition = 764;
  const consumer = `credit_walk_${crypto.randomUUID().replaceAll('-', '')}`;
  const unavailable = async (): Promise<never> => {
    throw new Error('Unexpected source read');
  };
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: { read: unavailable, count: unavailable },
      hydrate: unavailable,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: { read: unavailable, count: unavailable, page: unavailable },
      hydrate: unavailable,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  const keys = (home: number, length: number): DiscoveryKey[] =>
    Array.from({ length }, () => newId(home * 16))
      .sort()
      .map((id): DiscoveryKey => ({ owner: 'semantic', kind: 'schema:Book', id, route: home * 16 }));
  const local = keys(partition, 257);
  const foreign = keys(partition + 1, 513);
  const calls: Array<[number, readonly DiscoveryKey[], bigint]> = [];
  let scans = 0;
  let fail = true;
  const projection = {
    target: { prefix: 'credit-walk-', generation: 1 },
    async creditDependents() {
      scans++;
      const run = new CreditDependentRun(registry);
      const current = fail ? [...local, ...foreign] : [...local.slice(1), ...foreign.slice(1)];
      for (const key of current.sort((a, b) => (a.id < b.id ? -1 : 1)))
        run.append(key, [discoveryDocumentId(registry, key)]);
      return run;
    },
    async project(home: number, group: readonly DiscoveryKey[], floor: bigint) {
      calls.push([home, group, floor]);
      if (fail && home !== partition) throw new Error('Foreign batch unavailable');
    },
  } as unknown as DiscoveryProjection;
  const relay = createDiscoveryIndexer(pool, projection, consumer);
  const release = 'sha256:' + 'c'.repeat(64);
  const event = await runCommand(pool, { maintenance: true, partition }, async () => ({
    value: null,
    events: [{ type: 'com.rezics.definitions.activated.v1', data: { digest: release, head: 1 } }],
  }));
  const checkpoint = async () =>
    (
      await pool.query('SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [
        consumer,
        partition,
      ])
    ).rows;
  try {
    await expect(relay.run(partition)).rejects.toThrow('Foreign batch unavailable');
    expect(await checkpoint()).toEqual([{ position: '0' }]);
    expect(calls).toEqual([
      [partition, local.slice(0, 256), event.position],
      [partition, local.slice(256), event.position],
      [partition + 1, foreign.slice(0, 256), 0n],
    ]);
    calls.length = 0;
    fail = false;
    expect(await relay.run(partition)).toMatchObject({ status: 'read', position: event.position });
    expect(scans).toBe(2);
    expect(calls).toEqual([
      [partition, local.slice(1), event.position],
      [partition + 1, foreign.slice(1, 257), 0n],
      [partition + 1, foreign.slice(257), 0n],
    ]);
    expect(await checkpoint()).toEqual([{ position: String(event.position) }]);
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

test('Discovery checkpoints writer, inverse and Page receipts without reapplying their source', async () => {
  const partition = 763;
  const consumer = `discovery_writer_notice_${crypto.randomUUID().replaceAll('-', '')}`;
  const release = 'sha256:' + 'b'.repeat(64);
  const positions: bigint[] = [];
  const staleReleases: string[] = [];
  const projected: bigint[] = [];
  let appendAfterCapture: (() => Promise<void>) | undefined;
  const projection = {
    target: { prefix: 'writer-notice-', generation: 1 },
    async creditDependents({ staleRelease }: { staleRelease: string }) {
      staleReleases.push(staleRelease);
      const later = appendAfterCapture;
      appendAfterCapture = undefined;
      await later?.();
      return [];
    },
    async project(_home: number, _keys: readonly DiscoveryKey[], through: bigint) {
      projected.push(through);
    },
  } as unknown as DiscoveryProjection;
  const relay = createDiscoveryIndexer(pool, projection, consumer);
  const append = async (events: CommandEvent[]) => {
    const result = await runCommand(pool, { maintenance: true, partition }, async () => ({ value: null, events }));
    positions.push(result.position);
    return result.position;
  };
  const trace: ProjectionTrace[] = [];
  try {
    await append(searchIdentityWriterChanged());
    await append([{ type: 'com.rezics.semantic.links.projected.v1', data: { subjects: [newId(partition * 16)] } }]);
    const idle = await append([
      { type: 'com.rezics.semantic.subject_page.work_committed.v1', data: { partition, kind: 'delivery' } },
    ]);
    expect(await relay.run(partition, (edge) => trace.push(edge))).toMatchObject({ status: 'read', position: idle });
    expect(trace.map(({ phase }) => phase)).toEqual(['read', 'read_complete']);
    expect(trace[1]).toMatchObject({ fastCheckpointCommitted: true });
    expect(projected).toEqual([]);

    const effect = { type: 'com.rezics.definitions.activated.v1', data: { digest: release, head: 1 } };
    const mixed = await append([
      ...searchIdentityWriterChanged(),
      { type: 'com.rezics.semantic.subject_page.work_committed.v1', data: { partition, kind: 'delivery' } },
      effect,
    ]);
    let covered: bigint | undefined;
    let nextEffect: bigint | undefined;
    appendAfterCapture = async () => {
      covered = await append(searchIdentityWriterChanged());
      nextEffect = await append([...searchIdentityWriterChanged(), effect]);
    };
    trace.length = 0;
    const result = await relay.run(partition, (edge) => trace.push(edge));
    expect(covered).toBeDefined();
    expect(nextEffect).toBeDefined();
    expect(result).toMatchObject({ status: 'read', position: covered, envelopes: 2 });
    expect(trace.at(-1)).toMatchObject({ phase: 'checkpoint_advanced', committedThrough: String(covered) });
    expect(staleReleases).toEqual([release]);
    expect(projected).toEqual([mixed]);
    expect(await relay.run(partition)).toMatchObject({ status: 'read', position: nextEffect, envelopes: 1 });
    expect(staleReleases).toEqual([release, release]);
    expect(projected).toEqual([mixed, nextEffect!]);
  } finally {
    await pool.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [
      consumer,
      partition,
    ]);
    await pool.query('DELETE FROM core.outbox WHERE partition_no=$1 AND position=ANY($2::bigint[])', [
      partition,
      positions,
    ]);
  }
});
