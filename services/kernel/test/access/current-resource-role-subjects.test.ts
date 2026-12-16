import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import {
  readCurrentResourceRoleCandidates,
  readCurrentResourceRolePage,
} from '../../src/access/current-resource-roles.ts';
import { ACTIVE_ACCOUNTS, grantSubject, type GrantSubject } from '../../src/access/grant-subject.ts';
import { readResourceRoleCandidates } from '../../src/access/resource-role-candidates.ts';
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
  await pool.query('TRUNCATE access.resource_role_grant CASCADE');
  await pool.query('UPDATE access.current_resource_role_subject_install SET complete=false WHERE singleton');
});
afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    await fixture?.close();
  }
});
const grantRole = 'content.board.moderator';
const unavailable = { status: 'unavailable' } as const;

async function insertRole(
  client: AccessClient,
  subject: GrantSubject,
  resource: string,
  valid: string,
  role = grantRole,
) {
  const key = grantSubject(subject)!;
  const route = routeOf(resource)!;
  const result = await client.query<{ key: string }>(
    `INSERT INTO access.resource_role_grant(route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING erasure_key::text AS key`,
    [route, resource, key.kind, key.id, key.role, role, valid, newId(route)],
  );
  return result.rows[0]!.key;
}

async function advance(instant: string, client: AccessClient = pool) {
  const result = await client.query<{ touched: number }>(
    'SELECT access.advance_current_resource_roles($1::timestamptz) AS touched',
    [instant],
  );
  return result.rows[0]!.touched;
}

async function completeInstallation(instant: string, client: AccessClient = pool) {
  for (let step = 0; step < 100; step++) {
    const installed = await client.query<{ complete: boolean }>(
      `SELECT r.complete AND s.complete AS complete FROM access.current_resource_role_install r
       CROSS JOIN access.current_resource_role_subject_install s WHERE r.singleton AND s.singleton`,
    );
    if (installed.rows[0]!.complete) return;
    expect(await advance(instant, client)).toBeLessThanOrEqual(100);
  }
  throw new Error('Resource role fixture has unfinished native installation');
}

test('one due ballot opening and grant expiry avoid unrelated resources after a cold start', async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL enable_seqscan = on');
    await completeInstallation('2049-01-01', client);
    const route = 0x7163;
    const seed = async (size: number, boundary: string) => {
      const ids = Array.from({ length: size }, () => newId(route));
      const values = [route, ids, boundary, newId(route)];
      await client.query(
        `INSERT INTO access.resource_initialization
           (route,resource_id,resource_type,ballot_role_at,ballot_role_key,ballot_role_transaction)
         SELECT $1,id,'semantic.subject',$3,nextval('access.resource_role_grant_erasure_key_seq'),$4
         FROM unnest($2::uuid[]) AS resources(id)`,
        values,
      );
      await client.query(
        `INSERT INTO access.resource_role_grant
           (route,resource_id,subject_kind,subject_id,grant_role,valid,transaction_id)
         SELECT $1,id,'active_accounts','00000000-0000-0000-0000-000000000000',
                'semantic.subject.classification_ballot_standing',tstzrange(NULL,$3),$4
         FROM unnest($2::uuid[]) AS resources(id)`,
        values,
      );
      return ids;
    };
    // Populate the worker's plans while the stores are tiny, then grow them on
    // the same route before another connection can refresh their statistics.
    await seed(8, '2050-01-01');
    await client.query(`ANALYZE access.resource_initialization, access.resource_role_grant,
      access.current_resource_role_frontier, access.current_resource_role_key, access.current_resource_role_due`);
    expect(await advance('2050-01-01', client)).toBe(16);
    await seed(256, '2052-01-01');
    const [target] = await seed(1, '2051-01-01');
    const visits = async () =>
      (
        await client.query<{ visits: number }>(
          `SELECT sum(seq_tup_read + coalesce(idx_tup_fetch,0))::int AS visits
         FROM pg_stat_xact_user_tables WHERE schemaname='access' AND relname IN
           ('resource_initialization','resource_role_grant','current_resource_role_frontier',
            'current_resource_role_key','current_resource_role_due')`,
        )
      ).rows[0]!.visits;
    const before = await visits();
    expect(await advance('2051-01-01', client)).toBe(2);
    expect((await visits()) - before).toBeLessThan(64);
    expect((await client.query('SHOW enable_seqscan')).rows).toEqual([{ enable_seqscan: 'on' }]);
    const current = await client.query(
      'SELECT initial_ballot FROM access.current_resource_role_key WHERE route=$1 AND resource_id=$2',
      [route, target],
    );
    expect(current.rows).toEqual([{ initial_ballot: true }]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('native subject-role candidates retain exact coverage through installation, intervals and replacement', async () => {
  const beforeDate = new Date(Date.now() + 60_000);
  const start = new Date(beforeDate.getTime() + 1_000);
  const end = new Date(start.getTime() + 1_000);
  const before = await mintReadTime(pool, () => beforeDate);
  const atStart = await mintReadTime(pool, () => start);
  const atEnd = await mintReadTime(pool, () => end);
  const account = { kind: 'account', id: newId(0x4567) } as const;
  const other = { kind: 'account', id: newId(0x4569) } as const;
  const organization = { kind: 'organization', id: newId(0x4568), role: 'member' } as const;
  const realm = { kind: 'realm', id: newId(0x4570), role: 'owner' } as const;
  const first = newId(0x1000);
  const closing = newId(0x1001);
  const starting = newId(0x1002);
  const selected = { subject: account, grantRole, at: before, after: null, limit: 1 };

  expect(await readCurrentResourceRoleCandidates(pool, selected)).toEqual(unavailable);
  await completeInstallation(beforeDate.toISOString());
  expect(await readCurrentResourceRoleCandidates(pool, selected)).toMatchObject({ status: 'ready', items: [] });

  const firstKey = await insertRole(pool, account, first, '(,)');
  const closingKey = await insertRole(pool, account, closing, `(,${start.toISOString()})`);
  const startingKey = await insertRole(pool, account, starting, `[${start.toISOString()},${end.toISOString()})`);
  await insertRole(pool, organization, closing, '(,)');
  await insertRole(pool, realm, starting, '(,)');
  await insertRole(pool, ACTIVE_ACCOUNTS, starting, '(,)');
  await insertRole(pool, account, newId(0), `[${beforeDate.toISOString()},)`, 'content.board.owner');

  // Model a database upgrading an already installed resource directory with untagged due work.
  await pool.query(
    `UPDATE access.current_resource_role_subject_install SET complete=false,after_key=0,
     cut=(SELECT max(erasure_key) FROM access.resource_role_grant) WHERE singleton`,
  );
  await pool.query(
    'UPDATE access.current_resource_role_due SET subject_kind=NULL,subject_id=NULL,subject_role=NULL,grant_role=NULL',
  );
  expect(await readCurrentResourceRoleCandidates(pool, selected)).toEqual(unavailable);
  expect(
    await readCurrentResourceRolePage(pool, {
      resource: { route: 0x1000, id: first },
      roles: [grantRole],
      at: before,
      after: null,
      limit: 1,
    }),
  ).toMatchObject({ status: 'ready', rows: [{ subjectId: account.id }] });
  await completeInstallation(beforeDate.toISOString());

  const initial = await readCurrentResourceRoleCandidates(pool, selected);
  if (initial.status !== 'ready' || !initial.after)
    throw new Error('Expected a populated exact inverse and continuation');
  expect(initial.items).toEqual([{ route: 0x1000, resourceId: first, intervalKey: firstKey }]);
  expect(new Date(initial.frontier.validUntil!).toISOString()).toBe(start.toISOString());
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, after: initial.after })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: closing, intervalKey: closingKey }],
    after: null,
  });
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, subject: other, after: initial.after })).toEqual(
    unavailable,
  );
  expect(
    await readCurrentResourceRoleCandidates(pool, {
      ...selected,
      grantRole: 'content.board.owner',
      after: initial.after,
    }),
  ).toEqual(unavailable);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, subject: organization })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: closing }],
  });
  expect(
    await readCurrentResourceRoleCandidates(pool, { ...selected, subject: { ...organization, role: 'owner' } }),
  ).toMatchObject({
    status: 'ready',
    items: [],
  });
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, subject: realm })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: starting }],
  });
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, subject: ACTIVE_ACCOUNTS })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: starting }],
  });

  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atStart })).toEqual(unavailable);
  expect(await advance(start.toISOString())).toBe(2);
  const activated = await readCurrentResourceRoleCandidates(pool, { ...selected, at: atStart });
  if (activated.status !== 'ready' || !activated.after) throw new Error('Expected activated inverse continuation');
  expect(new Date(activated.frontier.validUntil!).toISOString()).toBe(end.toISOString());
  expect(
    await readCurrentResourceRoleCandidates(pool, { ...selected, at: atStart, after: activated.after }),
  ).toMatchObject({
    status: 'ready',
    items: [{ resourceId: starting, intervalKey: startingKey }],
    after: null,
  });
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atStart, after: initial.after })).toEqual(
    unavailable,
  );
  expect(await readCurrentResourceRoleCandidates(pool, selected)).toEqual(unavailable);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atEnd })).toEqual(unavailable);
  expect(await advance(end.toISOString())).toBe(1);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atEnd })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: first }],
    frontier: { validUntil: null },
    after: null,
  });

  await pool.query('UPDATE access.resource_role_grant SET subject_id=$1 WHERE erasure_key=$2', [other.id, firstKey]);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atEnd })).toMatchObject({
    status: 'ready',
    items: [],
  });
  const original = await readCurrentResourceRoleCandidates(pool, { ...selected, at: atEnd, subject: other });
  if (original.status !== 'ready') throw new Error('Expected replacement subject inverse');
  expect(original.items).toEqual([{ route: 0x1000, resourceId: first, intervalKey: firstKey }]);
  const transaction = await pool.connect();
  try {
    await transaction.query('BEGIN');
    await transaction.query('TRUNCATE access.resource_role_grant CASCADE');
    const replaced = await readCurrentResourceRoleCandidates(transaction, { ...selected, at: atEnd, subject: other });
    if (replaced.status !== 'ready') throw new Error('Expected new empty source lifetime');
    expect(replaced.items).toEqual([]);
    expect(replaced.frontier.epoch).not.toBe(original.frontier.epoch);
  } finally {
    try {
      await transaction.query('ROLLBACK');
    } finally {
      transaction.release();
    }
  }
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atEnd, subject: other })).toEqual(original);
  await pool.query('DELETE FROM access.resource_role_grant WHERE erasure_key=$1', [firstKey]);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selected, at: atEnd, subject: other })).toMatchObject({
    status: 'ready',
    items: [],
  });
});

test('native inverse merge deduplicates shared resources without dropping the horizon of an empty lane', async () => {
  const atDate = new Date(Date.now() + 120_000);
  const boundary = new Date(atDate.getTime() + 1_000);
  const at = await mintReadTime(pool, () => atDate);
  const later = await mintReadTime(pool, () => boundary);
  const account = { kind: 'account', id: newId(0x5567) } as const;
  const group = { kind: 'organization', id: newId(0x5568), role: 'member' } as const;
  const ownerRole = 'content.board.owner';
  const first = newId(0x1000);
  const second = newId(0x1001);
  const third = newId(0x1002);
  const scheduled = newId(0x1003);
  await completeInstallation(atDate.toISOString());
  await insertRole(pool, account, first, '(,)');
  await insertRole(pool, account, first, '(,)', ownerRole);
  await insertRole(pool, group, first, '(,)');
  await insertRole(pool, account, second, '(,)');
  await insertRole(pool, group, third, '(,)');
  await insertRole(pool, group, scheduled, `[${boundary.toISOString()},)`, ownerRole);
  const input = { subjects: [account, group], grantRoles: [ownerRole, grantRole], at, after: null, limit: 2 };
  const initial = await readResourceRoleCandidates(pool, input);
  if (initial.status !== 'ready' || !initial.next) throw new Error('Expected a resource-level continuation');
  expect(initial).toMatchObject({
    items: [
      { route: 0x1000, resourceId: first },
      { route: 0x1001, resourceId: second },
    ],
    next: [0x1001, second],
    validUntil: boundary.getTime(),
  });
  expect(
    await readResourceRoleCandidates(pool, {
      ...input,
      subjects: [group, group, account],
      grantRoles: [grantRole, ownerRole, grantRole],
      after: initial.next,
    }),
  ).toEqual({
    status: 'ready',
    items: [{ route: 0x1002, resourceId: third }],
    next: null,
    epoch: initial.epoch,
    validUntil: initial.validUntil,
  });
  expect(await readResourceRoleCandidates(pool, { ...input, at: later, after: initial.next })).toEqual(unavailable);
  await advance(boundary.toISOString());
  const changed = await readResourceRoleCandidates(pool, { ...input, at: later, after: initial.next });
  expect(changed).toMatchObject({
    status: 'ready',
    items: [{ resourceId: third }, { resourceId: scheduled }],
    next: null,
    validUntil: null,
  });
  if (changed.status !== 'ready') throw new Error('Expected merged source after scheduled work');
  expect(changed.epoch).not.toBe(initial.epoch);
});

test('native resource role inverse work stays bounded across current, historical and future grants', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { database } = fixture;
  const subject = { kind: 'account', id: newId(0x6677) } as const;
  const first = newId(0x1000);
  const second = newId(0x1001);
  await completeInstallation(new Date().toISOString(), database.admin);
  const query = { subject, grantRole, at: await mintReadTime(database.pool), after: null, limit: 1 };
  try {
    await insertRole(database.admin, subject, first, '(,)');
    await insertRole(database.admin, subject, second, '(,)');
    const report = await checkGrowth(database, {
      name: 'Native resource role subject and exact inverse continuation',
      scales: [64, 256, 1024],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(db, scale, previous) {
        const ids = Array.from({ length: scale - previous }, () => newId(0x0001));
        const active = Array.from({ length: scale - previous }, () => newId(0xfffe));
        const future = Array.from({ length: scale - previous }, () => newId(0xffff));
        await db.admin.query(
          `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
           SELECT x.route,resource.id,$1,$2,x.valid,$3
           FROM (VALUES (1, $4::uuid[], '(,2000-01-01)'::tstzrange),
             (65534, $5::uuid[], '(,)'::tstzrange), (65535, $6::uuid[], '[2200-01-01,)'::tstzrange)
           ) x(route,ids,valid) CROSS JOIN LATERAL unnest(x.ids) resource(id)`,
          [subject.id, grantRole, newId(0x6677), ids, active, future],
        );
      },
      async operation(db) {
        const page = await readCurrentResourceRoleCandidates(db.pool, query);
        if (page.status !== 'ready' || !page.after) throw new Error('Expected a bounded inverse page');
        expect(page.items.map(({ resourceId }) => resourceId)).toEqual([first]);
        const next = await readCurrentResourceRoleCandidates(db.pool, { ...query, after: page.after });
        if (next.status !== 'ready') throw new Error('Expected a stable inverse continuation');
        expect(next.items.map(({ resourceId }) => resourceId)).toEqual([second]);
        const merged = await readResourceRoleCandidates(db.pool, {
          ...query,
          subjects: [subject],
          grantRoles: [grantRole],
        });
        if (merged.status !== 'ready') throw new Error('Expected a bounded merged page');
        expect(merged.items).toEqual([{ route: 0x1000, resourceId: first }]);
      },
    });
    expect(report.samples.map((sample) => sample.scale)).toEqual([64, 256, 1024]);
    expect(report.samples.every((sample) => sample.cost.statements === 3)).toBe(true);
  } finally {
    await fixture.close();
  }
}, 120_000);

test('future standing grants use their due horizon until they become current', async () => {
  const now = new Date(Date.now() + 300_000);
  const earlier = new Date(now.getTime() + 1_000);
  const scheduled = new Date(now.getTime() + 2_000);
  const later = new Date(now.getTime() + 3_000);
  const at = await mintReadTime(pool, () => now);
  const atEarlier = await mintReadTime(pool, () => earlier);
  const role = 'content.board.standing-test';
  const first = newId(0x1010);
  const second = newId(0x1011);
  const startsFirst = newId(0x1012);
  const startsNext = newId(0x1013);
  const startsLast = newId(0x1014);
  const selector = { subject: ACTIVE_ACCOUNTS, grantRole: role, at, after: null, limit: 1 };
  const merged = { subjects: [ACTIVE_ACCOUNTS], grantRoles: [role], at, after: null, limit: 1 };

  await completeInstallation(now.toISOString());
  await insertRole(pool, ACTIVE_ACCOUNTS, first, '(,)', role);
  await insertRole(pool, ACTIVE_ACCOUNTS, second, '(,)', role);
  const initial = await readCurrentResourceRoleCandidates(pool, selector);
  if (initial.status !== 'ready' || !initial.after) throw new Error('Expected an active standing role continuation');

  await insertRole(pool, ACTIVE_ACCOUNTS, startsNext, `[${scheduled.toISOString()},)`, role);
  const bounded = await readCurrentResourceRoleCandidates(pool, selector);
  if (bounded.status !== 'ready' || !bounded.after) throw new Error('Expected a bounded standing role continuation');
  expect(bounded.frontier.version).toBe(initial.frontier.version);
  expect(new Date(bounded.frontier.validUntil!).getTime()).toBe(scheduled.getTime());
  expect(await readCurrentResourceRoleCandidates(pool, { ...selector, after: initial.after })).toEqual(unavailable);
  const boundedMerge = await readResourceRoleCandidates(pool, merged);
  expect(boundedMerge).toMatchObject({ status: 'ready', validUntil: scheduled.getTime() });

  await insertRole(pool, ACTIVE_ACCOUNTS, startsLast, `[${later.toISOString()},)`, role);
  expect(await readCurrentResourceRoleCandidates(pool, selector)).toEqual(bounded);
  expect(await readResourceRoleCandidates(pool, merged)).toEqual(boundedMerge);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selector, after: bounded.after })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: second }],
    after: null,
  });

  await insertRole(pool, ACTIVE_ACCOUNTS, startsFirst, `[${earlier.toISOString()},)`, role);
  expect(await readCurrentResourceRoleCandidates(pool, { ...selector, after: bounded.after })).toEqual(unavailable);
  expect(await readResourceRoleCandidates(pool, merged)).toMatchObject({
    status: 'ready',
    validUntil: earlier.getTime(),
  });
  expect(await readCurrentResourceRoleCandidates(pool, { ...selector, at: atEarlier })).toEqual(unavailable);
  expect(await readResourceRoleCandidates(pool, { ...merged, at: atEarlier })).toEqual(unavailable);

  await advance(earlier.toISOString());
  const promoted = await readCurrentResourceRoleCandidates(pool, { ...selector, at: atEarlier, limit: 20 });
  if (promoted.status !== 'ready') throw new Error('Expected the exact standing role to become current');
  expect(promoted.items.map(({ resourceId }) => resourceId)).toEqual([first, second, startsFirst]);
  expect(promoted.frontier.version).not.toBe(initial.frontier.version);
  expect(await readResourceRoleCandidates(pool, { ...merged, at: atEarlier, limit: 20 })).toMatchObject({
    status: 'ready',
    items: [{ resourceId: first }, { resourceId: second }, { resourceId: startsFirst }],
    validUntil: scheduled.getTime(),
  });

  const atLater = await mintReadTime(pool, () => later);
  await advance(later.toISOString());
  const complete = await readCurrentResourceRoleCandidates(pool, { ...selector, at: atLater, limit: 20 });
  if (complete.status !== 'ready') throw new Error('Expected both remaining standing roles to become current');
  expect(complete.items.map(({ resourceId }) => resourceId)).toEqual([
    first,
    second,
    startsFirst,
    startsNext,
    startsLast,
  ]);
  expect(BigInt(complete.frontier.version) - BigInt(promoted.frontier.version)).toBe(2n);
});
