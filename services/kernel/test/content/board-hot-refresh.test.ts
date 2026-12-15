import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createAccess as createPermissionAccess } from '../../src/access/permission.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createRealm, updateRealm } from '../../src/community/realm.ts';
import { readRealmVotes } from '../../src/community/realm-votes.ts';
import { withConnection } from '../../src/database/pool.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { runCommand } from '../../src/command/command.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { projectReactionCounts } from '../../src/content/reaction-projection.ts';
import { pendingBoardRankHomes, refreshBoardRankBatch } from '../../src/content/board-rank.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { capture, checkGrowth, openGrowthDatabase, settle, type GrowthDatabase } from '../support/growth.ts';
import { dropTestDatabase } from '../support/drop-test-database.ts';
import { productionActions } from '../support/production-actions.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import type { NativeDiscussionPlace } from './support/native-board-host.ts';
import {
  recordDiscussionPost,
  replayDiscussionEvents,
  seedDiscussionPlace,
  seedDiscussionPlaces,
} from './support/discussion-place-seed.ts';

const db = await openGrowthDatabase();
afterAll(() => db.close());

const sourceRoute = 0x1234;
const boardRoute = 0x5678;
const changedType = 'com.rezics.content.reaction.changed.v1';
const scales = [256, 1024, 4096] as const;
const staleAt = '2000-01-01T00:00:00.000Z';

type RankRow = {
  thread_id: string;
  score: number;
  active_rank: number;
  hot_rank: number;
  created_at: Date;
  last_activity_at: Date;
  rank_refreshed_at: Date;
};

function planNodes(value: unknown, nodes: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    for (const child of value) planNodes(child, nodes);
  } else if (typeof value === 'object' && value !== null) {
    const object = value as Record<string, unknown>;
    if (typeof object['Node Type'] === 'string') nodes.push(object);
    for (const child of Object.values(object)) planNodes(child, nodes);
  }
  return nodes;
}

function rank(score: number, inputAt: Date, at: Date): number {
  const hours = Math.max(0, (at.getTime() - inputAt.getTime()) / 3_600_000);
  if (at.getTime() - inputAt.getTime() > 7 * 24 * 3_600_000) return 0;
  return Math.log10(Math.max(2, score + 2)) / Math.pow(hours + 2, 1.8);
}

async function discussionPlace(realmId: string): Promise<NativeDiscussionPlace> {
  const policyId = await readPublicationPolicy(db.pool, { placeId: realmId, kind: 'discussion' }, Date.now() + 10_000);
  if (!policyId) throw new Error('Missing discussion policy');
  return { realmId, policyId };
}

function sourcePost(
  place: NativeDiscussionPlace,
  at: string,
  author = newId(sourceRoute),
  replyTo?: { id: string; post: string },
) {
  return recordDiscussionPost(db.pool, place, {
    route: sourceRoute,
    author,
    at,
    text: replyTo ? 'Ranked reply' : 'Ranked opening',
    ...(replyTo ? { replyTo } : {}),
  });
}

async function appendReaction(targetId: string, kind: 'upvote' | 'downvote'): Promise<void> {
  const actorId = newId(sourceRoute);
  await runCommand(db.pool, { partition: partitionOf(sourceRoute) }, async () => ({
    value: null,
    events: [
      {
        type: changedType,
        subject: targetId,
        data: {
          actorId,
          targetKind: 'thread',
          targetId,
          previousKind: null,
          kind,
        },
      },
    ],
  }));
}

async function projectReactions() {
  const result = await projectReactionCounts(db.pool, partitionOf(sourceRoute));
  expect(result.status).toBe('read');
}

async function rankRows(boardIds: readonly string[], threadIds: readonly string[]): Promise<Map<string, RankRow>> {
  const result = await db.admin.query<RankRow>(
    `SELECT thread_id, score, active_rank, hot_rank, created_at, last_activity_at, rank_refreshed_at
     FROM content.publication_policy_thread
     WHERE board_id = ANY($1::uuid[]) AND thread_id = ANY($2::uuid[])`,
    [boardIds, threadIds],
  );
  const rows = new Map<string, RankRow>();
  for (const row of result.rows) rows.set(row.thread_id, row);
  return rows;
}

// Each timed refresh owns its partitions, including the Global and background probes.
const occupiedPartitions = new Set([partitionOf(0), partitionOf(boardRoute)]);

async function createTestRealm() {
  const accountId = newId(sourceRoute);
  const route = routeOf(accountId)!;
  await db.admin.query(
    `INSERT INTO access.account (route, account_id, kind, state, transaction_id)
     VALUES ($1, $2, 'actor', 'active', $3)`,
    [route, accountId, randomUUID()],
  );
  const account = await readAccount(db.pool, route, accountId);
  if (!account) throw new Error('Realm rank test account is unavailable');
  // The typed Global parent checks realm:create. The Realm itself grants management to its creator.
  await installIdentityGrants(db.pool, GLOBAL_CONTEXT, accountId, ['realm:create', 'context:read']);
  const access = createPermissionAccess({
    actions: productionActions(),
    accountEvidence: () => account,
  });
  const actor: AccountActor = {
    kind: 'account',
    accountId,
    clientId: 'board-rank-test',
    scopes: ['realm:create', 'context:read', 'realm:manage'],
    requestedBy: null,
    authnEpoch: 1,
  };
  const routeKey = new Uint8Array(32).fill(44);
  const dependencies = {
    clock: () => new Date(),
    pool: db.pool,
    access,
    routeKey,
    deadlineNow: () => Date.now(),
  };
  await bootstrapRelease(db.pool, bundledRelease);
  let idempotencyKey = randomUUID();
  const partitionFor = (key: string) => partitionOf(anchorRoute(routeKey, `${accountId}\ncommunity.realm.create\n${key}`));
  while (occupiedPartitions.has(partitionFor(idempotencyKey))) idempotencyKey = randomUUID();
  const realm = await createRealm(
    dependencies,
    actor,
    {
      title: 'Board rank test Realm',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    },
    { idempotencyKey, deadline: Date.now() + 20_000 },
  );
  const partition = partitionOf(routeOf(realm.value.realmId)!);
  expect(occupiedPartitions.has(partition)).toBe(false);
  occupiedPartitions.add(partition);
  let headRevisionId = realm.value.revisionId;
  return {
    ...(await discussionPlace(realm.value.realmId)),
    async updateVotes(votes: { upvote: -1; downvote: 1 }) {
      const updated = await updateRealm(
        dependencies,
        actor,
        { realmId: realm.value.realmId, expectedHead: headRevisionId, votes },
        { idempotencyKey: randomUUID(), deadline: Date.now() + 20_000 },
      );
      headRevisionId = updated.value.revisionId;
    },
  };
}

const dueCandidates = 500;

async function seedRefreshPopulation(target: GrowthDatabase, baseAt: Date, count: number, due = 0) {
  const createdAt = new Date(baseAt.getTime() - 2 * 60 * 60_000).toISOString();
  const future = new Date(baseAt.getTime() + 60 * 60_000).toISOString();
  const creator = newId(boardRoute);
  // Give each candidate a distinct Realm, policy and reaction total. Retain only one chunk at a time.
  for (let from = 0; from < count; from += 4096) {
    const policies = Array.from({ length: Math.min(4096, count - from) }, () => newId(boardRoute));
    await seedDiscussionPlaces(target.admin, creator, policies);
    const inserted = await target.admin.query(
      `WITH candidates AS (
         INSERT INTO content.publication_policy_thread
           (route,board_id,thread_id,created_at,last_activity_at,score,active_rank,hot_rank,rank_refreshed_at,
            source_epoch,source_position)
         SELECT $1,board_id,thread_id,$2,$2,0,1,1,
                CASE WHEN $3::bigint + ordinal <= $4 THEN $5::timestamptz ELSE $6::timestamptz END,
                1,$3::bigint + ordinal
         FROM unnest($7::uuid[], $8::uuid[]) WITH ORDINALITY AS input(board_id,thread_id,ordinal)
         RETURNING thread_id,source_position
       )
       INSERT INTO content.reaction_total(route,target_id,kind,count,source_epoch,source_position)
       SELECT $9,thread_id,'upvote',2,1,source_position FROM candidates`,
      [boardRoute, createdAt, from, due, staleAt, future, policies, policies.map(() => newId(sourceRoute)), sourceRoute],
    );
    expect(inserted.rowCount).toBe(policies.length);
  }
}

test.serial(
  'the hot rank refresh batch sets no planner method settings and selects candidates through its due index',
  async () => {
    const baseAt = new Date(Date.now() + 20 * 60_000);
    // Only the first 500 of 32,000 candidates are due. Each has a reaction total.
    await seedRefreshPopulation(db, baseAt, 500 * 64, dueCandidates);
    await settle(db, { analyze: true });
    const measured = await capture(db, () => refreshBoardRankBatch(db.pool, baseAt, [partitionOf(boardRoute)]));
    expect(measured.value).toBe(dueCandidates);
    expect(
      measured.capture.statements.some((statement) => /\b(SET|set_config)\b[^;]*\benable_/is.test(statement)),
    ).toBe(false);
    const dueIndexScans = planNodes(measured.capture.plans).filter(
      (node) =>
        node.Schema === 'content' &&
        node['Relation Name'] === 'publication_policy_thread' &&
        node['Index Name'] === 'board_thread_rank_refresh_idx' &&
        Number(node['Actual Loops']) > 0 &&
        Number(node['Actual Rows']) > 0 &&
        /Index (?:Only )?Scan/.test(String(node['Node Type'])),
    );
    expect(dueIndexScans.length).toBeGreaterThan(0);

    // After refresh all 32,000 ranks are fresh on one route. One seek visits its
    // oldest entry and one more proves the rest of the 128-home range empty.
    const homes = Array.from({ length: 128 }, (_, i) => partitionOf(boardRoute) - 64 + i);
    const hints = await capture(db, () => pendingBoardRankHomes(db.pool, baseAt, homes, Date.now() + 30_000));
    expect(hints.value).toEqual([]);
    const probes = planNodes(hints.capture.plans).filter(
      (node) => node['Index Name'] === 'board_thread_rank_refresh_idx' && Number(node['Actual Loops']) > 0,
    );
    expect(probes).toHaveLength(1);
    expect(Number(probes[0]!['Actual Loops'])).toBe(2);
    expect(Number(probes[0]!['Actual Rows'])).toBeLessThanOrEqual(1);
    expect(Number(probes[0]!['Rows Removed by Filter'] ?? 0)).toBe(0);
  },
  180_000,
);

test.serial(
  'one refresh batch stays within its bound as candidates and reactions grow',
  async () => {
    // Keep the large growth population out of the later behavioral fixtures.
    // The check runner keeps rezics as the migrated, connection-free template.
    const databaseName = `board_rank_growth_${randomUUID().replaceAll('-', '')}`;
    await db.admin.query(`CREATE DATABASE "${databaseName}" TEMPLATE rezics`);
    const databaseUrl = new URL(db.url);
    databaseUrl.pathname = `/${databaseName}`;
    const growthDatabase = await openGrowthDatabase(databaseUrl.toString());
    try {
      const baseAt = new Date(Date.now() + 20 * 60_000);
      // Every attempt commits its refresh, including runs discarded for using a cold backend.
      const prepare = () => seedRefreshPopulation(growthDatabase, baseAt, dueCandidates, dueCandidates);
      const refresh = async () => {
        // A fixed clock keeps completed batches outside the due window.
        const refreshed = await refreshBoardRankBatch(growthDatabase.pool, baseAt, [partitionOf(boardRoute)]);
        expect(refreshed).toBe(dueCandidates);
        return refreshed;
      };
      const report = await checkGrowth(growthDatabase, {
        name: 'one hot rank refresh batch',
        rule: 'series',
        scales,
        bounds: {
          rows: 'constant',
          blocks: 'logarithmic',
          statements: 'constant',
        },
        repetitions: 1,
        grow: (growthDb, scale, previous) => seedRefreshPopulation(growthDb, baseAt, (scale - previous) * dueCandidates),
        prepare,
        warmup: async () => {
          await prepare();
          return refresh();
        },
        operation: refresh,
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
      for (const sample of report.samples) {
        for (const name of [
          'content.publication_policy_thread',
          'content.publication_policy',
          'community.realm',
          'content.reaction_total',
        ])
          expect(sample.cost.relations[name]?.rows, name).toBeGreaterThanOrEqual(dueCandidates);
        for (const relation of Object.values(sample.cost.relations)) expect(relation.sequentialScans).toBe(0);
      }
    } finally {
      await growthDatabase.close();
      await dropTestDatabase(db.admin, databaseName);
    }
  },
  180_000,
);

test.serial('a new board candidate starts with both ranks at score 0', async () => {
  const place = await seedDiscussionPlace(db.admin, boardRoute, newId(sourceRoute));
  const createdAt = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  const thread = await sourcePost(place, createdAt);
  await replayDiscussionEvents(db.pool, sourceRoute);
  const row = (await rankRows([place.policyId], [thread.id])).get(thread.id)!;
  expect(row.score).toBe(0);
  // The projection uses statement_timestamp() with finer precision than the Date returned by pg.
  expect(row.active_rank).toBeCloseTo(rank(0, row.last_activity_at, row.rank_refreshed_at), 7);
  expect(row.hot_rank).toBeCloseTo(rank(0, row.created_at, row.rank_refreshed_at), 7);
});

test.serial(
  'one refresh sets Realm weighted scores and recomputes active and hot ranks',
  async () => {
    const outside = await discussionPlace(GLOBAL_CONTEXT);
    const realm = await createTestRealm();
    const boardIds = [outside.policyId, realm.policyId];
    const createdAt = new Date(Date.now() - 36 * 60 * 60_000).toISOString();
    const author = newId(sourceRoute);
    const outsideThread = await sourcePost(outside, createdAt, author);
    const outsideOtherThread = await sourcePost(outside, createdAt);
    const realmThread = await sourcePost(realm, createdAt);
    await sourcePost(outside, new Date(Date.now() - 3 * 60 * 60_000).toISOString(), author, outsideThread);
    await replayDiscussionEvents(db.pool, sourceRoute);

    for (let vote = 0; vote < 4; vote++) await appendReaction(outsideThread.id, 'upvote');
    await appendReaction(outsideThread.id, 'downvote');
    await appendReaction(outsideOtherThread.id, 'upvote');
    for (let vote = 0; vote < 3; vote++) await appendReaction(outsideOtherThread.id, 'downvote');
    await appendReaction(realmThread.id, 'upvote');
    for (let vote = 0; vote < 3; vote++) await appendReaction(realmThread.id, 'downvote');
    await projectReactions();

    const at = new Date(Date.now() + 20 * 60_000);
    const partitions = boardIds.map((id) => partitionOf(routeOf(id)!));
    expect(partitions[0]).not.toBe(partitions[1]);
    const refreshed = await refreshBoardRankBatch(db.pool, at, partitions);
    expect(refreshed).toBe(3);

    const rows = await rankRows(boardIds, [outsideThread.id, outsideOtherThread.id, realmThread.id]);
    const expectedScores = new Map([
      [outsideThread.id, 3],
      [outsideOtherThread.id, -2],
      [realmThread.id, -2],
    ]);
    for (const [threadId, score] of expectedScores) {
      const row = rows.get(threadId)!;
      expect(row.score).toBe(score);
      expect(row.active_rank).toBeCloseTo(rank(score, row.last_activity_at, at), 12);
      expect(row.hot_rank).toBeCloseTo(rank(score, row.created_at, at), 12);
      expect(row.rank_refreshed_at.toISOString()).toBe(at.toISOString());
    }
    expect(rows.get(outsideThread.id)!.active_rank).toBeGreaterThan(rows.get(outsideOtherThread.id)!.active_rank);
  },
  60_000,
);

test.serial(
  'the first refresh at least one interval later uses current Realm vote weights for hot rank',
  async () => {
    const realm = await createTestRealm();
    const boardId = realm.policyId;
    const createdAt = new Date(Date.now() - 60 * 60_000).toISOString();
    const upvoted = await sourcePost(realm, createdAt);
    const downvoted = await sourcePost(realm, createdAt);
    await replayDiscussionEvents(db.pool, sourceRoute);
    await appendReaction(upvoted.id, 'upvote');
    await appendReaction(downvoted.id, 'downvote');
    await projectReactions();

    const initialAt = new Date(Date.now() + 20 * 60_000);
    const partition = partitionOf(routeOf(boardId)!);
    expect(await refreshBoardRankBatch(db.pool, initialAt, [partition])).toBe(2);
    const initialRows = await rankRows([boardId], [upvoted.id, downvoted.id]);
    expect(initialRows.get(upvoted.id)!.hot_rank).toBeGreaterThan(initialRows.get(downvoted.id)!.hot_rank);

    await realm.updateVotes({ upvote: -1, downvote: 1 });
    const observedWeights = await withConnection(db.pool, (client) => readRealmVotes(client, [realm.realmId]));
    const refreshAt = new Date(initialAt.getTime() + 10 * 60_000);
    const refreshed = await refreshBoardRankBatch(db.pool, refreshAt, [partition]);
    const rows = await rankRows([boardId], [upvoted.id, downvoted.id]);
    expect(rows.get(downvoted.id)!.hot_rank).toBeGreaterThan(rows.get(upvoted.id)!.hot_rank);

    expect({
      currentWeightsFromRefreshReader: observedWeights.get(realm.realmId),
      refreshedRows: refreshed,
      scoresWritten: [rows.get(upvoted.id)!.score, rows.get(downvoted.id)!.score],
      refreshedAt: [rows.get(upvoted.id)!.rank_refreshed_at, rows.get(downvoted.id)!.rank_refreshed_at],
    }).toEqual({
      currentWeightsFromRefreshReader: { upvote: -1, downvote: 1 },
      refreshedRows: 2,
      scoresWritten: [-1, 1],
      refreshedAt: [refreshAt, refreshAt],
    });
  },
  60_000,
);
