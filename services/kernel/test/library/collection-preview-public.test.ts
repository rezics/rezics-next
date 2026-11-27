import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readCurrentSubjectSummaries } from '../../src/semantic/current-subject-summaries.ts';
import { profileEntryRouteKey } from './support/profile-entry-fixture.ts';
import { observeRetentionQueries } from './entry-retention-worker-runtime.ts';
import {
  createCollectionPreviewFixture,
  expectReadyPreview,
  type CollectionPreviewFixture,
} from './support/collection-preview-fixture.ts';

let f: CollectionPreviewFixture;
beforeAll(async () => {
  f = await createCollectionPreviewFixture();
}, 120_000);
afterAll(async () => {
  await f?.close();
});

test('anonymous preview uses current public disclosure without writes or curator authority', async () => {
  const collection = await f.collection('public');
  const privateParent = await f.collection();
  const hidden = await f.createSubject('game', 'Hidden anonymous original');
  const visible = await f.createSubject('game', 'Visible anonymous original');
  await f.populate(collection.id, [hidden, visible]);
  await f.populate(privateParent.id, [visible]);
  await f.hide(hidden);
  const statements: string[] = [];
  let reading = false;
  await observeRetentionQueries(f.pool, ({ sql }) => {
    if (reading) statements.push(sql);
  });
  reading = true;
  let page: Awaited<ReturnType<typeof f.page>>;
  try {
    page = await f.page('anonymous');
  } finally {
    reading = false;
  }
  expectReadyPreview(
    page.collections.find((row) => row.id === collection.id),
    [visible],
  );
  expect(page.collections.some((row) => row.id === privateParent.id)).toBe(false);
  expect(JSON.stringify(page)).not.toContain(hidden);
  expect(JSON.stringify(page)).not.toContain('Private occurrence annotation');
  expect(statements.some((sql) => /\b(?:INSERT\s+INTO|UPDATE\s+(?:ONLY\s+)?\w+\.|DELETE\s+FROM)\b/i.test(sql))).toBe(
    false,
  );
  expect(statements.some((sql) => /\bcore\.(?:receipt|operational)|\bdbos\./i.test(sql))).toBe(false);
  await f.hide(visible);
  expectReadyPreview(
    (await f.page('anonymous')).collections.find((row) => row.id === collection.id),
    [],
  );
}, 120_000);

test('anonymous exhausted raw allowance is pending without a partial preview or retained preparation', async () => {
  const collection = await f.collection('public');
  const visible = await f.createSubject('game', 'First repeated preview member');
  const beyond = await f.createSubject('game', 'Beyond anonymous raw allowance');
  await f.populate(collection.id, [...Array<string>(100).fill(visible), beyond]);
  const rows: number[] = [];
  let reading = false;
  await observeRetentionQueries(f.pool, ({ sql, result }) => {
    if (reading && /\blibrary\.collection_member\b/i.test(sql)) rows.push(result.rows.length);
  });
  reading = true;
  let page: Awaited<ReturnType<typeof f.page>>;
  try {
    page = await f.page('anonymous');
  } finally {
    reading = false;
  }
  const row = page.collections.find((candidate) => candidate.id === collection.id)!;
  expect(row.previewStatus).toBe('pending');
  expect(row.previewMembers).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows.reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(100);
  expect(JSON.stringify(row)).not.toContain(beyond);
}, 120_000);

test('same-owner pending list preview remains read-only and does not reserve Members preparation', async () => {
  const collection = await f.collection();
  const visible = await f.createSubject('game', 'First repeated owner preview member');
  const beyond = await f.createSubject('game', 'Beyond owner preview allowance');
  await f.populate(collection.id, [...Array<string>(100).fill(visible), beyond]);
  const statements: string[] = [];
  let reading = false;
  await observeRetentionQueries(f.pool, ({ sql }) => {
    if (reading) statements.push(sql);
  });
  reading = true;
  let page: Awaited<ReturnType<typeof f.page>>;
  try {
    page = await f.page();
  } finally {
    reading = false;
  }
  const row = page.collections.find((candidate) => candidate.id === collection.id)!;
  expect(row.previewStatus).toBe('pending');
  expect(row.previewMembers).toEqual([]);
  expect(JSON.stringify(row)).not.toContain(beyond);
  expect(statements.some((sql) => /\b(?:INSERT\s+INTO|UPDATE\s+(?:ONLY\s+)?\w+\.|DELETE\s+FROM)\b/i.test(sql))).toBe(
    false,
  );
  expect(statements.some((sql) => /\bcore\.(?:receipt|operational)|\bdbos\./i.test(sql))).toBe(false);
  expect(statements.some((sql) => /library\.members_preparation/i.test(sql))).toBe(false);
}, 120_000);

test('deleted and duplicate raw originals consume the preview prefix before current display', async () => {
  const collection = await f.collection('public');
  const subject = await f.createSubject('game', 'Repeated original beside a tombstone');
  const deleted = await f.append(collection.id, subject);
  await f.populate(collection.id, Array<string>(99).fill(subject));
  const current = await f.send(f.previewOwner.bearer, 'GET', `/v1/collections/${collection.id}`);
  const revision = ((await current.json()) as { collection: { revision: number } }).collection.revision;
  expect(
    (
      await f.send(
        f.previewOwner.bearer,
        'DELETE',
        `/v1/collections/${collection.id}/members/${deleted}?revision=${revision}`,
      )
    ).status,
  ).toBe(204);
  let reading = true;
  const raw: { deletionId: string | null }[] = [];
  await observeRetentionQueries(f.pool, ({ sql, result }) => {
    if (reading && sql.includes('WITH ORDINALITY AS requested')) raw.push(...result.rows);
  });
  const page = await f.page('anonymous', '&view=FULL&preview=3&limit=1').finally(() => {
    reading = false;
  });
  const row = page.collections[0]!;
  expect(row.id).toBe(collection.id);
  expect(row.previewStatus).toBe('pending');
  expect(row.previewMembers).toEqual([]);
  expect(raw).toHaveLength(100);
  expect(raw.filter((original) => original.deletionId !== null)).toHaveLength(1);
  const second = await f.createSubject('game', 'Second disclosed member');
  const third = await f.createSubject('game', 'Third disclosed member');
  await f.append(collection.id, second);
  await f.append(collection.id, third);
  expectReadyPreview((await f.page('anonymous', '&view=FULL&preview=3&limit=1')).collections[0], [
    third,
    second,
    subject,
  ]);
}, 120_000);

test('a changed native source during summary projection returns typed unavailable', async () => {
  const collection = await f.collection('public');
  const subject = await f.createSubject('game', 'Preview source changes during projection');
  await f.populate(collection.id, [subject]);
  let reading = false;
  let changed = false;
  const readingSubject = Promise.withResolvers<void>();
  // The concurrent HTTP writer has its own request and pool checkout.
  const write = readingSubject.promise.then(() => f.append(collection.id, subject));
  await observeRetentionQueries(f.pool, async ({ sql }) => {
    if (!reading || changed || !/\bsemantic\.subject\b/i.test(sql)) return;
    changed = true;
    readingSubject.resolve();
    await write;
  });
  reading = true;
  let response: Response;
  try {
    response = await f.list('anonymous');
  } finally {
    reading = false;
  }
  expect(changed).toBe(true);
  expect(response.status).toBe(503);
  expect((await response.json()).code).toBe('dependency_unavailable');
}, 120_000);

test('current display reads a sparse original-key page in bounded state batches and rechecks disclosure', async () => {
  const visible = await f.createSubject('game', 'Sparse visible member');
  const hidden = await f.createSubject('game', 'Sparse hidden member');
  await f.hide(hidden);
  const missing = Array.from({ length: 98 }, (_, n) => {
    const route = (n * 16).toString(16).padStart(4, '0');
    return `00000000-0000-7000-8000-${route}00000000`;
  });
  const ids = [visible, ...missing, hidden];
  let observing = true;
  let stateReads = 0;
  await observeRetentionQueries(f.pool, ({ sql }) => {
    if (observing && sql.includes('FROM semantic.revision') && sql.includes('AS "securityRevision"')) stateReads++;
  });
  const current = await readCurrentSubjectSummaries(
    {
      pool: f.pool,
      access: f.access,
      actor: { kind: 'anonymous' },
      routeKey: profileEntryRouteKey(f.workerEnv),
      deadline: Date.now() + 30_000,
    },
    ids,
  );
  await current.verify();
  observing = false;
  expect([...current.summaries.keys()]).toEqual(ids);
  expect(current.summaries.get(visible)?.id).toBe(visible);
  expect([...current.summaries.values()].filter(Boolean)).toHaveLength(1);
  expect(stateReads).toBe(3);
  await f.hide(visible);
  await expect(current.verify()).rejects.toThrow();
}, 120_000);
