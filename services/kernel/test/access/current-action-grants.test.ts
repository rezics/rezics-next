import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { readCurrentActionGrantPage } from '../../src/access/current-action-grants.ts';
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
  await pool.query('UPDATE access.current_action_grant_install SET complete=false WHERE singleton');
});
afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    await fixture?.close();
  }
});
const action = 'moderation:read_reports';
const unavailable = { status: 'unavailable' } as const;

async function insertGrant(
  client: AccessClient,
  subject: GrantSubject,
  resource: string,
  valid: string,
  name = action,
) {
  const key = grantSubject(subject)!;
  const result = await client.query<{ key: string }>(
    `INSERT INTO access.resource_grant(route,resource_id,subject_kind,subject_id,subject_role,action,valid,transaction_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING erasure_key::text AS key`,
    [routeOf(resource), resource, key.kind, key.id, key.role, name, valid, newId(routeOf(resource)!)],
  );
  return result.rows[0]!.key;
}

async function advance(instant: string, client: AccessClient = pool) {
  const result = await client.query<{ advanced: boolean }>(
    'SELECT access.advance_current_action_grants($1::timestamptz) AS advanced',
    [instant],
  );
  return result.rows[0]!.advanced;
}

async function completeInstallation(instant: string, client: AccessClient = pool) {
  for (let step = 0; step < 100; step++) {
    if (!(await advance(instant, client))) return;
  }
  throw new Error('Fixture has too many pending action grant intervals');
}

test('native action grant candidates bind exact scope, writer version and scheduled half-open intervals', async () => {
  const now = Date.now() + 60_000;
  const start = new Date(now + 1_000);
  const end = new Date(now + 2_000);
  const before = await mintReadTime(pool, () => new Date(now));
  const atStart = await mintReadTime(pool, () => start);
  const atEnd = await mintReadTime(pool, () => end);
  const account = { kind: 'account', id: newId(0x4567) } as const;
  const organization = { kind: 'organization', id: newId(0x4568), role: 'member' } as const;
  const other = { kind: 'account', id: newId(0x4569) } as const;
  const first = newId(0x1000);
  const closing = newId(0x1001);
  const starting = newId(0x1002);
  const selected = { subject: account, action, at: before, after: null, limit: 1 };

  expect(await readCurrentActionGrantPage(pool, selected)).toEqual(unavailable);
  // Register live writes while installation is incomplete. Insert the later interval first so maintenance processes its
  // start before the other end at the same instant. The reader must remain closed between those two transactions.
  const startingKey = await insertGrant(pool, account, starting, `[${start.toISOString()},${end.toISOString()})`);
  const closingKey = await insertGrant(pool, account, closing, `(,${start.toISOString()})`);
  const firstKey = await insertGrant(pool, account, first, '(,)');
  await insertGrant(pool, account, newId(0x0001), '(,)', 'access:grant');
  await insertGrant(pool, organization, closing, '(,)');
  await insertGrant(pool, ACTIVE_ACCOUNTS, starting, '(,)');
  expect(await readCurrentActionGrantPage(pool, selected)).toEqual(unavailable);
  await completeInstallation(new Date(now).toISOString());
  const initial = await readCurrentActionGrantPage(pool, selected);
  expect(initial.status).toBe('ready');
  if (initial.status !== 'ready' || !initial.after) throw new Error('Expected native continuation');
  expect(initial.items).toEqual([{ route: 0x1000, resourceId: first, intervalKey: firstKey }]);
  expect(new Date(initial.frontier.validUntil!).toISOString()).toBe(start.toISOString());

  expect(await readCurrentActionGrantPage(pool, { ...selected, after: initial.after })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: closing, intervalKey: closingKey }],
    after: null,
  });
  expect(await readCurrentActionGrantPage(pool, { ...selected, action: 'access:grant', after: initial.after })).toEqual(
    unavailable,
  );
  expect(await readCurrentActionGrantPage(pool, { ...selected, subject: other, after: initial.after })).toEqual(
    unavailable,
  );
  await expect(
    readCurrentActionGrantPage(pool, {
      ...selected,
      after: { ...initial.after, key: { ...initial.after.key, route: 0xffff } },
    }),
  ).rejects.toThrow(TypeError);
  expect(await readCurrentActionGrantPage(pool, { ...selected, subject: other })).toMatchObject({
    status: 'ready',
    items: [],
    after: null,
  });
  expect(await readCurrentActionGrantPage(pool, { ...selected, subject: organization })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: closing }],
  });
  expect(
    await readCurrentActionGrantPage(pool, { ...selected, subject: { ...organization, role: 'owner' } }),
  ).toMatchObject({
    status: 'ready',
    items: [],
  });
  expect(await readCurrentActionGrantPage(pool, { ...selected, subject: ACTIVE_ACCOUNTS })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: starting }],
  });

  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atStart })).toEqual(unavailable);
  expect(await advance(start.toISOString())).toBe(true);
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atStart })).toEqual(unavailable);
  expect(await advance(start.toISOString())).toBe(true);
  const activated = await readCurrentActionGrantPage(pool, { ...selected, at: atStart });
  if (activated.status !== 'ready' || !activated.after) throw new Error('Expected activated continuation');
  expect(new Date(activated.frontier.validUntil!).toISOString()).toBe(end.toISOString());
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atStart, after: activated.after })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: starting, intervalKey: startingKey }],
  });
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atStart, after: initial.after })).toEqual(
    unavailable,
  );
  expect(await readCurrentActionGrantPage(pool, selected)).toEqual(unavailable);
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atEnd })).toEqual(unavailable);
  expect(await advance(end.toISOString())).toBe(true);
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atEnd })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: first }],
    after: null,
    frontier: { validUntil: null },
  });

  // Updates replace the inverse subject identity and revoke the original reference in the same writer transaction.
  await pool.query('UPDATE access.resource_grant SET subject_id=$1 WHERE erasure_key=$2', [other.id, firstKey]);
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atEnd })).toMatchObject({
    status: 'ready',
    items: [],
  });
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atEnd, subject: other })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: first }],
  });
  const original = await readCurrentActionGrantPage(pool, { ...selected, at: atEnd, subject: other });
  if (original.status !== 'ready') throw new Error('Expected original source epoch');
  const transaction = await pool.connect();
  try {
    await transaction.query('BEGIN');
    await transaction.query('TRUNCATE access.resource_grant CASCADE');
    const reset = await readCurrentActionGrantPage(transaction, { ...selected, at: atEnd, subject: other });
    if (reset.status !== 'ready') throw new Error('Expected empty replacement source');
    expect(reset.items).toEqual([]);
    expect(reset.frontier.epoch).not.toBe(original.frontier.epoch);
  } finally {
    try {
      await transaction.query('ROLLBACK');
    } finally {
      transaction.release();
    }
  }
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atEnd, subject: other })).toEqual(original);
  await pool.query('DELETE FROM access.resource_grant WHERE erasure_key=$1', [firstKey]);
  expect(await readCurrentActionGrantPage(pool, { ...selected, at: atEnd, subject: other })).toMatchObject({
    status: 'ready',
    items: [],
  });
});

test('native action grant candidate work stays bounded as current and historical grants grow', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { database } = fixture;
  const subject = { kind: 'account', id: newId(0x6677) } as const;
  const first = newId(0x1000);
  const second = newId(0x1001);
  await completeInstallation(new Date().toISOString(), database.admin);
  const readAt = await mintReadTime(database.pool);
  const query = { subject, action, at: readAt, after: null, limit: 1 };

  try {
    await insertGrant(database.admin, subject, first, '(,)');
    await insertGrant(database.admin, subject, second, '(,)');
    const report = await checkGrowth(database, {
      name: 'Native action grant candidate and exact continuation',
      scales: [64, 256, 1024],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(db, scale, previous) {
        const ids = Array.from({ length: scale - previous }, () => newId(0x0001));
        const active = Array.from({ length: scale - previous }, () => newId(0xfffe));
        const future = Array.from({ length: scale - previous }, () => newId(0xffff));
        await db.admin.query(
          `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
           SELECT x.route,resource.id,$1,$2,x.valid,$3
           FROM (VALUES (1, $4::uuid[], '(,2000-01-01)'::tstzrange),
             (65534, $5::uuid[], '(,)'::tstzrange), (65535, $6::uuid[], '[2200-01-01,)'::tstzrange)
           ) x(route,ids,valid) CROSS JOIN LATERAL unnest(x.ids) resource(id)`,
          [subject.id, action, newId(0x6677), ids, active, future],
        );
      },
      async operation(db) {
        const page = await readCurrentActionGrantPage(db.pool, query);
        if (page.status !== 'ready' || !page.after) throw new Error('Expected an exact candidate page');
        expect(page.items.map(({ resourceId }) => resourceId)).toEqual([first]);
        const next = await readCurrentActionGrantPage(db.pool, { ...query, after: page.after });
        if (next.status !== 'ready') throw new Error('Expected valid continuation');
        expect(next.items.map(({ resourceId }) => resourceId)).toEqual([second]);
      },
    });
    expect(report.samples.map((sample) => sample.scale)).toEqual([64, 256, 1024]);
    expect(report.samples.every((sample) => sample.cost.statements === 2)).toBe(true);
  } finally {
    await fixture.close();
  }
}, 120_000);
