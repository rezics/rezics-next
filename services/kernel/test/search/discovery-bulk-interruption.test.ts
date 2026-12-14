import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { discoveryDocumentId } from '../../src/search/discovery-documents.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createDiscoveryFixture } from './support/discovery-fixture.ts';

async function recoverAfterGroupedApply(withdraw: boolean) {
  const f = await createDiscoveryFixture(`bulk-interruption-${crypto.randomUUID().slice(0, 8)}-`, 'active');
  const { prefix, index, registry } = f;
  const consumer = `test_${crypto.randomUUID().replaceAll('-', '')}`;
  const applied = Promise.withResolvers<number>();
  const children: Bun.Subprocess[] = [];
  const homes = new Set<number>();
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
        await f.admin.query<{ id: string; attempt: string | null; settled: boolean }>(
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

    const hidden = withdraw ? books[0] : undefined;
    if (hidden) {
      await f.post(`/v1/subjects/${hidden.id}:hide`, { reason: 'Withdraw during interrupted Book publication' });
      const {
        rows: [change],
      } = await f.admin.query<{ position: string }>(
        `SELECT position::text FROM core.outbox WHERE partition_no=$1 AND subject=$2
           AND type='com.rezics.subject.visibility_changed.v1' AND data->>'visibility'='hidden'`,
        [hidden.home, hidden.id],
      );
      if (!change) throw new Error('Missing the original withdrawal');
      expect(BigInt(change.position)).toBeGreaterThan(hidden.through);
      hidden.through = BigInt(change.position);
      expect(await checkpoints()).toEqual(before);
      expect(await copies()).toEqual(pending);
    }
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
    if (hidden) {
      const { rows } = await f.admin.query(
        `SELECT deleted,book_write_attempt,book_withdrawal_command::text AS command
         FROM search.discovery_copy WHERE prefix=$1 AND source_id=$2`,
        [prefix, hidden.id],
      );
      expect(rows).toEqual([{ deleted: true, book_write_attempt: null, command: String(hidden.through) }]);
      const result = await f.search.request<{ hits: { hits: { _version: number; _source: { id: string } }[] } }>(
        'POST',
        `/${index}/_search`,
        { query: { ids: { values: books.map(({ wireId }) => wireId) } }, version: true },
      );
      const evidence = ({ _version, _source }: { _version: number; _source: { id: string } }) => ({
        _version,
        _source,
      });
      expect(result.body.hits.hits.map(evidence)).toEqual([evidence(written[1]!)]);
      return;
    }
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
    await f.close();
  }
}

test(
  'Discovery recovers both original homes after interruption following native grouped apply',
  () => recoverAfterGroupedApply(false),
  120_000,
);

test(
  'Discovery replays a lost grouped reply against a withdrawn Book without replacing its live peer',
  () => recoverAfterGroupedApply(true),
  120_000,
);
