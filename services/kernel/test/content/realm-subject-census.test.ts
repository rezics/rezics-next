import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createThread, createPost } from '../../src/content/commands.ts';
import { createRealmParticipationCheck } from '../../src/community/participation.ts';
import linkedProof from '../../src/content/classification-linked.sql';
import { createRealmSubjectCensus } from '../../src/content/realm-subject-census.ts';
import {
  createRealmSubjectCandidates,
  type RealmSubjectCandidate,
} from '../../src/content/realm-subject-candidates.ts';
import { createRealmSubjectSource } from '../../src/content/realm-subject-source.ts';
import { ScopeWork, scopeAllowance } from '../../src/search/scope-execution.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

let world: Awaited<ReturnType<typeof realmBoardWorld>>;
beforeAll(async () => {
  world = await realmBoardWorld();
}, 120_000);
afterAll(async () => {
  await world?.close();
});
const deadline = () => Date.now() + 60_000;

async function drain(route: number) {
  const census = createRealmSubjectCensus(world.db.pool);
  for (let step = 0; step < 520; step++) if ((await census.step(route, deadline())) === 'exhausted') return;
  throw new Error('Finite native census did not exhaust');
}

test.serial(
  'native discussion and review openings export exact originals, exclude replies and retain a restartable cut',
  async () => {
    const access = world.kernel.testAccess;
    const actor = await access.authenticate(world.owner.bearer, { pool: world.db.pool, deadline: deadline() });
    const dependencies = {
      clock: () => new Date(),
      pool: world.db.pool,
      access,
      routeKey: world.routeKey,
      realmParticipation: createRealmParticipationCheck({
        clock: () => new Date(),
        pool: world.db.pool,
        access,
        deadlineNow: () => Date.now(),
      }),
    };
    const context = () => ({
      deadline: deadline(),
      idempotencyKey: crypto.randomUUID(),
      requestId: crypto.randomUUID(),
    });
    const first = await world.subject('skos:Concept', world.schemeId);
    const second = await world.subject('skos:Concept', world.schemeId);
    const replyOnly = await world.subject('skos:Concept', world.schemeId);
    async function thread(kind: 'discussion' | 'review', subjectIds: string[]) {
      return (
        await createThread(
          dependencies,
          actor,
          {
            placeId: world.realm.realmId,
            kind,
            title: 'Native structural provenance',
            body: fromPlainText('An opening.'),
            licence: 'MIT',
            visibility: 'published',
            ...(kind === 'review' ? { subjectId: subjectIds[0]! } : { subjectIds }),
          },
          context(),
        )
      ).value;
    }
    const discussion = await thread('discussion', [first, second]);
    const review = await thread('review', [first]);
    await createPost(
      dependencies,
      actor,
      {
        threadId: discussion.threadId,
        body: fromPlainText('A reply is not an opening.'),
        licence: 'MIT',
        subjectIds: [replyOnly],
      },
      context(),
    );
    const census = createRealmSubjectCensus(world.db.pool);
    const routes = [...new Set([routeOf(discussion.threadId)!, routeOf(review.threadId)!])];
    const cuts = await Promise.all(routes.map((route) => census.capture(route, deadline())));
    for (const route of routes) await drain(route);
    const rows = (
      await world.db.admin.query(
        `SELECT original_id,thread_id,opening_id,revision_id,kind
    FROM content.realm_subject_candidate WHERE route=$1 AND realm_id=$2 ORDER BY thread_id,original_id`,
        [routeOf(world.realm.realmId), world.realm.realmId],
      )
    ).rows;
    expect(
      rows
        .filter((r) => r.thread_id === discussion.threadId)
        .map((r) => r.original_id)
        .sort(),
    ).toEqual([first, second].sort());
    expect(rows.filter((r) => r.thread_id === review.threadId).map((r) => r.original_id)).toEqual([first]);
    expect(rows.some((r) => r.original_id === replyOnly)).toBe(false);
    expect(rows.every((r) => r.opening_id && r.revision_id)).toBe(true);
    expect(new Set(rows.map((r) => r.kind))).toEqual(new Set(['discussion', 'review']));
    for (const cut of cuts) {
      expect((await census.observe(cut.route, deadline()))?.exhausted).toBe(true);
      expect(await census.capture(cut.route, deadline())).toEqual(cut);
    }
    const store = createRealmSubjectCandidates(world.db.pool);
    const actual = await store.thread(world.realm.realmId, discussion.threadId, null, deadline());
    expect(actual).toHaveLength(2);
    const creation = await world.db.admin.query<{ at: string; published: string }>(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at,
              to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published
       FROM content.thread WHERE route=$1 AND thread_id=$2`,
      [routeOf(discussion.threadId), discussion.threadId],
    );
    expect(actual.every((candidate) => candidate.createdAt === creation.rows[0]!.at)).toBe(true);
    expect(actual.every((candidate) => candidate.publishedAt === creation.rows[0]!.published)).toBe(true);
    expect(actual.every((c) => c.opening === rows.find((r) => r.thread_id === c.thread)!.opening_id)).toBe(true);
    // A completed structural cut cannot fabricate the separately owned capabilities.
    const reader = {
      actor: { kind: 'anonymous' as const },
      access: world.kernel.testAccess,
      routeKey: world.routeKey,
      deadline: deadline(),
    };
    expect(
      await createRealmSubjectSource({ pool: world.db.pool }).resolve(
        world.realm.realmId,
        reader,
        new ScopeWork(scopeAllowance(32, 'structural-only')),
      ),
    ).toEqual({ state: 'unavailable' });
  },
);

test.serial(
  'live removal fences defeat delayed census, preserve bigint positions and replay without changing coverage',
  async () => {
    const store = createRealmSubjectCandidates(world.db.pool);
    const realm = world.realm.realmId;
    const thread = newId(0x1234),
      original = newId(0x2345);
    const candidate: RealmSubjectCandidate = {
      realm,
      thread,
      original,
      terminal: original,
      createdAt: '2026-12-27T14:30:45.731829Z',
      publishedAt: null,
      identityEpoch: '9007199254740993',
      opening: newId(0x1234),
      revision: newId(0x1234),
      board: newId(routeOf(realm)!),
      kind: 'review',
      active: false,
    };
    const version = { epoch: 1, position: '9007199254740997' };
    expect(await store.fence(realm, thread, version, deadline())).toBe(true);
    expect(await store.write(candidate, version, 'live', deadline())).toBe(true);
    const coverage = await store.observe(realm, deadline());
    expect(await store.write({ ...candidate, active: true }, { epoch: 1, position: '2' }, 'baseline', deadline())).toBe(
      false,
    );
    expect(await store.fence(realm, thread, { epoch: 1, position: '9007199254740996' }, deadline())).toBe(false);
    expect(await store.write(candidate, version, 'live', deadline())).toBe(false);
    expect(await store.observe(realm, deadline())).toEqual(coverage);
    expect((await store.thread(realm, thread, null, deadline()))[0]).toEqual(candidate);
    const row = (
      await world.db.admin.query(
        `SELECT source_position::text AS position FROM content.realm_subject_candidate
    WHERE route=$1 AND realm_id=$2 AND original_id=$3 AND thread_id=$4`,
        [routeOf(realm), realm, original, thread],
      )
    ).rows[0];
    expect(row.position).toBe(version.position);
  },
);

test.serial('a structural draft joins the linked order once at its exact first publication', async () => {
  const store = createRealmSubjectCandidates(world.db.pool);
  const realm = world.realm.realmId as string;
  const route = routeOf(realm)!;
  const original = newId(0x2345);
  const board = newId(route);
  const source: RealmSubjectCandidate = {
    realm,
    board,
    original,
    terminal: original,
    identityEpoch: '1',
    thread: newId(0x1234),
    opening: newId(0x1234),
    revision: newId(0x1234),
    kind: 'discussion',
    active: true,
    createdAt: '2026-12-20T12:00:00.000001Z',
    publishedAt: '2026-12-26T12:00:00.000001Z',
  };
  const draft = {
    ...source,
    thread: newId(0x1234),
    opening: newId(0x1234),
    revision: newId(0x1234),
    createdAt: '2026-12-19T00:00:00.000001Z',
    publishedAt: null,
  };
  const cut = { epoch: 1, position: '1' };
  await store.write(source, cut, 'baseline', deadline());
  const prefix = async (through: string) =>
    (
      await linkedProof.run(world.db.pool, {
        route,
        board_id: board,
        realm_id: realm,
        subject_id: original,
        through_time: through,
        through_id: source.thread,
      })
    )?.revision;
  const prior = await prefix('infinity');
  expect(prior).toContain(source.thread);
  await store.write(draft, cut, 'baseline', deadline());
  expect(await prefix('infinity')).toBe(prior);
  const version = { epoch: 1, position: '2' };
  const published = { ...draft, revision: newId(0x1234), publishedAt: '2026-12-26T12:00:00.000002Z' };
  await store.fence(realm, draft.thread, version, deadline());
  await store.write(published, version, 'live', deadline());
  expect(await prefix(source.publishedAt!)).toBe(prior);
  expect(await prefix('infinity')).toContain(published.thread);
  expect((await store.thread(realm, draft.thread, null, deadline()))[0]).toEqual(published);
  await expect(
    store.write({ ...published, publishedAt: published.createdAt }, version, 'live', deadline()),
  ).rejects.toThrow('Thread first publication time changed');
});
