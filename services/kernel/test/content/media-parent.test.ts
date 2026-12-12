import { afterAll, beforeAll, expect, test } from 'bun:test';
import canonicalize from 'canonicalize';
import { IdempotencyConflictError, principalCommandIdentity } from '../../src/command/command.ts';
import { GrantDeniedError } from '../../src/access/contract/index.ts';
import { encodeReceiptKey } from '../../src/command/receipt-key.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { productionActions } from '../support/production-actions.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { reserveMedia } from '../../src/content/media.ts';
import { parentStatement } from '../../src/content/media-parent.ts';
import { createRealmParticipationCheck } from '../../src/community/participation.ts';
import realmRead from '../../src/community/realm-read.sql';
import realmBinding from '../../src/community/container-lifecycle-binding.sql';
import { seedDiscussionPlace } from './support/discussion-place-seed.ts';
import { seedMediaAncestors, seedMediaPost, seedMediaThread, setMediaRealmState } from './support/media-thread.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import reserveStatement from '../../src/content/reserve-media.sql';
import initialize from '../../src/access/resource-initialization.sql';
import permission from '../../src/access/permission-check.sql';
import { createHash } from 'node:crypto';
import anchor from '../../src/partition/read.sql';
import { checkGrowth, placement, seed, openGrowthDatabase } from '../support/growth.ts';
import {
  observeSql,
  permissionResourceId,
  type SqlBarrier,
  type SqlBoundary,
  type SqlMatch,
} from './support/sql-observer.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
const containerRoute = 0x4312;
const realmRoute = 0x9876;
let actor: AccountActor = {
  kind: 'account',
  accountId: newId(0x1234),
  clientId: 'rezics-website',
  scopes: ['media:create', 'realm:read', 'realm:participate', 'thread:read', 'post:read'],
  requestedBy: null,
  authnEpoch: 1,
};
let access: ReturnType<typeof admittedAccess>;
const request = () => ({
  idempotencyKey: Bun.randomUUIDv7(),
  requestId: Bun.randomUUIDv7(),
  deadline: Date.now() + 10000,
});
const dependencies = () => ({ clock: () => new Date(), pool: db.pool, access, deadlineNow: () => Date.now() });
const input = (containerId: string) => ({
  containerId,
  purpose: 'post-image' as const,
  mediaType: 'image/png',
  byteCount: 256,
});
async function grant(resource: string, action: string) {
  await db.admin.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
    VALUES ($1,$2,$3,$4,'(,)',$3) ON CONFLICT DO NOTHING`,
    [routeOf(resource), resource, actor.accountId, action],
  );
}
async function fixture(visibility: 'public' | 'protected' = 'public', missingPlaceId?: string) {
  const thread = newId(containerRoute);
  const place = await seedDiscussionPlace(db.admin, realmRoute, actor.accountId, visibility);
  if (missingPlaceId) place.realmId = missingPlaceId;
  await seedMediaThread(db.admin, thread, actor.accountId, [actor.accountId], place);
  return { ...place, thread };
}

beforeAll(async () => {
  db = await openGrowthDatabase();
  db.pool.options.max = 1;
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
    VALUES ($1,$2,'actor','active',$2)`,
    [routeOf(actor.accountId), actor.accountId],
  );
  access = admittedAccess({ actions: productionActions() });
  actor = await authenticateAccount(access, { pool: db.pool, deadline: Date.now() + 10_000 }, actor);
});
afterAll(() => db?.close());

function observeReservations() {
  const trace = observeSql(db.pool);
  const checkouts: { start: number; end: number }[] = [];
  let active = 0,
    peak = 0;
  const acquire = () => {
    peak = Math.max(peak, ++active);
    checkouts.push({ start: trace.records.length, end: -1 });
  };
  const release = () => {
    active--;
    checkouts.at(-1)!.end = trace.records.length;
  };
  db.pool.on('acquire', acquire);
  db.pool.on('release', release);
  return {
    records: trace.records,
    released() {
      expect(active).toBe(0);
      expect(peak).toBe(1);
      expect(db.pool.waitingCount).toBe(0);
      return checkouts.map(({ start, end }) => trace.records.slice(start, end));
    },
    async close() {
      db.pool.removeListener('acquire', acquire);
      db.pool.removeListener('release', release);
      await trace.close();
    },
  };
}

test('media reserve reads a remote Realm on its own native anchor and releases before parent and write checkout', async () => {
  const { realmId, thread } = await fixture();
  expect(partitionOf(containerRoute)).not.toBe(partitionOf(realmRoute));
  const trace = observeReservations();
  try {
    const result = await reserveMedia(dependencies(), actor, input(thread), request());
    expect(result.partition).toBe(partitionOf(containerRoute));
    const checkouts = trace.released();
    const probes = checkouts.filter((records) =>
      records.some((r) => r.statement === realmRead.sql && r.parameters.includes(realmId)),
    );
    expect(probes.length).toBeGreaterThan(0);
    const parent = checkouts.findLastIndex((records) =>
      records.some((r) => r.statement === parentStatement() && r.parameters.includes(thread)),
    );
    const write = checkouts.findIndex((records) => records.some((r) => r.statement === reserveStatement.sql));
    expect(parent).toBeGreaterThan(checkouts.indexOf(probes.at(-1)!));
    expect(write).toBeGreaterThan(parent);
    for (const records of checkouts) {
      const partitions = records.flatMap((r) => {
        if (r.statement === parentStatement()) return [partitionOf(Number(r.parameters[0]))];
        for (const query of [realmRead, realmBinding, permission]) {
          if (r.statement === query.sql) return [partitionOf(Number(r.parameters[query.params.indexOf('route')]))];
        }
        if (r.statement === anchor.sql) return [Number(r.parameters[0])];
        return [];
      });
      expect(new Set(partitions).size).toBeLessThanOrEqual(1);
      expect(new Set(records.map((r) => r.connectionId)).size).toBeLessThanOrEqual(1);
    }
    for (const records of probes) {
      const read = records.findIndex((r) => r.statement === realmRead.sql);
      const before = records.slice(0, read);
      expect(before.some((r) => r.statement.startsWith('BEGIN'))).toBe(true);
      expect(before.filter((r) => r.statement === anchor.sql).map((r) => Number(r.parameters[0]))).toEqual([
        partitionOf(realmRoute),
      ]);
      expect(records.at(-1)?.statement).toBe('COMMIT');
    }
  } finally {
    await trace.close();
  }
});

async function effects() {
  return (
    await db.admin.query(`SELECT
    (SELECT count(*)::integer FROM content.media) AS media,
    (SELECT count(*)::integer FROM access.resource_initialization) AS initializers,
    (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::integer FROM core.receipt) AS receipts,
    (SELECT count(*)::integer FROM core.outbox) AS events`)
  ).rows[0] as Record<string, number>;
}
async function denied(work: () => Promise<unknown>) {
  const before = await effects();
  await expect(work()).rejects.toThrow();
  expect(await effects()).toEqual(before);
}

test('media reservation prepares native Realm participation on a max-one pool without holding its anchor', async () => {
  const allowed = await fixture();
  const deniedParent = await fixture('protected');
  const realmParticipation = createRealmParticipationCheck({
    clock: () => new Date(),
    deadlineNow: () => Date.now(),
    pool: db.pool,
    access,
  });
  await grant(deniedParent.realmId, 'realm:participate');
  const trace = observeReservations();
  try {
    const reservation = await reserveMedia(
      { ...dependencies(), realmParticipation },
      actor,
      input(allowed.thread),
      request(),
    );
    expect(reservation.value.mediaId).toBeString();
    expect(reservation.partition).toBe(partitionOf(containerRoute));
    expect(
      (await db.admin.query('SELECT container_id FROM content.media WHERE media_id=$1', [reservation.value.mediaId]))
        .rows,
    ).toEqual([{ container_id: allowed.thread }]);
    await denied(() =>
      reserveMedia({ ...dependencies(), realmParticipation }, actor, input(deniedParent.thread), request()),
    );

    for (const { realmId } of [allowed, deniedParent]) {
      expect(
        trace.records.some((record) => record.statement === realmRead.sql && record.parameters.includes(realmId)),
      ).toBe(true);
    }
    trace.released();
  } finally {
    await trace.close();
  }
});

async function revoke(resource: string, action: string) {
  await db.admin.query('DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND action=$3', [
    routeOf(resource),
    resource,
    action,
  ]);
}
async function visibility(kind: 'thread' | 'post', id: string, value: string) {
  await db.admin.query(
    `UPDATE content.${kind} SET visibility=$3, security_revision=security_revision+1
    WHERE route=$1 AND ${kind}_id=$2`,
    [routeOf(id), id, value],
  );
}
function post(f: Awaited<ReturnType<typeof fixture>>, parent: string | null = null) {
  return seedMediaPost(db.admin, actor.accountId, f, parent);
}

test('protected remote Realm requires a current grant and replay or denial adds no effect', async () => {
  const f = await fixture('protected'),
    context = request();
  const reserve = () => reserveMedia(dependencies(), actor, input(f.thread), context);
  await denied(reserve);
  await grant(f.realmId, 'realm:read');
  const trace = observeSql(db.pool);
  try {
    const before = await effects(),
      result = await reserve();
    const after = await effects();
    expect(after).toEqual(Object.fromEntries(Object.entries(before).map(([key, count]) => [key, count + 1])));
    expect((await reserve()).value).toEqual(result.value);
    expect(await effects()).toEqual(after);
    await expect(
      reserveMedia(dependencies(), actor, { ...input(f.thread), byteCount: 257 }, context),
    ).rejects.toBeInstanceOf(IdempotencyConflictError);
    expect(await effects()).toEqual(after);
    const checks = trace.records.filter((r) => r.statement === permission.sql);
    const realm = checks.find((r) => r.parameters.includes('realm:read'))!;
    expect(permissionResourceId(realm, permission.params)).toBe(f.realmId);
    const parent = checks.find((r) => r.parameters.includes('media:create'))!;
    expect(permissionResourceId(parent, permission.params)).toBe(f.thread);
    const stored = (
      await db.admin.query(
        `SELECT m.created_at::text, m.transaction_id, i.initialized_at::text,
      g.grant_role, g.subject_id, lower(g.valid)::text AS grant_at
      FROM content.media m JOIN access.resource_initialization i ON i.route=m.route AND i.resource_id=m.media_id
      JOIN access.resource_role_grant g ON g.route=m.route AND g.resource_id=m.media_id
      WHERE m.route=$1 AND m.media_id=$2`,
        [containerRoute, result.value.mediaId],
      )
    ).rows;
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      transaction_id: result.transactionId,
      grant_role: 'content.media.owner',
      subject_id: actor.accountId,
    });
    expect(Date.parse(stored[0].initialized_at)).toBe(Date.parse(stored[0].created_at));
    expect(Date.parse(stored[0].grant_at)).toBe(Date.parse(stored[0].created_at));
    for (const check of [realm, parent]) {
      expect(Date.parse(String(check.parameters[permission.params.indexOf('at')]))).toBe(
        Date.parse(stored[0].created_at),
      );
    }
    await revoke(f.realmId, 'realm:read');
    await denied(reserve);
    await expect(
      reserveMedia(dependencies(), actor, { ...input(f.thread), byteCount: 257 }, context),
    ).rejects.toBeInstanceOf(GrantDeniedError);
    expect(await effects()).toEqual(after);
    await grant(f.realmId, 'realm:read');
    await seedResourceDenial(db.admin, realmRoute, f.realmId, actor.accountId, ['realm:read']);
    await denied(reserve);
  } finally {
    await trace.close();
  }
});

function atRead(barrier: SqlBarrier, outcome: Promise<unknown>) {
  return Promise.race([
    barrier.entered,
    outcome.then(() => {
      throw new Error('Reservation settled before the selected read');
    }),
  ]);
}

async function denyAfterPreparation(
  thread: string,
  match: SqlMatch & { boundary: SqlBoundary },
  expectedId: string,
  change: () => Promise<void>,
) {
  const before = await effects();
  const trace = observeSql(db.pool);
  const barrier = trace.hold(match, match.boundary);
  const outcome = reserveMedia(dependencies(), actor, input(thread), request()).then(
    () => null,
    (error) => error,
  );
  try {
    expect((await atRead(barrier, outcome)).parameters).toContain(expectedId);
    await change();
    barrier.release();
    expect(await outcome).toBeInstanceOf(GrantDeniedError);
    expect(await effects()).toEqual(before);
  } finally {
    barrier.release();
    await trace.close();
    await outcome;
  }
}

test('current Realm removal and grant revocation after preparation and before disclosure fail closed', async () => {
  for (const revokeGrant of [false, true]) {
    const f = await fixture(revokeGrant ? 'protected' : 'public');
    if (revokeGrant) await grant(f.realmId, 'realm:read');
    // The first binding read prepares evidence. The Realm partition read fixes the subsequent snapshot.
    await denyAfterPreparation(f.thread, { statement: realmBinding.sql, boundary: 'after' }, f.realmId, () =>
      revokeGrant ? revoke(f.realmId, 'realm:read') : setMediaRealmState(db.admin, f.realmId, 'removed'),
    );
  }
});

test('private reply, post and thread ancestors need read authority in addition to media:create on the actual container', async () => {
  const f = await fixture();
  const root = await post(f),
    reply = await post(f, root);
  await grant(reply, 'media:create');
  const ancestors = [
    ['post', reply],
    ['post', root],
    ['thread', f.thread],
  ] as const;
  for (const [kind, id] of ancestors) {
    await visibility(kind, id, 'protected');
    await denied(() => reserveMedia(dependencies(), actor, input(reply), request()));
    await grant(id, `${kind}:read`);
  }
  const context = request();
  await reserveMedia(dependencies(), actor, input(reply), context);
  await revoke(root, 'post:read');
  await denied(() => reserveMedia(dependencies(), actor, input(reply), context));
  await grant(root, 'post:read');
  await revoke(reply, 'media:create');
  // Creating media on a post requires that post's own grant.
  await denied(() => reserveMedia(dependencies(), actor, input(reply), request()));
  await grant(reply, 'media:create');
  for (const [kind, id] of ancestors) {
    await visibility(kind, id, 'taken_down');
    await denied(() => reserveMedia(dependencies(), actor, input(reply), context));
    await visibility(kind, id, 'protected');
  }
  await db.admin.query(
    `UPDATE content.post SET availability='erased', security_revision=security_revision+1
    WHERE route=$1 AND post_id=$2`,
    [containerRoute, root],
  );
  await db.admin.query(
    `UPDATE content.revision SET availability='erased', body=NULL, body_sha256=NULL, search_text=NULL
    WHERE route=$1 AND post_id=$2`,
    [containerRoute, root],
  );
  await denied(() => reserveMedia(dependencies(), actor, input(reply), context));
});

test('parent validation observes current security revisions and private authority after reference preparation', async () => {
  for (const revokeGrant of [false, true]) {
    const f = await fixture();
    if (revokeGrant) {
      await visibility('thread', f.thread, 'protected');
      await grant(f.thread, 'thread:read');
    }
    await denyAfterPreparation(
      f.thread,
      { statement: parentStatement(), occurrence: 2, boundary: 'before' },
      f.thread,
      async () => {
        if (revokeGrant) await revoke(f.thread, 'thread:read');
        else
          await db.admin.query(
            'UPDATE content.thread SET security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2',
            [containerRoute, f.thread],
          );
      },
    );
  }
});

test('serialization retries resolve native references again and preserve one media initializer and effect', async () => {
  for (const takeDown of [false, true]) {
    const f = await fixture();
    const trace = observeSql(db.pool);
    trace.armFault({
      match: { statement: reserveStatement.sql },
      boundary: 'after',
      error: Object.assign(new Error('retry'), { code: '40001' }),
    });
    const barrier = trace.hold({ statement: parentStatement(), occurrence: 3 }, 'before');
    const before = await effects();
    const outcome = reserveMedia(dependencies(), actor, input(f.thread), request()).then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    try {
      expect((await atRead(barrier, outcome)).parameters).toContain(f.thread);
      if (takeDown) await setMediaRealmState(db.admin, f.realmId, 'removed');
      barrier.release();
      const result = await outcome;
      if (takeDown) {
        expect(result).toHaveProperty('error');
        expect(await effects()).toEqual(before);
      } else {
        expect(result).toHaveProperty('value');
        expect(await effects()).toEqual(
          Object.fromEntries(Object.entries(before).map(([key, count]) => [key, count + 1])),
        );
        expect(
          trace.records.filter((r) => r.statement === realmRead.sql && r.parameters.includes(f.realmId)),
        ).toHaveLength(2);
      }
    } finally {
      barrier.release();
      await trace.close();
      await outcome;
    }
  }
});

test('deadline, missing references, route mismatch and reply depth cap deny without writes', async () => {
  const f = await fixture();
  await denied(() => reserveMedia(dependencies(), actor, input(f.thread), { ...request(), deadline: Date.now() - 1 }));
  await denied(() => reserveMedia(dependencies(), actor, input(newId(containerRoute)), request()));
  await expect(post(f, newId(containerRoute + 1))).rejects.toMatchObject({ code: '23514' });
  const wrongRoute = newId(containerRoute + 1);
  const mismatched = await fixture('public', wrongRoute);
  await denied(() => reserveMedia(dependencies(), actor, input(mismatched.thread), request()));
  let target: string | null = null;
  for (let depth = 0; depth < 33; depth++) target = await post(f, target);
  await grant(target!, 'media:create');
  await reserveMedia(dependencies(), actor, input(target!), request());
  target = await post(f, target);
  await grant(target, 'media:create');
  await denied(() => reserveMedia(dependencies(), actor, input(target!), request()));
});

test('initializer failure rolls back media, roles, receipt and outbox', async () => {
  const f = await fixture(),
    trace = observeSql(db.pool);
  trace.armFault({ match: { statement: initialize.sql }, boundary: 'after', error: new Error('initializer failed') });
  try {
    await denied(() => reserveMedia(dependencies(), actor, input(f.thread), request()));
  } finally {
    await trace.close();
  }
});

test('checkGrowth keeps fixed ancestry and one media effect constant across populated native partitions', async () => {
  const f = await fixture('protected');
  const root = await post(f),
    reply = await post(f, root);
  for (const [kind, id] of [
    ['thread', f.thread],
    ['post', root],
    ['post', reply],
  ] as const) {
    await visibility(kind, id, 'protected');
    await grant(id, `${kind}:read`);
  }
  await grant(reply, 'media:create');
  await grant(f.realmId, 'realm:read');
  const receiptKind = 'content.media.reserve';
  const keys = testReceiptKeys();
  const identity = principalCommandIdentity(actor);
  const report = await checkGrowth(db, {
    name: 'native media reserve with fixed private reply ancestry',
    scales: [256, 1024, 4096],
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    async grow(database, scale, previous) {
      const range = { from: previous, to: scale };
      const population = { name: 'media parent storage and formula', hotPartition: partitionOf(containerRoute) };
      const threadAt = await seedMediaAncestors(database.admin, actor.accountId, range, (ordinal) => [
        placement(population, ordinal).hot ? containerRoute : containerRoute + 16,
        realmRoute,
      ]);
      await seed(
        database,
        {
          ...population,
          rows({ ordinal }) {
            const thread = threadAt(ordinal);
            const r = routeOf(thread)!;
            const media = newId(r);
            const account = newId(routeOf(actor.accountId)!);
            const principal = { subject_id: account, valid: '(,)', transaction_id: account };
            const key = `seed-${ordinal}`;
            return {
              'content.media': [
                {
                  route: r,
                  media_id: media,
                  container_id: thread,
                  uploader_id: actor.accountId,
                  reservation_request_id: key,
                  purpose: 'post-image',
                  media_type: 'image/png',
                  byte_count: 256,
                  actual_byte_count: 256,
                  sha256: 'a'.repeat(64),
                  state: 'available',
                  key: `m/${media}/original`,
                  transaction_id: account,
                },
              ],
              'content.media_variant': [
                {
                  route: r,
                  media_id: media,
                  format: 'webp',
                  width: 320,
                  height: 320,
                  media_type: 'image/webp',
                  byte_count: 128,
                  sha256: 'a'.repeat(64),
                  key: `m/${media}/webp-320`,
                  transaction_id: account,
                },
              ],
              'access.account': [
                {
                  route: routeOf(account)!,
                  account_id: account,
                  kind: 'actor',
                  state: 'active',
                  transaction_id: account,
                },
              ],
              'access.membership_inverse': [
                {
                  route: routeOf(account)!,
                  account_id: account,
                  kind: 'organization',
                  group_id: newId(r),
                  reservation_id: account,
                  transaction_id: account,
                },
              ],
              // Grow ACL fanout on the measured resources as well as unrelated resources.
              'access.resource_grant': [
                { route: containerRoute, resource_id: reply, action: 'media:create', ...principal },
                { route: realmRoute, resource_id: f.realmId, action: 'realm:read', ...principal },
              ],
              'access.resource_role_grant': [
                { route: containerRoute, resource_id: reply, grant_role: 'content.post.owner', ...principal },
              ],
              'access.resource_denial': [
                { route: containerRoute, resource_id: reply, action: 'media:create', reason: 'resource', ...principal },
              ],
              'access.resource_initialization': [
                {
                  route: r,
                  resource_id: media,
                  resource_type: 'content.media',
                  creator_id: actor.accountId,
                  initialized_at: '2020-01-01T00:00:00Z',
                },
              ],
              'core.receipt': [
                {
                  partition_no: partitionOf(r),
                  principal_kind: 'account',
                  principal_id: actor.accountId,
                  command_kind: receiptKind,
                  idempotency_key: encodeReceiptKey(keys, receiptKind, { kind: 'account', id: actor.accountId }, key),
                  request_digest: createHash('sha256')
                    .update(canonicalize([identity, receiptKind, input(thread)])!)
                    .digest(),
                  epoch: 1,
                  position: 1,
                  transaction_id: account,
                  response: { mediaId: media },
                },
              ],
            };
          },
        },
        range,
      );
    },
    async operation(_database, _scale, repetition) {
      const result = await reserveMedia(dependencies(), actor, input(reply), {
        ...request(),
        idempotencyKey: `growth-${repetition}`,
      });
      expect(result.replayed).toBe(false);
      expect(result.partition).toBe(partitionOf(containerRoute));
    },
  });
  expect(report.samples.map((sample) => sample.scale)).toEqual([256, 1024, 4096]);
  expect(new Set(report.samples.map((sample) => sample.cost.rows)).size).toBe(1);
  expect(new Set(report.samples.map((sample) => sample.cost.statements)).size).toBe(1);
  for (const sample of report.samples) {
    for (const relation of [
      'community.realm',
      'community.realm_revision',
      'content.thread',
      'content.post',
      'content.revision',
      'content.media',
      'content.media_variant',
    ]) {
      expect(sample.cost.relations?.[relation]).toBeDefined();
      expect(sample.cost.relations?.[relation]?.sequentialScans).toBe(0);
    }
  }
}, 120_000);

test('existing standing parent authority still creates only the media owner role', async () => {
  const f = await fixture();
  await revoke(f.thread, 'media:create');
  await db.admin.query(
    `INSERT INTO access.resource_role_grant(route,resource_id,subject_kind,subject_id,grant_role,valid,transaction_id)
    VALUES ($1,$2,'active_accounts','00000000-0000-0000-0000-000000000000','content.thread.standing','(,)',$3)`,
    [containerRoute, f.thread, actor.accountId],
  );
  const result = await reserveMedia(dependencies(), actor, input(f.thread), request());
  expect(
    (
      await db.admin.query(
        'SELECT grant_role,subject_kind,subject_id FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2',
        [containerRoute, result.value.mediaId],
      )
    ).rows,
  ).toEqual([{ grant_role: 'content.media.owner', subject_kind: 'identity', subject_id: actor.accountId }]);
});

test('deadline during a blocked Realm read releases capacity for the next authorized reservation', async () => {
  const f = await fixture(),
    context = { ...request(), deadline: Date.now() + 1000 };
  const trace = observeSql(db.pool),
    barrier = trace.hold({ statement: realmRead.sql }, 'before');
  const before = await effects();
  const outcome = reserveMedia(dependencies(), actor, input(f.thread), context).then(
    () => null,
    (error) => error,
  );
  try {
    const blockedRead = await atRead(barrier, outcome);
    expect(blockedRead.parameters).toContain(f.realmId);
    await Bun.sleep(Math.max(0, context.deadline - Date.now() + 10));
    expect(await outcome).toBeInstanceOf(Error);
    expect(await effects()).toEqual(before);
    expect(
      trace.records.some(
        (record) => record.connectionId === blockedRead.connectionId && record.statement === 'ROLLBACK',
      ),
    ).toBe(false);
    const retry = await reserveMedia(dependencies(), actor, input(f.thread), request());
    expect(retry.replayed).toBe(false);
    expect(retry.partition).toBe(partitionOf(containerRoute));
    expect(await effects()).not.toEqual(before);
    expect(db.pool.waitingCount).toBe(0);
  } finally {
    barrier.release();
    await trace.close();
    await outcome;
  }
});
