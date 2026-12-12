import { expect, test } from 'bun:test';
import pg from 'pg';
import { ACTIVE_ACCOUNTS } from '../../src/access/grant-subject.ts';
import { readResourceDenialFrontier } from '../../src/access/resource-denial-frontier.ts';
import { mintReadTime } from '../../src/command/command.ts';
import type { AccessClient } from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';
import { checkGrowth } from '../support/growth.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';

const action = 'moderation:read_reports';

async function insertDenial(client: AccessClient, subjectId: string, role: string, operation: string, valid: string) {
  const result = await client.query<{ key: string }>(
    `INSERT INTO access.resource_denial(route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
     VALUES (1,$1,$2,$3,$4,'resource',$5,$6) RETURNING erasure_key::text AS key`,
    [newId(1), subjectId, role, operation, valid, newId(1)],
  );
  return result.rows[0]!.key;
}

test('an exact denial frontier tracks half-open intervals, revisions and source replacement', async () => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const account = { kind: 'account', id: newId(503) } as const;
    const realm = { kind: 'realm', id: newId(504), role: 'member' } as const;
    const now = new Date();
    const start = new Date(now.getTime() + 2_000);
    const end = new Date(now.getTime() + 4_000);
    const at = await mintReadTime(client, () => now);
    const query = { subjects: [account, realm, ACTIVE_ACCOUNTS], action, at };
    const frontier = () => readResourceDenialFrontier(client, query);

    expect(await frontier()).toMatchObject({ validUntil: null });
    const nearer = `(,${new Date(now.getTime() + 1_000).toISOString()})`;
    await insertDenial(client, realm.id, 'owner', action, nearer);
    expect(await frontier()).toMatchObject({ validUntil: null });
    await insertDenial(client, account.id, '', 'moderation:takedown', nearer);
    const beforeMatch = await frontier();
    expect(beforeMatch).toMatchObject({ validUntil: null });

    const key = await insertDenial(
      client,
      realm.id,
      realm.role,
      action,
      `[${start.toISOString()},${end.toISOString()})`,
    );
    const original = await frontier();
    if (!original) throw new Error('Missing matching denial frontier');
    expect(original).toMatchObject({ validUntil: start.getTime() });
    expect(original.epoch).not.toBe(beforeMatch?.epoch);
    expect(await readResourceDenialFrontier(client, { ...query, subjects: [realm, account, account] })).toEqual(
      original,
    );
    await insertDenial(client, newId(505), '', action, nearer);
    expect(await frontier()).toEqual(original);
    expect(await readResourceDenialFrontier(client, { ...query, at: await mintReadTime(client, () => start) })).toEqual(
      {
        epoch: original.epoch,
        validUntil: end.getTime(),
      },
    );
    expect(await readResourceDenialFrontier(client, { ...query, at: await mintReadTime(client, () => end) })).toEqual({
      epoch: original.epoch,
      validUntil: null,
    });

    await client.query('SAVEPOINT before_replacement');
    const deleted = await client.query('DELETE FROM access.resource_denial WHERE route=1 AND erasure_key=$1', [key]);
    expect(deleted.rowCount).toBe(1);
    const erased = await frontier();
    expect(erased).toMatchObject({ validUntil: null });
    expect(erased?.epoch).not.toBe(original?.epoch);
    await client.query('TRUNCATE access.resource_denial');
    const replaced = await frontier();
    expect(replaced).toMatchObject({ validUntil: null });
    expect(replaced?.epoch).not.toBe(erased?.epoch);
    await client.query('ROLLBACK TO SAVEPOINT before_replacement');
    expect(await frontier()).toEqual(original);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
  }
});

test('nearest denial transitions remain bounded as matching denial history grows', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { database } = fixture;
  const subject = { kind: 'account', id: newId(505) } as const;
  const now = new Date('2026-11-21T00:00:00Z');
  const next = new Date('2026-11-22T00:00:00Z');
  const at = await mintReadTime(database.pool, () => now);

  try {
    await insertDenial(database.admin, subject.id, '', action, `(,${next.toISOString()})`);
    const report = await checkGrowth(database, {
      name: 'Native resource denial frontier',
      scales: [64, 256, 1024],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(db, scale, previous) {
        await db.admin.query(
          `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
           SELECT 1,id,$1,$2,'resource',CASE WHEN n%2=0 THEN '(,2000-01-01)'::tstzrange
             ELSE '[2200-01-01,)'::tstzrange END,$3
           FROM unnest($4::uuid[]) WITH ORDINALITY batch(id,n)`,
          [subject.id, action, newId(1), Array.from({ length: scale - previous }, () => newId(1))],
        );
      },
      async operation(db) {
        expect(await readResourceDenialFrontier(db.pool, { subjects: [subject], action, at })).toMatchObject({
          validUntil: next.getTime(),
        });
      },
    });
    expect(report.samples.every((sample) => sample.cost.statements === 1)).toBe(true);
  } finally {
    await fixture.close();
  }
}, 120_000);
