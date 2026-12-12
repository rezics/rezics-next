import { expect, test } from 'bun:test';
import type { Envelope } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import {
  assertGrowthAccessPaths,
  checkGrowth,
  openGrowthDatabase,
  type GrowthDatabase,
  type GrowthReport,
} from '../support/growth.ts';
import type { NativeDiscussionPlace } from './support/native-board-host.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import {
  RankingWorld,
  expectedOrder,
  plus,
  rankingPartitions,
  sorts,
  startInlineRankingRuntime,
  type RankedThread,
  type RankingRuntime,
} from './board-ranking-native-convergence-fixture.ts';

const scales = [256, 1024, 4096] as const;
const candidateLimit = 200;
const pageSize = 3;
const refreshBatch = 500;
const relations = [
  'community.realm',
  'community.realm_revision',
  'content.publication_policy',
  'content.publication_policy_thread',
  'content.thread',
  'content.post',
  'content.revision',
  'content.reaction',
  'content.reaction_count',
  'content.reaction_total',
  'access.account',
  'access.resource_grant',
  'access.resource_role_grant',
  'access.resource_denial',
  'core.partition',
  'core.receipt',
  'core.outbox',
] as const;

type Fixture = {
  world: RankingWorld;
  db: GrowthDatabase;
  runtime: RankingRuntime;
  place: NativeDiscussionPlace;
  refreshPlace: NativeDiscussionPlace;
  sourcePartition: number;
  population: string[];
  renewPeople(): Promise<void>;
  at: string;
};

async function fixture(): Promise<Fixture> {
  let issuedSince = Date.now();
  const base = { ...(await createReactionRelayBase()) };
  let db: GrowthDatabase | undefined;
  let runtime: RankingRuntime | undefined;
  try {
    db = await openGrowthDatabase(base.system.database.pool.options.connectionString!);
    const world = new RankingWorld(base, db.pool);
    // Native bearer expiry follows wall time even when the command clock stays fixed during a long seed.
    const renewAfter = (base.system.nativeAuth.verifier.accessTokenLifetimeSeconds - 60) * 1000;
    const renewPeople = async () => {
      if (Date.now() - issuedSince < renewAfter) return;
      issuedSince = Date.now();
      const { auth } = base.system;
      for (const key of ['author', 'other'] as const) {
        const { accountId } = base[key];
        const { bearer } = await auth.issue({ accountId, clientId: auth.ordinaryClient.id, scopes: auth.ordinaryScopes });
        base[key] = { accountId, bearer };
      }
    };
    const place = await world.place();
    const refreshPlace = await world.place();
    const first = await world.thread(place, world.start);
    runtime = await startInlineRankingRuntime(world, rankingPartitions(place, refreshPlace));
    await runtime.consume(first.envelopes);
    await runtime.consume((await world.react(first.thread, base.other, 'upvote')).envelopes);
    return {
      world,
      db,
      runtime,
      place,
      refreshPlace,
      sourcePartition: partitionOf(routeOf(first.thread.id)!),
      population: [first.thread.id],
      renewPeople,
      at: plus(world.start, 371),
    };
  } catch (error) {
    try {
      await runtime?.stop();
    } finally {
      try {
        await db?.close();
      } finally {
        await base.system.close();
      }
    }
    throw error;
  }
}
async function close(f: Fixture): Promise<void> {
  try {
    await f.runtime.stop();
  } finally {
    try {
      await f.db.close();
    } finally {
      await f.world.base.system.close();
    }
  }
}

/** Both pressure and due batches use native commands in the probe's own policy and source/actor partitions. */
async function publishRankedThreads(f: Fixture, count: number, at: string): Promise<string[]> {
  const ids: string[] = [];
  const envelopes: Envelope[] = [];
  while (ids.length < count) {
    await f.renewPeople();
    const created = await f.world.thread(f.place, at, f.sourcePartition);
    const reaction = await f.world.react(created.thread, f.world.base.other, 'upvote');
    ids.push(created.thread.id);
    envelopes.push(...created.envelopes, ...reaction.envelopes);
    if (envelopes.length >= 64) await f.runtime.consume(envelopes.splice(0));
  }
  await f.runtime.consume(envelopes);
  return ids;
}

async function grow(f: Fixture, scale: number): Promise<void> {
  f.population.push(...(await publishRankedThreads(f, scale - f.population.length, f.world.start)));
  await refreshAll(f);
  // Selected controls and prior due batches cannot stand in for missing background rows.
  const counts = (
    await f.db.admin.query<{
      candidates: string;
      threads: string;
      slots: string;
      totals: string;
    }>(
      `SELECT
       (SELECT count(*) FROM content.publication_policy_thread
         WHERE route=$1 AND board_id=$2 AND thread_id=ANY($6::uuid[])
           AND score=1 AND rank_refreshed_at=$7::timestamptz) AS candidates,
       (SELECT count(*) FROM content.thread
         WHERE route >= $3*16 AND route < ($3+1)*16 AND board_id=$2 AND thread_id=ANY($6::uuid[])) AS threads,
       (SELECT count(*) FROM content.reaction
         WHERE route=$4 AND actor_account_id=$5 AND target_id=ANY($6::uuid[])
           AND target_kind='thread' AND kind='upvote') AS slots,
       (SELECT count(*) FROM content.reaction_total
         WHERE route >= $3*16 AND route < ($3+1)*16 AND target_id=ANY($6::uuid[])
           AND kind='upvote' AND count=1) AS totals`,
      [
        routeOf(f.place.policyId),
        f.place.policyId,
        f.sourcePartition,
        routeOf(f.world.base.other.accountId),
        f.world.base.other.accountId,
        f.population,
        f.at,
      ],
    )
  ).rows[0]!;
  for (const key of ['candidates', 'threads', 'slots', 'totals'] as const)
    expect(Number(counts[key]), JSON.stringify({ scale, key, counts })).toBe(scale);
}

/** Every batch is an independently completed registered production workflow, not a changed-count barrier. */
async function refreshAll(f: Fixture): Promise<void> {
  for (let batch = 0; batch < 100; batch++) {
    await f.runtime.refresh(f.at);
    const due = (
      await f.db.admin.query<{ count: string }>(
        `SELECT count(*) FROM content.publication_policy_thread
        WHERE route >= $1*16 AND route < ($1+1)*16 AND active_rank<>0
          AND rank_refreshed_at <= $2::timestamptz - INTERVAL '10 minutes'`,
        [partitionOf(routeOf(f.place.policyId)!), f.at],
      )
    ).rows[0]!;
    if (Number(due.count) === 0) return;
  }
  throw new Error('Native rank workflows did not close the finite fixture population');
}

function rawGuards(name: string, report: GrowthReport): void {
  expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
  assertGrowthAccessPaths(name, report.samples, relations);
  for (const sample of report.samples) {
    const { cost, scale } = sample;
    const raw = JSON.stringify({ scale, cost, relationSizes: sample.relationSizes });
    expect(cost.rows, raw).toBeGreaterThan(0);
    expect(cost.blocks, raw).toBeGreaterThan(0);
    expect(cost.statements, raw).toBeGreaterThan(0);
    // Keep the original raw per-relation guard; no SQL-text classifier or catalogue subtraction.
    for (const repetition of sample.repetitions)
      for (const [relation, measured] of Object.entries(repetition.relations))
        expect(
          measured.sequentialScans,
          JSON.stringify({ name, scale, relation, ...measured, size: sample.relationSizes?.[relation] }),
        ).toBe(0);
  }
}

test.serial(
  'Original documented privacy, replay and raw growth bounds remain strict: native newest/active/hot pages with same-board threads and reactions',
  async () => {
    const f = await fixture();
    try {
      const selected: RankedThread[] = [];
      // A fixed newer neighbourhood is readable by anonymous and independently authenticated readers.
      for (let index = 0; index < 8; index++) {
        const created = await f.world.thread(f.place, plus(f.world.start, 360), f.sourcePartition);
        selected.push(created.thread);
        await f.runtime.consume(created.envelopes);
        if (index === 0) {
          await f.runtime.consume((await f.world.react(created.thread, f.world.base.author, 'upvote')).envelopes);
          await f.runtime.consume((await f.world.react(created.thread, f.world.base.other, 'upvote')).envelopes);
        }
      }
      const name = 'Native board pages after actual reaction and rank workflow closure';
      const read = async () => {
        const values = [];
        for (const sort of sorts) {
          const page = await f.world.page(f.place, sort, undefined, undefined, pageSize);
          expect(page.threads.map(({ id }) => id)).toEqual(expectedOrder(selected, sort, f.at).slice(0, pageSize));
          expect(page.next).toEqual(expect.any(String));
          if (sort === 'newest') expect(page.rankRefreshedAt).toBeNull();
          else expect(new Date(page.rankRefreshedAt!).toISOString()).toBe(f.at);
          values.push(page);
        }
        return values;
      };
      const report = await checkGrowth(f.db, {
        name,
        scales,
        repetitions: 1,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        grow: async (_db, scale) => {
          await grow(f, scale);
          await f.world.time(f.at);
        },
        operation: read,
        warmup: read,
      });
      rawGuards(name, report);
      for (const sample of report.samples)
        for (const cost of sample.repetitions) {
          const candidates = cost.relations['content.publication_policy_thread']!;
          const raw = JSON.stringify({ scale: sample.scale, cost, relationSizes: sample.relationSizes });
          // Three fixed HTTP operations: retain the original 2Q candidate bound for each sort, additively.
          expect(candidates, raw).toBeDefined();
          expect(candidates.rows, raw).toBeGreaterThan(0);
          expect(candidates.rows, raw).toBeLessThanOrEqual(sorts.length * 2 * candidateLimit);
          const blocks =
            candidates.blocks +
            Object.entries(cost.relations)
              .filter(([name]) => name.startsWith('index:board_thread_'))
              .reduce((sum, [, relation]) => sum + relation.blocks, 0);
          const footprint = sample.relationSizes!['content.publication_policy_thread']!;
          expect(footprint, raw).toBeDefined();
          // Charge the complete measured relation, including the fixed selected neighbourhood.
          const bound = sorts.length * (2 * candidateLimit + 2 * Math.ceil(Math.log2(2 + footprint.reltuples)));
          expect(blocks, raw).toBeLessThanOrEqual(bound);
        }
      // The read metric covers exactly its three pages. Authenticated privacy/replay controls are outside it.
      await f.renewPeople();
      for (const person of [f.world.base.author, f.world.base.other])
        for (const sort of sorts) {
          const page = await f.world.page(f.place, sort, person.bearer);
          expect(page.threads.map(({ id }) => id)).toEqual(expectedOrder(selected, sort, f.at).slice(0, pageSize));
        }
      await rankRefreshGrowth({ ...f, place: f.refreshPlace, population: [] });
    } finally {
      await close(f);
    }
  },
  3_600_000,
);

async function rankRefreshGrowth(f: Fixture): Promise<void> {
  let due: string[] = [];
  const outcomes: { scale: number; ids: string[] }[] = [];
  const prepare = async () => {
    due = await publishRankedThreads(f, refreshBatch, plus(f.world.start, 360));
    // Assert the prepared batch is actually due. Previously completed batches remain at the fixed refresh clock.
    const row = (
      await f.db.admin.query<{ eligible: number; selected: number }>(
        `SELECT count(*)::int AS eligible,
                count(*) FILTER (WHERE board_id=$2 AND thread_id=ANY($3::uuid[]))::int AS selected
         FROM content.publication_policy_thread
         WHERE route >= $1*16 AND route < ($1+1)*16 AND active_rank<>0
           AND rank_refreshed_at <= $4::timestamptz - INTERVAL '10 minutes'`,
        [partitionOf(routeOf(f.place.policyId)!), f.place.policyId, due, f.at],
      )
    ).rows[0]!;
    expect(row).toEqual({ eligible: refreshBatch, selected: refreshBatch });
  };
  const operation = () => f.runtime.refresh(f.at);
  const verify = async (_db: GrowthDatabase, scale: number) => {
    const rows = (
      await f.db.admin.query<{
        thread_id: string;
        score: number;
        rank_refreshed_at: Date;
      }>(
        `SELECT thread_id,score,rank_refreshed_at FROM content.publication_policy_thread
          WHERE route=$1 AND board_id=$2 AND thread_id=ANY($3::uuid[]) ORDER BY thread_id`,
        [routeOf(f.place.policyId), f.place.policyId, due],
      )
    ).rows;
    expect(rows).toHaveLength(refreshBatch);
    for (const row of rows) {
      expect(row.score).toBe(1);
      expect(row.rank_refreshed_at.toISOString()).toBe(f.at);
    }
    outcomes.push({ scale, ids: rows.map(({ thread_id }) => thread_id) });
  };
  const name = 'Native registered hot-rank refresh with a fresh fixed 500-row due batch';
  const report = await checkGrowth(f.db, {
    name,
    scales,
    repetitions: 1,
    rule: 'series',
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    grow: async (_db, scale) => grow(f, scale),
    prepare,
    warmup: async (db, scale) => {
      await prepare();
      await operation();
      await verify(db, scale);
    },
    operation,
    verify,
  });
  rawGuards(name, report);
  for (const scale of scales) {
    const attempts = outcomes.filter((outcome) => outcome.scale === scale);
    const sample = report.samples.find((sample) => sample.scale === scale)!;
    expect(attempts).toHaveLength(2 + (sample.coldBackendDiscards ?? 0));
  }
  expect(new Set(outcomes.flatMap(({ ids }) => ids)).size).toBe(outcomes.length * refreshBatch);
  for (const sample of report.samples) {
    const raw = JSON.stringify(sample);
    expect(sample.cost.relations['content.publication_policy_thread']!.rows, raw).toBeGreaterThanOrEqual(refreshBatch);
    expect(sample.cost.relations['content.reaction_total']!.rows, raw).toBeGreaterThanOrEqual(refreshBatch);
    // Preserve the documented <= 2B + 2 statement ceiling with B=500, with no removed DBOS/catalogue work.
    expect(sample.cost.statements, raw).toBeLessThanOrEqual(2 * refreshBatch + 2);
  }
}
