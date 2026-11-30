import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { readActionGrantCandidates } from '../../src/access/current-action-grant-candidates.ts';
import { ACTIVE_ACCOUNTS, grantSubject, type GrantSubject } from '../../src/access/grant-subject.ts';
import { mintReadTime } from '../../src/command/command.ts';
import type { AccessClient } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { checkGrowth } from '../support/growth.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';

import { openIsolatedDatabase } from '../support/isolated-database.ts';

let fixture: Awaited<ReturnType<typeof openIsolatedDatabase>>;
let pool: Pool;
beforeAll(async () => {
  fixture = await openIsolatedDatabase();
  pool = new Pool({ connectionString: fixture.url });
  await pool.query('TRUNCATE access.resource_grant CASCADE');
});
afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    await fixture?.close();
  }
});
const action = 'moderation:read_reports';
const account = { kind: 'account', id: newId(0x6700) } as const;
const member = { kind: 'organization', id: newId(0x6701), role: 'member' } as const;

async function install(client: AccessClient, at: Date) {
  for (let step = 0; step < 64; step++) {
    const { rows } = await client.query<{ advanced: boolean }>(
      'SELECT access.advance_current_action_grants($1::timestamptz) AS advanced',
      [at.toISOString()],
    );
    if (!rows[0]?.advanced) return;
  }
  throw new Error('Fixture grant installation exceeded its bound');
}

async function grant(client: AccessClient, subject: GrantSubject, id: string, valid = '(,)') {
  const key = grantSubject(subject)!;
  await client.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_kind,subject_id,subject_role,action,valid,transaction_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [routeOf(id), id, key.kind, key.id, key.role, action, valid, newId(1)],
  );
}

test('a merged action-grant page deduplicates exact source keys and fences changes to later candidates', async () => {
  const time = new Date(Date.now() + 1_000);
  const at = await mintReadTime(pool, () => time);
  const start = new Date(time.getTime() + 30_000);
  const first = newId(1);
  const second = newId(2);
  const third = newId(3);
  const fourth = newId(4);
  await grant(pool, account, first);
  await grant(pool, member, first);
  await grant(pool, member, second);
  await grant(pool, ACTIVE_ACCOUNTS, third);
  await grant(pool, account, fourth, `[${start.toISOString()},)`);
  await install(pool, time);

  const query = { subjects: [account, member, ACTIVE_ACCOUNTS], action, at, after: null, limit: 2 };
  const page = await readActionGrantCandidates(pool, query);
  expect(page).toMatchObject({
    status: 'ready',
    items: [
      { route: 1, resourceId: first },
      { route: 2, resourceId: second },
    ],
    next: [2, second],
    validUntil: start.getTime(),
  });
  if (page.status !== 'ready' || !page.next) throw new Error('Expected a native keyset');
  const after = { ...query, after: page.next };
  const continuation = await readActionGrantCandidates(pool, after);
  expect(continuation).toMatchObject({
    status: 'ready',
    items: [{ route: 3, resourceId: third }],
    next: null,
    epoch: page.epoch,
  });
  expect(await readActionGrantCandidates(pool, { ...after, at: await mintReadTime(pool, () => start) })).toEqual({
    status: 'unavailable',
  });
  await install(pool, start);
  const advanced = await readActionGrantCandidates(pool, { ...after, at: await mintReadTime(pool, () => start) });
  expect(advanced).toMatchObject({
    status: 'ready',
    items: [{ resourceId: third }, { resourceId: fourth }],
    validUntil: null,
  });
  expect(advanced.status === 'ready' && advanced.epoch).not.toBe(page.epoch);
});

test('merged candidate work stays bounded as history and active later candidates grow', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { database } = fixture;
  const time = new Date(Date.now() + 1_000);
  const at = await mintReadTime(database.pool, () => time);
  const subject = { kind: 'account', id: newId(0x6702) } as const;
  const group = { kind: 'realm', id: newId(0x6703), role: 'owner' } as const;
  const first = newId(1);
  try {
    await grant(database.admin, subject, first);
    await grant(database.admin, group, first);
    await install(database.admin, time);
    const report = await checkGrowth(database, {
      name: 'Native merged action grant candidates',
      scales: [64, 256, 1024],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(db, scale, previous) {
        await db.admin.query(
          `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
           SELECT 65535,id,$1,$2,CASE WHEN n%2=0 THEN '(,2000-01-01)'::tstzrange ELSE '(,)'::tstzrange END,$3
           FROM unnest($4::uuid[]) WITH ORDINALITY batch(id,n)`,
          [subject.id, action, newId(1), Array.from({ length: scale - previous }, () => newId(65535))],
        );
      },
      async operation(db) {
        const page = await readActionGrantCandidates(db.pool, {
          subjects: [subject, group],
          action,
          at,
          after: null,
          limit: 1,
        });
        expect(page).toMatchObject({ status: 'ready', items: [{ resourceId: first }], next: [1, first] });
      },
    });
    expect(report.samples.every((sample) => sample.cost.statements === 1)).toBe(true);
  } finally {
    await fixture.close();
  }
}, 120_000);
