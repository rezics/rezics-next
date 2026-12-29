import { afterAll, expect, test } from 'bun:test';
import { documentActions } from '../../src/search/document.ts';
import { createSubjectIndexer } from '../../src/search/indexer.ts';
import { createSubjectIndex, subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { OpenSearchError, type OpenSearch } from '../../src/search/opensearch.ts';
import { startSearchIndexing } from '../../src/search/runner.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import type { SubjectSource } from '../../src/search/source.ts';
import { createFakeSource } from './support/fake-source.ts';
import { book, createIndexingFixture, emptyListing, eventually } from './support/indexing.ts';

const { pool, admin, search, freshPrefix, append, close } = createIndexingFixture();
afterAll(close);

async function freshIndex(): Promise<string> {
  const prefix = freshPrefix();
  await createSubjectIndex(search, prefix, 1);
  return subjectIndexName(prefix, 1);
}

async function checkpoint(consumer: string, partition: number): Promise<string | null> {
  const { rows } = await admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no = $1 AND consumer = $2',
    [partition, consumer],
  );
  return rows[0]?.position ?? null;
}

async function exists(index: string, subject: string): Promise<boolean> {
  try {
    await search.request('GET', `/${index}/_doc/${subject}`);
    return true;
  } catch (error) {
    if (error instanceof OpenSearchError && error.status === 404) return false;
    throw error;
  }
}

function counted(source: SubjectSource) {
  const reads: string[][] = [];
  const wrapped: SubjectSource = {
    read: (partition, ids) => {
      reads.push([...ids]);
      return source.read(partition, ids);
    },
    count: (partition) => source.count(partition),
  };
  return { reads, source: wrapped };
}

function countingSearch(inner: OpenSearch) {
  const bulks: number[] = [];
  const wrapped = {
    request: ((...args: Parameters<OpenSearch['request']>) => inner.request(...args)) as OpenSearch['request'],
    bulk: ((lines: readonly unknown[], options?: Parameters<OpenSearch['bulk']>[1]) => {
      bulks.push(lines.length);
      return inner.bulk(lines, options);
    }) as OpenSearch['bulk'],
  };
  return { bulks, search: wrapped };
}

test('a batch indexes each named subject once from one snapshot at the partition position', async () => {
  const index = await freshIndex();
  const fake = createFakeSource();
  const a = book(101, 1);
  const b = book(101, 2);
  for (const subject of [a, b, a]) {
    fake.put(subject);
    await append(subject.id);
  }
  const reads = counted(fake);
  const writes = countingSearch(search);
  const relay = createSubjectIndexer({
    pool,
    search: writes.search,
    source: reads.source,
    listing: emptyListing,
    index,
    consumer: 'search_one',
  });
  expect(relay.consumer).toBe('search_one');
  expect(await relay.run(101)).toMatchObject({ status: 'read', envelopes: 3 });
  expect(reads.reads).toEqual([[a.id, b.id]]);
  expect(writes.bulks).toEqual([4]);
  const snapshot = await fake.read(101, [a.id]);
  const stored = await search.request<{ _version: number; _source: unknown }>('GET', `/${index}/_doc/${a.id}`);
  expect(stored.body._version).toBe(Number(snapshot.position));
  expect(stored.body._source).toEqual({
    ...(documentActions(snapshot, [a.id], new Map())[0] as { document: Record<string, unknown> }).document,
    name_sort: 'book 1',
  });
  expect(await checkpoint('search_one', 101)).toBe('3');
  expect(await relay.run(101)).toMatchObject({ status: 'read', envelopes: 0 });
  expect(reads.reads).toHaveLength(1);
});

test('a later takedown deletes the document and replays are harmless', async () => {
  const index = await freshIndex();
  const fake = createFakeSource();
  const a = book(102, 1);
  fake.put(a);
  await append(a.id);
  const relay = createSubjectIndexer({
    pool,
    search,
    source: fake,
    listing: emptyListing,
    index,
    consumer: 'search_two',
  });
  await relay.run(102);
  expect(await exists(index, a.id)).toBe(true);
  fake.put({ ...a, visibility: 'taken_down', securityRevision: 2 });
  await append(a.id);
  expect(await relay.run(102)).toMatchObject({ status: 'read', envelopes: 1 });
  expect(await exists(index, a.id)).toBe(false);
  await admin.query(
    "UPDATE core.consumer_checkpoint SET position = 0, epoch = NULL WHERE consumer = 'search_two' AND partition_no = 102",
  );
  expect(await relay.run(102)).toMatchObject({ status: 'read', envelopes: 2 });
  expect(await exists(index, a.id)).toBe(false);
  fake.put({ ...a, securityRevision: 3 });
  await append(a.id);
  await relay.run(102);
  expect(await exists(index, a.id)).toBe(true);
});

test('write and read failures leave the checkpoint where it was', async () => {
  const index = await freshIndex();
  const fake = createFakeSource();
  const a = book(103, 1);
  fake.put(a);
  await append(a.id);
  const relay = createSubjectIndexer({
    pool,
    search,
    source: fake,
    listing: emptyListing,
    index,
    consumer: 'search_three',
  });
  await search.request('POST', `/${index}/_close`);
  await expect(relay.run(103)).rejects.toThrow();
  expect(await checkpoint('search_three', 103)).toBe('0');
  await search.request('POST', `/${index}/_open`);
  const failing: SubjectSource = {
    read: () => Promise.reject(new Error('partition unavailable')),
    count: (partition) => fake.count(partition),
  };
  const broken = createSubjectIndexer({
    pool,
    search,
    source: failing,
    listing: emptyListing,
    index,
    consumer: 'search_three',
  });
  await expect(broken.run(103)).rejects.toThrow('partition unavailable');
  expect(await checkpoint('search_three', 103)).toBe('0');
  expect(await relay.run(103)).toMatchObject({ status: 'read', envelopes: 1 });
  expect(await checkpoint('search_three', 103)).toBe('1');
  expect(await exists(index, a.id)).toBe(true);
});

test('subjects named from another partition are skipped', async () => {
  const index = await freshIndex();
  const fake = createFakeSource();
  const foreign = book(105, 1);
  fake.put(foreign);
  await append(foreign.id, 104);
  const reads = counted(fake);
  const writes = countingSearch(search);
  const relay = createSubjectIndexer({
    pool,
    search: writes.search,
    source: reads.source,
    listing: emptyListing,
    index,
    consumer: 'search_four',
  });
  expect(await relay.run(104)).toMatchObject({ status: 'read', envelopes: 1 });
  expect(reads.reads).toEqual([]);
  expect(writes.bulks).toEqual([]);
  expect(await checkpoint('search_four', 104)).toBe('1');
  expect(await exists(index, foreign.id)).toBe(false);
});

test('cost per batch is one snapshot read and one bulk request at every batch size', async () => {
  const index = await freshIndex();
  for (const [partition, size] of [
    [106, 1],
    [107, 8],
    [108, 64],
  ] as const) {
    const fake = createFakeSource();
    for (let n = 1; n <= size; n += 1) {
      const entry = book(partition, n);
      fake.put(entry);
      await append(entry.id);
    }
    const reads = counted(fake);
    const writes = countingSearch(search);
    const relay = createSubjectIndexer({
      pool,
      search: writes.search,
      source: reads.source,
      listing: emptyListing,
      index,
      consumer: 'search_cost',
    });
    expect(await relay.run(partition)).toMatchObject({ status: 'read', envelopes: size });
    expect({ size, reads: reads.reads.length, bulks: writes.bulks }).toEqual({ size, reads: 1, bulks: [2 * size] });
  }
});

test('the runner creates the first generation, feeds every generation and follows pause and new generations', async () => {
  const prefix = freshPrefix();
  const fake = createFakeSource();
  const runner = await startSearchIndexing({
    pool,
    search,
    source: {
      ...fake,
      async read(partition, ids) {
        // Native writer enrollments also advance the partition beyond fixture edits.
        const { rows } = await admin.query<{ position: string }>(
          'SELECT position::text FROM core.partition WHERE partition_no = $1',
          [partition],
        );
        return { ...(await fake.read(partition, ids)), position: BigInt(rows[0]!.position) };
      },
    },
    listing: emptyListing,
    prefix,
    intervalMs: 20,
    discoverMs: 50,
  });
  try {
    await runner.refresh();
    expect(await subjectGenerations(search, prefix)).toEqual({ generations: [1], active: 1 });
    expect(subjectConsumer('rezics-', 1)).toBe('search_rezics_subjects_g1');
    expect(subjectConsumer(`${'a'.repeat(48)}`, 1)).toBe('search_h2d274556d1f056b8540af32fd12554d7s_g1');
    const a = book(110, 1);
    fake.put(a);
    const first = await append(a.id);
    await eventually(() => exists(subjectIndexName(prefix, 1), a.id));
    await createSubjectIndex(search, prefix, 2);
    await runner.refresh();
    await eventually(() => exists(subjectIndexName(prefix, 2), a.id));
    await eventually(async () => BigInt((await checkpoint(subjectConsumer(prefix, 2), 110)) ?? 0) >= first);
    await runner.pause();
    const b = book(110, 2);
    fake.put(b);
    await append(b.id);
    await Bun.sleep(300);
    expect(await exists(subjectIndexName(prefix, 1), b.id)).toBe(false);
    runner.resume();
    await eventually(() => exists(subjectIndexName(prefix, 1), b.id));
    await eventually(() => exists(subjectIndexName(prefix, 2), b.id));
  } finally {
    await runner.stop();
  }
});
