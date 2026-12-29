import { afterAll, expect, test } from 'bun:test';
import { createSubjectIndex, subjectAlias, subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { startSearchIndexing } from '../../src/search/runner.ts';
import { subjectConsumer } from '../../src/search/consumer-name.ts';
import type { IndexedSubject } from '../../src/search/source.ts';
import { createFakeSource } from './support/fake-source.ts';
import { book, createIndexingFixture, emptyListing, eventually } from './support/indexing.ts';

const { pool, admin, search, freshPrefix, append, count, close } = createIndexingFixture();
afterAll(close);

const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
async function checkpoints(consumer: string): Promise<number> {
  const { rows } = await admin.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM core.consumer_checkpoint WHERE consumer = $1',
    [consumer],
  );
  return rows[0]!.count;
}

async function activatedAt(prefix: string, generation: number): Promise<unknown> {
  const index = subjectIndexName(prefix, generation);
  const { body } = await search.request<Record<string, { mappings: { _meta?: { activated_at?: unknown } } }>>(
    'GET',
    `/${index}/_mapping`,
  );
  return body[index]?.mappings._meta?.activated_at;
}

/** Switches the alias to `generation` as a rebuild does, recording `at` unless it is null. */
async function activate(prefix: string, generation: number, at: Date | null = new Date()): Promise<void> {
  const index = subjectIndexName(prefix, generation);
  if (at) await search.request('PUT', `/${index}/_mapping`, { _meta: { activated_at: at.toISOString() } });
  const { active } = await subjectGenerations(search, prefix);
  const alias = subjectAlias(prefix);
  await search.request('POST', '/_aliases', {
    actions: [{ remove: { index: subjectIndexName(prefix, active!), alias } }, { add: { index, alias } }],
  });
}

const generationsOf = async (prefix: string) => (await subjectGenerations(search, prefix)).generations;

/** A deployment with its own prefix and runner, whose `subject` is indexed in generations 1 and 2. */
async function deployment(subject: IndexedSubject, retireAfterMs: number) {
  const prefix = freshPrefix();
  const fake = createFakeSource();
  const runner = await startSearchIndexing({
    pool,
    search,
    source: fake,
    listing: emptyListing,
    prefix,
    intervalMs: 20,
    discoverMs: 50,
    retireAfterMs,
  });
  fake.put(subject);
  await append(subject.id);
  await createSubjectIndex(search, prefix, 2);
  await runner.refresh();
  await eventually(async () => (await count(subjectIndexName(prefix, 2))) === 1);
  await eventually(async () => (await count(subjectIndexName(prefix, 1))) === 1);
  return { prefix, fake, runner };
}

test('an older generation is retired after the grace period with its checkpoints, and the active one keeps indexing', async () => {
  const { prefix, fake, runner } = await deployment(book(500, 1), 300);
  try {
    expect(await activatedAt(prefix, 1)).toMatch(RFC3339);
    expect(await checkpoints(subjectConsumer(prefix, 1))).toBeGreaterThan(0);
    await activate(prefix, 2);
    await eventually(async () => (await generationsOf(prefix)).join() === '2');
    await eventually(async () => (await checkpoints(subjectConsumer(prefix, 1))) === 0);
    expect(await checkpoints(subjectConsumer(prefix, 1))).toBe(0);
    expect(await checkpoints(subjectConsumer(prefix, 2))).toBeGreaterThan(0);
    const later = book(500, 2);
    fake.put(later);
    await append(later.id);
    await eventually(async () => (await count(subjectIndexName(prefix, 2))) === 2);
    await Bun.sleep(300);
    expect(await subjectGenerations(search, prefix)).toEqual({ generations: [2], active: 2 });
    expect(await checkpoints(subjectConsumer(prefix, 1))).toBe(0);
  } finally {
    await runner.stop();
  }
});

test('generations stay while within the grace period, newer than the alias, or while the alias has no activation time', async () => {
  const graced = await deployment(book(510, 1), 60_000);
  try {
    await activate(graced.prefix, 2);
    await createSubjectIndex(search, graced.prefix, 3);
    await graced.runner.refresh();
    await Bun.sleep(300);
    expect(await generationsOf(graced.prefix)).toEqual([1, 2, 3]);
  } finally {
    await graced.runner.stop();
  }
  const untimed = await deployment(book(511, 1), 0);
  try {
    await activate(untimed.prefix, 2, null);
    await Bun.sleep(300);
    expect(await generationsOf(untimed.prefix)).toEqual([1, 2]);
    await search.request('PUT', `/${subjectIndexName(untimed.prefix, 2)}/_mapping`, {
      _meta: { activated_at: new Date().toISOString() },
    });
    await eventually(async () => (await generationsOf(untimed.prefix)).join() === '2');
  } finally {
    await untimed.runner.stop();
  }
});

test('a runner started after the grace period retires at its first discovery', async () => {
  const { prefix, fake, runner } = await deployment(book(520, 1), 60 * 60_000);
  await activate(prefix, 2, new Date(Date.now() - 20 * 60_000));
  await Bun.sleep(200);
  await runner.stop();
  expect(await generationsOf(prefix)).toEqual([1, 2]);
  const restarted = await startSearchIndexing({
    pool,
    search,
    source: fake,
    listing: emptyListing,
    prefix,
    intervalMs: 20,
    discoverMs: 50,
  });
  try {
    await eventually(async () => (await generationsOf(prefix)).join() === '2');
    await eventually(async () => (await checkpoints(subjectConsumer(prefix, 1))) === 0);
    expect(await checkpoints(subjectConsumer(prefix, 1))).toBe(0);
  } finally {
    await restarted.stop();
  }
});
