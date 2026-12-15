import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { pendingBoardRankHomes, refreshBoardRankBatch } from '../../src/content/board-rank.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { seedDiscussionPlaces } from './support/discussion-place-seed.ts';
import { checkGrowth, openGrowthDatabase, seed, type GrowthDatabase } from '../support/growth.ts';

const db = await openGrowthDatabase();
afterAll(() => db.close());
const route = 0x1234;
const otherRoute = 0x5678;
const warmupRoute = 0x2345;
const scales = [256, 1024, 4096] as const;

test('one partition refresh has flat rows and buffers as other partitions grow', async () => {
  const at = new Date();
  const createdAt = new Date(at.getTime() - 3_600_000).toISOString();
  const staleAt = new Date(at.getTime() - 20 * 60_000).toISOString();
  const freshAt = new Date(at.getTime() + 24 * 3_600_000).toISOString();
  const boardId = newId(route);
  let dueIds: string[];
  const warmupBoardId = newId(warmupRoute);
  let warmupDueIds: string[];
  const freshId = newId(route);
  const zeroId = newId(route);
  const authorId = newId(route);
  async function seedRankHistory(
    database: GrowthDatabase,
    populationRoute: number,
    from: number,
    to: number,
    baseline = false,
  ) {
    const policies = Array.from({ length: to - from }, () => newId(populationRoute));
    for (let offset = 0; offset < policies.length; offset += 4096)
      await seedDiscussionPlaces(database.admin, authorId, policies.slice(offset, offset + 4096));
    await seed(
      database,
      {
        name: `board-rank-other-partitions-${randomUUID()}`,
        hotPartition: partitionOf(populationRoute),
        hotShare: 1,
        rows: ({ ordinal }) => {
          const board = policies[ordinal - from]!;
          const thread = newId(populationRoute);
          return {
            'content.publication_policy_thread': [
              {
                route: populationRoute,
                board_id: board,
                thread_id: thread,
                created_at: createdAt,
                last_activity_at: createdAt,
                active_rank: 1,
                hot_rank: 1,
                rank_refreshed_at: !baseline && ordinal % 2 === 0 ? staleAt : freshAt,
                source_epoch: 1,
                source_position: ordinal + 1,
              },
            ],
            'content.reaction_total': [
              {
                route: populationRoute,
                target_id: thread,
                kind: 'upvote',
                count: 2,
                source_epoch: 1,
                source_position: ordinal + 1,
              },
            ],
          };
        },
      },
      { from, to },
    );
  }
  const report = await checkGrowth(db, {
    name: 'partition board rank refresh',
    rule: 'series',
    scales,
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    repetitions: 1,
    grow: async (growthDb, scale, previous) => {
      if (previous === 0) {
        await seedDiscussionPlaces(growthDb.admin, authorId, [boardId, warmupBoardId]);
        // Keep the requested partitions selective even at the first scale.
        for (const baselineRoute of [route, warmupRoute, otherRoute])
          await seedRankHistory(growthDb, baselineRoute, 0, baselineRoute === otherRoute ? 131_072 : 4096, true);
      }
      dueIds = Array.from({ length: 8 }, () => newId(route));
      warmupDueIds = Array.from({ length: 8 }, () => newId(warmupRoute));
      await growthDb.admin.query(
        `INSERT INTO content.publication_policy_thread
            (route, board_id, thread_id, created_at, last_activity_at, active_rank, hot_rank,
             rank_refreshed_at, source_epoch, source_position)
           SELECT $1, $2, item.id, $3, $3, CASE WHEN item.id = $6 THEN 0 ELSE 1 END, 1,
                  CASE WHEN item.id = $7 THEN $5::timestamptz ELSE $4::timestamptz END, 1, 1
           FROM unnest($8::uuid[]) AS item(id)`,
        [
          route,
          boardId,
          createdAt,
          staleAt,
          freshAt,
          zeroId,
          freshId,
          previous === 0 ? [...dueIds, freshId, zeroId] : dueIds,
        ],
      );
      await growthDb.admin.query(
        `INSERT INTO content.publication_policy_thread
            (route, board_id, thread_id, created_at, last_activity_at, active_rank, hot_rank,
             rank_refreshed_at, source_epoch, source_position)
           SELECT $1, $2, item.id, $3, $3, 1, 1, $4::timestamptz, 1, 1
           FROM unnest($5::uuid[]) AS item(id)`,
        [warmupRoute, warmupBoardId, createdAt, staleAt, warmupDueIds],
      );
      await seedRankHistory(growthDb, otherRoute, previous, scale);
    },
    warmup: async () => {
      const refreshed = await refreshBoardRankBatch(db.pool, at, [partitionOf(warmupRoute)]);
      expect(refreshed).toBe(warmupDueIds.length);
    },
    operation: async () => {
      const refreshed = await refreshBoardRankBatch(db.pool, at, [partitionOf(route)]);
      expect(refreshed).toBe(dueIds.length);
    },
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
  expect(
    report.samples.every(({ cost }) =>
      Object.values(cost.relations ?? {}).every((relation) => relation.sequentialScans === 0),
    ),
  ).toBe(true);
  const other = await db.admin.query(
    `SELECT count(*)::integer AS count FROM content.publication_policy_thread
     WHERE route = $1 AND rank_refreshed_at = $2::timestamptz`,
    [otherRoute, staleAt],
  );
  expect(other.rows).toEqual([{ count: scales[2] / 2 }]);
  const untouched = await db.admin.query(
    `SELECT thread_id FROM content.publication_policy_thread WHERE route = $1 AND board_id = $2
       AND ((thread_id = $3 AND rank_refreshed_at = $5::timestamptz)
         OR (thread_id = $4 AND rank_refreshed_at = $6::timestamptz))`,
    [route, boardId, freshId, zeroId, freshAt, staleAt],
  );
  expect(untouched.rowCount).toBe(2);
}, 180_000);

test.serial(
  'rank hints cross fresh routes, respect gaps and leave locked work for the next sweep',
  async () => {
    const at = new Date('2025-06-19T12:00:00Z');
    const cutoff = new Date(at.getTime() - 10 * 60_000);
    const fresh = new Date(cutoff.getTime() + 1);
    const pending = (homes: number[]) => pendingBoardRankHomes(db.pool, at, homes, Date.now() + 30_000);
    const homes = Array.from({ length: 128 }, (_, index) => index);
    let checkouts = 0;
    const count = () => checkouts++;
    db.pool.on('acquire', count);
    try {
      expect(await pending(homes)).toEqual([]);
      await expect(pending([...homes, 128])).rejects.toThrow(RangeError);
      expect(checkouts).toBe(1);
    } finally {
      db.pool.off('acquire', count);
    }

    const routes = [0, 15, 15, 16, 32, 47, 48, 65535];
    const boards = routes.map(newId);
    await seedDiscussionPlaces(db.admin, newId(route), boards);
    await db.admin.query(
      `INSERT INTO content.publication_policy_thread
       (route, board_id, thread_id, created_at, last_activity_at, active_rank, rank_refreshed_at,
        source_epoch, source_position)
     SELECT route, board, thread, $1, $1, active, refreshed, 1, ordinal
     FROM unnest($2::integer[], $3::uuid[], $4::uuid[], $5::double precision[], $6::timestamptz[])
       WITH ORDINALITY AS entry(route, board, thread, active, refreshed, ordinal)`,
      [
        cutoff,
        routes,
        boards,
        routes.map(newId),
        [1, 1, 1, 1, 1, 0, 1, 1],
        [fresh, cutoff, cutoff, cutoff, fresh, cutoff, cutoff, cutoff],
      ],
    );
    const locker = await db.admin.connect();
    try {
      await locker.query('BEGIN');
      await locker.query('SELECT 1 FROM content.publication_policy_thread WHERE route = 65535 FOR UPDATE');
      expect(await pending([4095, 2, 0, 3])).toEqual([4095, 0, 3]);
      expect(await refreshBoardRankBatch(db.pool, at, [4095])).toBe(0);
    } finally {
      await locker.query('ROLLBACK');
      locker.release();
    }
    expect(await pending([4095])).toEqual([4095]);
    expect(await refreshBoardRankBatch(db.pool, at, [4095])).toBe(1);
    expect(await pending([4095])).toEqual([]);
  },
  30_000,
);
