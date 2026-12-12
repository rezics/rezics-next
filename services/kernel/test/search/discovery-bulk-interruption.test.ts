import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { nativeDiscoveryRegistry } from '../../src/search/account-discovery.ts';
import { discoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { allocateDiscovery, discoveryGenerations } from '../../src/search/generations.ts';
import { createDiscoveryIndex, discoveryIndexName, discoveryIndexUuid } from '../../src/search/indices.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createCoverageFixture } from './coverage-fixture.ts';

test('Discovery recovers both original homes after interruption following native grouped apply', async () => {
  const f = await createCoverageFixture();
  const prefix = `bulk-interruption-${crypto.randomUUID().slice(0, 8)}-`;
  const index = discoveryIndexName(prefix, 1);
  const consumer = `test_${crypto.randomUUID().replaceAll('-', '')}`;
  const applied = Promise.withResolvers<number>();
  const children: Bun.Subprocess[] = [];
  const homes = new Set<number>();
  let allocated = false;
  const worker = fileURLToPath(new URL('./support/discovery-bulk-interruption-worker.ts', import.meta.url));
  const start = (mode: 'interrupt' | 'recover') => {
    const child = Bun.spawn([process.execPath, worker, mode, prefix, consumer, ...Array.from(homes, String)], {
      stdout: 'ignore',
      stderr: 'inherit',
      ipc(message: { applied: number }) {
        applied.resolve(message.applied);
      },
    });
    children.push(child);
    return child;
  };
  try {
    const registry = await nativeDiscoveryRegistry(f.pool, f.routeKey, f.source);
    await allocateDiscovery(f.pool, prefix, registry);
    const [target] = await discoveryGenerations(f.pool, prefix);
    if (!target) throw new Error('Missing Discovery generation');
    await createDiscoveryIndex(f.search, prefix, 1, target.incarnation);
    allocated = true;
    await f.search.request('PUT', `/${index}/_settings`, {
      index: { auto_expand_replicas: false, number_of_replicas: 0 },
    });
    const uuid = await discoveryIndexUuid(f.search, index);
    await f.pool.query("UPDATE search.discovery_generation SET index_uuid=$2,state='active' WHERE prefix=$1", [
      prefix,
      uuid,
    ]);
    const books: { id: string; home: number; receipt: string; before: bigint; through: bigint; wireId: string }[] = [];
    for (let i = 0; i < 2; i++) {
      let receipt: string;
      let home: number;
      do {
        receipt = crypto.randomUUID();
        home = partitionOf(subjectTarget(f.routeKey, f.accountId, receipt).route);
      } while (homes.has(home));
      homes.add(home);
      const {
        subject: { id },
      } = await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: receipt } }, receipt);
      const route = routeOf(id)!;
      expect(partitionOf(route)).toBe(home);
      const {
        rows: [birth],
      } = await f.admin.query<{ position: string; epoch: number }>(
        `SELECT position::text,epoch FROM core.outbox WHERE partition_no=$1 AND subject=$2
         AND type='com.rezics.subject.created.v1'`,
        [home, id],
      );
      if (!birth) throw new Error('Missing the original durable birth');
      const before = BigInt(birth.position) - 1n;
      await f.admin.query(
        'INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position) VALUES($1,$2,$3,$4)',
        [home, consumer, before === 0n ? null : birth.epoch, String(before)],
      );
      books.push({
        home,
        id,
        receipt,
        before,
        through: BigInt(birth.position),
        wireId: discoveryDocumentId(registry, {
          owner: 'semantic',
          kind: 'schema:Book',
          route,
          id,
        }),
      });
    }
    const checkpoints = async () => {
      const { rows } = await f.admin.query<{ partition_no: number; position: string }>(
        'SELECT partition_no,position::text FROM core.consumer_checkpoint WHERE consumer=$1',
        [consumer],
      );
      const positions = new Map(rows.map(({ partition_no, position }) => [partition_no, BigInt(position)]));
      return books.map(({ home }) => positions.get(home));
    };
    const copies = async () =>
      (
        await f.admin.query<{ id: string; attempt: string; settled: boolean }>(
          'SELECT source_id::text AS id,book_write_attempt::text AS attempt,settled FROM search.discovery_copy WHERE prefix=$1 ORDER BY source_id',
          [prefix],
        )
      ).rows;
    const documents = async () =>
      Promise.all(
        books.map(async ({ wireId }) => {
          const response = await f.search.request<{ _version: number; _source: { id: string } }>(
            'GET',
            `/${index}/_doc/${encodeURIComponent(wireId)}`,
          );
          return response.body;
        }),
      );

    const original = start('interrupt');
    const count = await Promise.race([
      applied.promise,
      original.exited.then((code) => {
        throw new Error(`Discovery worker exited before the held reply (${code})`);
      }),
    ]);
    expect(count).toBe(2);
    const before = books.map((book) => book.before);
    expect(await checkpoints()).toEqual(before);
    const pending = await copies();
    expect(pending.map(({ id }) => id).sort()).toEqual(books.map(({ id }) => id).sort());
    expect(pending.every(({ attempt, settled }) => attempt && !settled)).toBe(true);
    const written = await documents();
    expect(written.map(({ _source }) => _source.id)).toEqual(books.map(({ id }) => id));

    original.kill('SIGKILL');
    await original.exited;
    expect(original.signalCode).toBe('SIGKILL');
    expect(await checkpoints()).toEqual(before);
    expect(await copies()).toEqual(pending);

    const replacement = start('recover');
    expect(replacement.pid).not.toBe(original.pid);
    expect(await replacement.exited).toBe(0);
    expect((await checkpoints()).map((point, i) => point !== undefined && point >= books[i]!.through)).toEqual([
      true,
      true,
    ]);
    expect((await copies()).map(({ id, settled }) => ({ id, settled }))).toEqual(
      pending.map(({ id }) => ({ id, settled: true })),
    );
    expect(await documents()).toEqual(written);
    for (const { id, receipt } of books)
      expect((await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: receipt } }, receipt)).subject.id).toBe(
        id,
      );
  } finally {
    for (const child of children) {
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
      await child.exited;
    }
    try {
      if (allocated) await f.search.request('DELETE', `/${index}`);
    } finally {
      await f.close();
    }
  }
}, 120_000);
