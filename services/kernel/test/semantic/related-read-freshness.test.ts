import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { prepareEditionSubjectIdentities } from '../../src/content/edition-subject.ts';
import { decodeLocator, encodeLocator } from '../../src/history/contract/index.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { updateSubjectIdentity } from '../../src/semantic/subject.ts';
import { loadRelatedIdentities, readRelated } from '../../src/semantic/related-subject-read.ts';
import identityPoints from '../../src/semantic/read-related-identities.sql';
import { observeSql } from '../content/support/sql-observer.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { deadline, globalResource, identityFixture, release } from './identity-fixture.ts';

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
    const key = randomUUID();
    async function rename(labels = { en: 'Committed label' }, idempotencyKey = key) {
      const authorization = await f.authorization('subject:create');
      return updateSubjectIdentity(db.pool, {
        subject: original,
        labels,
        release,
        actor: f.editor,
        idempotencyKey,
        authorization,
        deadline: deadline(),
      });
    }
    const changed = await rename();
    expect(changed.value).toEqual({ revision: 2 });
    expect(await readRelated(client, [original])).toEqual({ [original]: { labels: { en: 'Committed label' } } });
    expect(await rename()).toMatchObject({ value: changed.value, position: changed.position, replayed: true });
    await expect(rename({ en: 'Different intent' })).rejects.toMatchObject({ name: 'IdempotencyConflictError' });
    await f.real.revoke(globalResource, 'editor', 'subject:create');
    try {
      await expect(rename()).rejects.toThrow('Denied subject:create');
    } finally {
      await f.real.grant(globalResource, 'editor', 'subject:create');
    }

    const recorded = [changed.partition, changed.transactionId];
    const { rows: scopes } = await db.admin.query(
      `SELECT r.command_kind, r.idempotency_key, r.position::text, r.response, b.actor_account_id,
              s.sealed
         FROM core.receipt r
         JOIN editorial.write_basis b USING (partition_no, transaction_id, position)
         JOIN semantic.record_source_set s USING (partition_no, transaction_id)
        WHERE r.partition_no=$1 AND r.transaction_id=$2`,
      recorded,
    );
    expect(scopes).toEqual([
      {
        command_kind: 'subject.update_identity',
        idempotency_key: expect.stringMatching(/^rk1\./),
        position: String(changed.position),
        response: changed.value,
        actor_account_id: f.accounts.editor,
        sealed: true,
      },
    ]);
    const { rows: members } = await db.admin.query(
      `SELECT source_revision FROM semantic.record_source_set_member
       WHERE partition_no=$1 AND transaction_id=$2 AND subject_id=$3 AND field='labels' AND language='en'
       ORDER BY source_revision`,
      [...recorded, original],
    );
    expect(members).toEqual([{ source_revision: 1 }, { source_revision: 2 }]);
    const { rows: copies } = await db.admin.query(
      `SELECT artifact_type, locator, original_position::text FROM core.record_history_source_set_copy
        WHERE partition_no=$1 AND original_transaction=$2`,
      recorded,
    );
    expect(copies.every((copy) => copy.original_position === String(changed.position))).toBe(true);
    const receipts = copies.filter((copy) => copy.artifact_type === 'command-receipt/v1');
    expect(receipts).toHaveLength(1);
    const receipt = decodeLocator('command-receipt/v1', receipts[0]!.locator);
    expect(receipt).toMatchObject({
      commandKindId: 3029,
      principalId: f.accounts.editor,
      partitionNo: changed.partition,
    });
    const { rows: events } = await db.admin.query(
      `SELECT event_seq AS "eventSeq", type, data FROM core.outbox
       WHERE partition_no=$1 AND position=$2 ORDER BY event_seq`,
      [changed.partition, String(changed.position)],
    );
    expect(events.map((event) => event.type)).toContain('com.rezics.subject.revised.v1');
    expect(
      events
        .filter((event) => event.type === 'com.rezics.semantic.links.keys-changed.v1')
        .map((event) => event.data.direction),
    ).toEqual(['holder', 'target']);
    expect(copies).toHaveLength(1 + events.length);
    expect(
      copies
        .filter((copy) => copy.artifact_type === 'outbox-event/v1')
        .map((copy) => Buffer.from(copy.locator).toString('hex'))
        .sort(),
    ).toEqual(
      events
        .map(({ eventSeq }) =>
          Buffer.from(
            encodeLocator({
              artifactType: 'outbox-event/v1',
              partitionNo: changed.partition,
              position: changed.position,
              eventSeq,
            }),
          ).toString('hex'),
        )
        .sort(),
    );
    expect(
      (
        await db.admin.query(
          'SELECT max(revision)::int AS revision FROM semantic.revision WHERE route=$1 AND subject_id=$2',
          [routeOf(original), original],
        )
      ).rows,
    ).toEqual([{ revision: 2 }]);
    await f.hide(original);
    await expect(rename()).rejects.toMatchObject({ name: 'SubjectAccessDeniedError' });
    await f.hide(original, 'restore');
    const trace = observeSql(db.pool);
    const later = await rename({ en: 'Another committed label' }, randomUUID()).finally(() => trace.close());
    expect(
      trace.records.filter(({ statement }) => statement.includes('SELECT semantic.append_record_source_set')),
    ).toHaveLength(2);
    const { rows: revisedMembers } = await db.admin.query(
      `SELECT source_revision FROM semantic.record_source_set_member
       WHERE partition_no=$1 AND transaction_id=$2 AND subject_id=$3 AND field='labels' AND language='en'
       ORDER BY source_revision`,
      [later.partition, later.transactionId, original],
    );
    expect(revisedMembers).toEqual([{ source_revision: 2 }, { source_revision: later.value.revision }]);
    expect(await readRelated(client, [original])).toEqual({
      [original]: { labels: { en: 'Another committed label' } },
    });
    await f.merge(original, survivor);
    expect(await readRelated(client, [original])).toEqual({
      [original]: { redirect: survivor, labels: { en: 'Survivor label' } },
    });
    await f.hide(survivor);
    expect(await readRelated(client, [original])).toEqual({});
  } finally {
    client.release();
  }
});

test('related identities follow fresh redirect and visibility state without returning display labels', async () => {
  const f = await identityFixture(db.pool, db.admin);
  const original = await f.create(0x6e10, 'Original label');
  const survivor = await f.create(0x6e20, 'Survivor label');
  const readIdentity = async (id: string) => (await loadRelatedIdentities(db.pool, [id])).get(id);
  const client = await db.pool.connect();
  const counted = Object.create(client) as PoolClient;
  const query = client.query;
  let statements = 0;
  counted.query = ((...args: unknown[]) => {
    statements++;
    return Reflect.apply(query, client, args);
  }) as PoolClient['query'];
  try {
    const ids = [original, survivor, original, 'not-a-subject'];
    expect([...(await loadRelatedIdentities(counted, ids))]).toEqual([
      [original, { id: original, visibility: 'visible', redirect: null }],
      [survivor, { id: survivor, visibility: 'visible', redirect: null }],
    ]);
    expect(statements).toBe(1);
    expect(await readRelated(counted, ids)).toEqual({
      [original]: { labels: { en: 'Original label' } },
      [survivor]: { labels: { en: 'Survivor label' } },
    });
    expect(statements).toBe(2);
  } finally {
    client.release();
  }
  const route = routeOf(original)!;
  expect(
    await identityPoints.run(db.pool, {
      routes: [route],
      subject_ids: [original],
      partition_nos: [partitionOf(routeOf(survivor)!)],
    }),
  ).toEqual([]);
  const readEdition = await prepareEditionSubjectIdentities({ pool: db.pool, access: f.access }, [original, survivor], {
    actor: f.reader,
    deadline: deadline(),
  });
  const editions = await readEdition();
  expect(editions.get(original)).toMatchObject({ kind: 'available', label: { value: 'Original label' } });
  expect(editions.get(survivor)).toMatchObject({ kind: 'available', label: { value: 'Survivor label' } });

  await f.merge(original, survivor);
  expect((await readIdentity(original))?.redirect).toBe(survivor);
  expect(await readRelated(db.pool, [original])).toEqual({
    [original]: { redirect: survivor, labels: { en: 'Survivor label' } },
  });

  await f.hide(survivor);
  expect((await readIdentity(survivor))?.visibility).toBe('hidden');
  expect(await readRelated(db.pool, [original])).toEqual({});
  const withheld = await readEdition();
  expect(withheld.get(original)).toEqual({ id: original, kind: 'withheld', label: null });
  expect(withheld.get(survivor)).toEqual({ id: survivor, kind: 'withheld', label: null });
});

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
