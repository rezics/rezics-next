import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import { newId } from '../../src/route/route.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { readRelated, readRelatedVisibility } from '../../src/semantic/related-subject-read.ts';
import relatedLabels from '../../src/semantic/read-related.sql';
import relatedVisibility from '../../src/semantic/related-visibility.sql';
import { observeSql } from '../content/support/sql-observer.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { globalResource, identityFixture } from './identity-fixture.ts';
import { handleCall, patchTerms } from './first-public-native.ts';

let db: GrowthDatabase;
beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
  db = await openGrowthDatabase(process.env.DATABASE_URL);
}, 30_000);
afterAll(async () => {
  if (db) await db.close();
});

test('a reused client reads committed label, redirect and visibility changes', async () => {
  const f = await identityFixture(db.pool, db.admin);
  const original = await f.create(0x6e10, 'Original label');
  const survivor = await f.create(0x6e20, 'Survivor label');
  const client = await db.pool.connect();
  try {
    expect(await readRelated(client, [original])).toEqual({ [original]: { labels: { en: 'Original label' } } });
    await f.real.grant(globalResource, 'editor', 'statement:propose');
    const kernel = createKernel({
      pool: db.pool,
      routeKey: new Uint8Array(32).fill(17),
      access: f.real.access,
      writeRate: f.real.writeRate,
    });
    const call = handleCall((request) => kernel.handle(request), (token) => token);
    const bearer = await f.real.bearerFor('editor', ['subject:read', 'statement:propose']);
    await patchTerms(call, bearer, original, '1', { labels: { en: 'Committed label' } });
    expect(await readRelated(client, [original])).toEqual({ [original]: { labels: { en: 'Committed label' } } });
    await f.merge(original, survivor);
    expect(await readRelated(client, [original])).toEqual({
      [original]: { redirect: survivor, labels: { en: 'Survivor label' } },
    });
    await f.hide(survivor);
    expect(await readRelated(client, [original])).toEqual({});
  } finally {
    client.release();
  }
}, 30_000);

test('a failed related-read episode does not poison the next read', async () => {
  const f = await identityFixture(db.pool, db.admin);
  const id = await f.create(0x6e10, 'Recovered label');
  const client = await db.pool.connect();
  const flaky = Object.create(client) as PoolClient;
  let failNext = true;
  const query = client.query.bind(client) as (...args: any[]) => Promise<any>;
  flaky.query = ((...args: any[]) => {
    if (failNext) {
      failNext = false;
      return Promise.reject(new Error('injected related-read failure'));
    }
    return query(...args);
  }) as PoolClient['query'];
  try {
    await expect(readRelated(flaky, [id])).rejects.toThrow('injected related-read failure');
    expect(await readRelated(flaky, [id])).toEqual({ [id]: { labels: { en: 'Recovered label' } } });
  } finally {
    client.release();
  }
});

test('related reads reject batches above 256 ids', async () => {
  await expect(
    readRelated(
      db.pool,
      Array.from({ length: 257 }, () => newId(0x6e10)),
    ),
  ).rejects.toThrow('A related read accepts at most 256 ids');
});

test('related visibility and display each visit sparse routed keys in one statement', async () => {
  const f = await identityFixture(db.pool, db.admin);
  const first = await f.create(0x6e10, 'First title');
  const second = await f.create(0x6e20, 'Second title');
  const ids = [second, newId(0x6e30), first, second];
  const observer = observeSql(db.pool);
  const client = await db.pool.connect();
  try {
    const rows = await readRelatedVisibility(client, ids);
    expect([...rows.keys()].sort()).toEqual([first, second].sort());
    for (const id of [first, second]) expect(rows.get(id)).toEqual({ id, visibility: 'visible', redirect: null });
    expect(await readRelated(client, ids)).toEqual({
      [first]: { labels: { en: 'First title' } },
      [second]: { labels: { en: 'Second title' } },
    });
    expect(observer.records.filter((r) => r.statement === relatedVisibility.sql)).toHaveLength(1);
    expect(observer.records.filter((r) => r.statement === relatedLabels.sql)).toHaveLength(1);
  } finally {
    client.release();
    await observer.close();
  }
});
