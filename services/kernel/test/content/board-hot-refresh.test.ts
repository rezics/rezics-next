import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createAccess as createPermissionAccess } from '../../src/access/permission.ts';
import { installResourceRoleCatalogue, resolveResourceRoles } from '../../src/access/resource-roles.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createRealm, updateRealm } from '../../src/community/realm.ts';
import { readRealmVotes } from '../../src/community/realm-votes.ts';
import { withConnection } from '../../src/database/pool.ts';
import type { Access, AccountActor } from '../../src/request/access.ts';
import { runCommand } from '../../src/command/command.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { projectReactionCounts } from '../../src/content/reaction-projection.ts';
import { refreshBoardRankBatch } from '../../src/content/board-rank.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { capture, checkGrowth, openGrowthDatabase, seed, type Population } from '../support/growth.ts';
import { dropTestDatabase } from '../support/drop-test-database.ts';
import { productionActions } from '../support/production-actions.ts';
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

function growthId(route: number, prefix: string, ordinal: number): string {
  return `${prefix}-0000-7000-8000-${route.toString(16).padStart(4, '0')}${ordinal.toString(16).padStart(8, '0')}`;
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

const roleActions = [
  'realm:participate',
  'realm:join',
  'realm:read',
  'realm:manage',
  'realm:publish',
  'access:grant',
  'realm:create',
  'context:read',
];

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
  const actions = productionActions();
  const permissions = createPermissionAccess({
    actions,
    accountEvidence: () => account,
  });
  const access: Access = {
    authenticate: permissions.authenticate.bind(permissions),
    prepare: permissions.prepare!.bind(permissions),
    async authorize() {
      return true;
    },
  };
  installResourceRoleCatalogue(access, resolveResourceRoles(actions));
  const actor: AccountActor = {
    kind: 'account',
    accountId,
    clientId: 'board-rank-test',
    scopes: roleActions,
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

async function seedRefreshPopulation(
  target: Parameters<typeof seed>[0],
  baseAt: Date,
  count: number,
  due: number,
) {
  const prefix = randomUUID().slice(0, 6);
  const createdAt = new Date(baseAt.getTime() - 2 * 60 * 60_000).toISOString();
  const future = new Date(baseAt.getTime() + 60 * 60_000).toISOString();
  const policyId = (key: number) => growthId(boardRoute, `${prefix}00`, key);
  const creator = newId(boardRoute);
  // Keep the 500 × scale population set-based without retaining millions of IDs.
  for (let from = 0; from < count; from += 4096) {
    const ids = Array.from({ length: Math.min(4096, count - from) }, (_, index) => policyId(from + index + 1));
    await seedDiscussionPlaces(target.admin, creator, ids);
  }
  const population: Population = {
    name: `board-hot-refresh-${prefix}`,
    hotPartition: partitionOf(sourceRoute),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const key = ordinal + 1;
      const threadId = growthId(sourceRoute, `${prefix}01`, key);
      return {
        'content.publication_policy_thread': [
          {
            route: boardRoute,
            board_id: policyId(key),
            thread_id: threadId,
            created_at: createdAt,
            last_activity_at: createdAt,
            score: 0,
            active_rank: 1,
            hot_rank: 1,
            rank_refreshed_at: ordinal < due ? staleAt : future,
            source_epoch: 1,
            source_position: key,
            source_revision_id: null,
          },
        ],
        'content.reaction_total': [
          {
            route: sourceRoute,
            target_id: threadId,
            kind: 'upvote',
            count: 2,
            source_epoch: 1,
            source_position: key,
          },
        ],
      };
    },
  };
  await seed(target, population, { from: 0, to: count });
}

test.serial(
  'the hot rank refresh batch sets no planner method settings and selects candidates through its due index',
  async () => {
    const baseAt = new Date(Date.now() + 20 * 60_000);
    // Only the first 500 of 32,000 candidates are due. Each has a reaction total.
    await seedRefreshPopulation(db, baseAt, 500 * 64, dueCandidates);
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
        /Index (?:Only )?Scan/.test(String(node['Node Type'])),
    );
    expect(dueIndexScans.length).toBeGreaterThan(0);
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
      const refresh = async () => {
        // A fixed clock keeps completed batches outside the due window.
        const refreshed = await refreshBoardRankBatch(growthDatabase.pool, baseAt, [partitionOf(boardRoute)]);
        expect(refreshed).toBe(500);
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
        // Grow 500 × scale unrelated candidates and totals; consume two fresh due batches per scale.
        grow: async (growthDb, scale, previous) => {
          const due = 2 * dueCandidates;
          await seedRefreshPopulation(growthDb, baseAt, (scale - previous) * 500 + due, due);
        },
        warmup: refresh,
        operation: refresh,
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
      expect(
        report.samples.every((sample) =>
          Object.values(sample.cost.relations ?? {}).every((relation) => relation.sequentialScans === 0),
        ),
      ).toBe(true);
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
  expect(row.active_rank).toBeCloseTo(rank(0, row.last_activity_at, row.rank_refreshed_at));
  expect(row.hot_rank).toBeCloseTo(rank(0, row.created_at, row.rank_refreshed_at));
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
      expect(row.active_rank).toBeCloseTo(rank(score, row.last_activity_at, at));
      expect(row.hot_rank).toBeCloseTo(rank(score, row.created_at, at));
      expect(row.rank_refreshed_at.toISOString()).toBe(at.toISOString());
    }
    expect(rows.get(outsideThread.id)!.active_rank).not.toBeCloseTo(rows.get(outsideOtherThread.id)!.active_rank);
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
    const initialOrder = [upvoted.id, downvoted.id].sort(
      (left, right) => initialRows.get(right)!.hot_rank - initialRows.get(left)!.hot_rank,
    );

    await realm.updateVotes({ upvote: -1, downvote: 1 });
    const observedWeights = await withConnection(db.pool, (client) => readRealmVotes(client, [realm.realmId]));
    const refreshAt = new Date(initialAt.getTime() + 10 * 60_000);
    const refreshed = await refreshBoardRankBatch(db.pool, refreshAt, [partition]);
    const rows = await rankRows([boardId], [upvoted.id, downvoted.id]);
    const refreshedOrder = [upvoted.id, downvoted.id].sort(
      (left, right) => rows.get(right)!.hot_rank - rows.get(left)!.hot_rank,
    );

    expect({
      currentWeightsFromRefreshReader: observedWeights.get(realm.realmId),
      refreshedRows: refreshed,
      scoresWritten: [rows.get(upvoted.id)!.score, rows.get(downvoted.id)!.score],
      initialOrder,
      refreshedOrder,
      refreshedAt: [rows.get(upvoted.id)!.rank_refreshed_at, rows.get(downvoted.id)!.rank_refreshed_at],
    }).toEqual({
      currentWeightsFromRefreshReader: { upvote: -1, downvote: 1 },
      refreshedRows: 2,
      scoresWritten: [-1, 1],
      initialOrder: [upvoted.id, downvoted.id],
      refreshedOrder: [downvoted.id, upvoted.id],
      refreshedAt: [refreshAt, refreshAt],
    });
  },
  60_000,
);
