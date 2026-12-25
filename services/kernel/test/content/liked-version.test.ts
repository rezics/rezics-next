import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { withViewerReactions } from '../../src/content/reads.ts';
import * as liked from '../../src/content/liked-read.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { measure } from '../support/growth.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { reactionFixture, request } from './reactions.test.ts';

const readers = liked;

let f: Awaited<ReturnType<typeof reactionFixture>>;
let commands: typeof import('../../src/content/reactions.ts');
beforeAll(async () => {
  f = await reactionFixture();
  commands = await import('../../src/content/reactions.ts');
}, 120_000);
afterAll(async () => {
  await f?.close();
});

async function subject(id = newId(f.targetRoute)): Promise<string> {
  await createSubject(f.db.pool, {
    actor: await f.verified(f.managerId),
    target: { route: f.targetRoute, id },
    idempotencyKey: crypto.randomUUID(),
    digest: createHash('sha256').update(id).digest(),
    item: { type: 'schema:Book', labels: { en: 'Version target' } },
    release: { digest: bundledDigest, release: bundledRelease },
    authorize: async () => true,
  });
  return id;
}

async function react(
  targetId: string,
  kind: Parameters<typeof commands.setReaction>[2]['kind'],
  actorId = f.accountId,
  targetKind: 'subject' | 'thread' | 'post' = 'subject',
) {
  return commands.setReaction(
    { clock: () => new Date(), pool: f.db.pool, access: f.access },
    await f.verified(actorId),
    { targetId, targetKind, kind },
    request(),
  );
}

async function version(actorAccountId = f.accountId): Promise<bigint> {
  return readers.readLikedVersion(f.db.pool, { actorAccountId });
}

test("the Liked version increases on every change of the actor's like and love subject set and on no other reaction change", async () => {
  const id = await subject();
  const before = await version();
  for (const [kind, increment] of [
    ['like', 1n],
    ['love', 2n],
    ['laugh', 3n],
    ['sad', 3n],
    ['laugh', 3n],
    ['like', 4n],
  ] as const) {
    await react(id, kind);
    expect(await version()).toBe(before + increment);
  }
  await react(id, 'like');
  expect(await version()).toBe(before + 4n);
  await f.db.admin.query(
    'UPDATE content.reaction SET updated_at=clock_timestamp() WHERE route=$1 AND actor_account_id=$2',
    [f.home, f.accountId],
  );
  expect(await version()).toBe(before + 4n);
  const targets = await f.target();
  await react(targets.thread, 'like', f.accountId, 'thread');
  await react(targets.post, 'love', f.accountId, 'post');
  await react(id, 'love', f.managerId);
  expect(await version()).toBe(before + 4n);
  await commands.clearReaction(
    { clock: () => new Date(), pool: f.db.pool, access: f.access },
    await f.verified(),
    { targetKind: 'subject', targetId: id },
    request(),
  );
  expect(await version()).toBe(before + 5n);
});

test('a Thread sharing a Subject ID cannot display, change or clear its reaction', async () => {
  const { thread } = await f.target();
  const id = await subject(thread);
  const actor = await f.verified();
  const deps = { pool: f.db.pool, access: f.access, clock: () => new Date() };
  await react(id, 'like');
  const before = await version();
  await expect(react(id, 'love', f.accountId, 'thread')).rejects.toThrow('Content not found');
  await commands.clearReaction(deps, actor, { targetKind: 'thread', targetId: id }, request());
  const cells = await withViewerReactions(
    deps,
    actor,
    [
      { id, family: 'thread' },
      { id, family: 'subject' },
    ] as const,
    (target) => target.family,
    Date.now() + 10_000,
  );
  expect(cells.map((target) => target.viewerReaction)).toEqual([null, 'like']);
  expect(await version()).toBe(before);
});

test('an update that moves a reaction between actors, targets, target kinds or kinds bumps every affected actor', async () => {
  let id = await subject();
  await react(id, 'like');
  const before = await version();
  const otherBefore = await version(f.managerId);
  // No command moves a slot's identity; direct updates prove future writers are covered.
  await f.db.admin.query(
    `UPDATE content.reaction SET route=$3, actor_account_id=$4
    WHERE route=$1 AND actor_account_id=$2 AND target_id=$5`,
    [f.home, f.accountId, routeOf(f.managerId), f.managerId, id],
  );
  expect(await version()).toBe(before + 1n);
  expect(await version(f.managerId)).toBe(otherBefore + 1n);
  const update = async (set: string, values: unknown[]) =>
    f.db.admin.query(`UPDATE content.reaction SET ${set} WHERE route=$1 AND actor_account_id=$2 AND target_id=$3`, [
      routeOf(f.managerId),
      f.managerId,
      id,
      ...values,
    ]);
  const moved = newId(0x4531);
  await update('target_route=$4, target_id=$5', [routeOf(moved), moved]);
  id = moved;
  expect(await version(f.managerId)).toBe(otherBefore + 2n);
  // Move within one route, then change kind: neither should double-bump the same actor.
  const sameRoute = newId(routeOf(id)!);
  await update('target_id=$4', [sameRoute]);
  id = sameRoute;
  expect(await version(f.managerId)).toBe(otherBefore + 3n);
  await update("kind='love'", []);
  expect(await version(f.managerId)).toBe(otherBefore + 4n);
  await update("target_kind='post'", []);
  expect(await version(f.managerId)).toBe(otherBefore + 5n);
  await update("kind='like'", []);
  expect(await version(f.managerId)).toBe(otherBefore + 5n);
  await update("target_kind='subject'", []);
  expect(await version(f.managerId)).toBe(otherBefore + 6n);
  await update("kind='laugh'", []);
  expect(await version(f.managerId)).toBe(otherBefore + 7n);
  await update('route=$4, actor_account_id=$5', [f.home, f.accountId]);
  expect(await version()).toBe(before + 1n);
  expect(await version(f.managerId)).toBe(otherBefore + 7n);
});

test('a version overflow rolls back the reaction write', async () => {
  const id = await subject();
  await react(id, 'laugh');
  const max = '9223372036854775807';
  await f.db.admin.query(
    `INSERT INTO content.reaction_liked_version(route,actor_account_id,version)
    VALUES ($1,$2,$3) ON CONFLICT (route,actor_account_id) DO UPDATE SET version=EXCLUDED.version`,
    [f.home, f.accountId, max],
  );
  try {
    const before = (
      await f.db.admin.query('SELECT * FROM content.reaction WHERE route=$1 AND actor_account_id=$2 AND target_id=$3', [
        f.home,
        f.accountId,
        id,
      ])
    ).rows;
    await expect(react(id, 'like')).rejects.toMatchObject({ code: '22003' });
    expect(
      (
        await f.db.admin.query(
          'SELECT * FROM content.reaction WHERE route=$1 AND actor_account_id=$2 AND target_id=$3',
          [f.home, f.accountId, id],
        )
      ).rows,
    ).toEqual(before);
    expect(await version()).toBe(9223372036854775807n);
  } finally {
    // Restore only this test fixture so later tests can keep using the same actor.
    await f.db.admin.query(
      'UPDATE content.reaction_liked_version SET version=1 WHERE route=$1 AND actor_account_id=$2',
      [f.home, f.accountId],
    );
  }
});

test('page, membership and version reads return the version in one statement, empty results included, and a missing row reads as 0', async () => {
  const actorAccountId = newId(f.home);
  const read = async (expected: bigint) => {
    const operations = [
      () => readers.readLikedSubjectPage(f.db.pool, { actorAccountId, limit: 1 }),
      () => readers.readLikedMembership(f.db.pool, { actorAccountId, subjectIds: [] }),
      () => readers.readLikedMembership(f.db.pool, { actorAccountId, subjectIds: [newId(f.targetRoute)] }),
      () => readers.readLikedVersion(f.db.pool, { actorAccountId }),
    ];
    for (const operation of operations) {
      const { value, cost } = await measure<
        bigint | { subjects: readonly unknown[] | ReadonlySet<string>; version: bigint }
      >(f.db, operation);
      expect(cost.statements).toBe(1);
      if (typeof value === 'bigint') expect(value).toBe(expected);
      else {
        expect(value.version).toBe(expected);
        expect(value.subjects).toEqual(Array.isArray(value.subjects) ? [] : new Set());
      }
    }
  };
  await read(0n);
  // Exact int8 parsing beyond Number's precision, including empty source sets.
  await f.db.admin.query('INSERT INTO content.reaction_liked_version VALUES ($1,$2,$3)', [
    f.home,
    actorAccountId,
    '9007199254740993',
  ]);
  await read(9007199254740993n);
});

test('Liked readers fail closed when the version table is missing', async () => {
  const actorAccountId = newId(f.home);
  const client = await f.db.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query('ALTER TABLE content.reaction_liked_version RENAME TO unavailable_liked_version');
    await client.query('SAVEPOINT missing_version');
    for (const read of [
      () => readers.readLikedSubjectPage(client, { actorAccountId, limit: 1 }),
      () => readers.readLikedMembership(client, { actorAccountId, subjectIds: [] }),
      () => readers.readLikedMembership(client, { actorAccountId, subjectIds: [newId(f.targetRoute)] }),
      () => readers.readLikedVersion(client, { actorAccountId }),
    ]) {
      await expect(read()).rejects.toMatchObject({ code: '42P01' });
      await client.query('ROLLBACK TO SAVEPOINT missing_version');
    }
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
