import { afterAll, expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { randomUUID } from 'node:crypto';
import { runCommand } from '../../src/command/command.ts';
import {
  createReactionCountEffect,
  readReactionCounts,
  type ReactionKind,
} from '../../src/content/reaction-projection.ts';
import { createPool, withConnection, withQueryAccounting, type QueryAccounting } from '../../src/database/pool.ts';
import { launchWork, registerEffects, relayEffects, shutdownWork } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import { Pool } from 'pg';

const url = process.env.DATABASE_URL!;
const pool = createPool(url);
const admin = new Pool({ connectionString: url });
afterAll(async () => {
  await pool.end();
  await admin.end();
});
const type = 'com.rezics.content.reaction.changed.v1';
const width = WORK_QUEUES.effects.workerConcurrency;
const home = (id: string) => partitionOf(routeOf(id)!);
const read = (targetId: string) => withConnection(pool, (client) => readReactionCounts(client, { targetId }));
const replay = createReactionCountEffect(pool);

function event(actorId: string, targetId: string, position: number, kind: ReactionKind | null, epoch = 1): CloudEvent {
  return {
    specversion: '1.0',
    type,
    id: randomUUID(),
    subject: targetId,
    source: 'urn:rezics:log:' + home(actorId) + '.' + epoch,
    sequence: String(position).padStart(19, '0'),
    time: '2026-12-10T00:00:00.000Z',
    datacontenttype: 'application/json',
    data: { actorId, targetId, targetKind: 'subject', previousKind: kind === null ? 'love' : null, kind },
  };
}

function measure(beforeCommit?: () => Promise<void>) {
  const cost = { sql: 0, schemaReads: 0, commits: 0, transactions: 0, cutovers: 0, ownerLocks: 0, totalWrites: 0 };
  const meter: QueryAccounting = {
    connection: (dispatch) => dispatch(),
    async query(sql, _params, dispatch) {
      if (sql === 'COMMIT' && beforeCommit) await beforeCommit();
      const result = await dispatch();
      cost.sql++;
      // Reylo validates the schema per due statement. Charge concurrent
      // cold validations, including races, separately within the SQL count.
      if (sql.startsWith('SELECT r.name AS fresh_table')) cost.schemaReads++;
      if (sql === 'BEGIN') cost.transactions++;
      if (sql === 'COMMIT') cost.commits++;
      if (sql.includes('content.reaction_projection_baseline')) cost.cutovers++;
      if (sql.includes('core.partition') && sql.includes('FOR SHARE')) cost.ownerLocks++;
      if (sql.includes('INSERT INTO content.reaction_total'))
        cost.totalWrites += (result as { rowCount: number }).rowCount;
      return result;
    },
  };
  return { cost, meter };
}

test('the effects relay completes each original only after the shared hot target has committed', async () => {
  // Prior relay tests deliver successive replays one at a time. Force exactly
  // one simultaneous wave at the entry to the registered production effect.
  const actors = Array.from({ length: width }, (_, i) => newId(0x6100 + i * 16));
  const targetId = newId(0x6600);
  const publish = (targetId: string) =>
    Promise.all(
      actors.map((actorId) =>
        runCommand(pool, { maintenance: true, partition: home(actorId) }, async () => ({
          value: null,
          events: [
            {
              type,
              subject: targetId,
              data: { actorId, targetId, targetKind: 'subject', kind: 'upvote', previousKind: null },
            },
          ],
        })),
      ),
    );
  const source = await publish(targetId);
  const ids = source.map((item) => effectWorkflowId({ ...item, events: [] }, 0, replay.name));
  const ready = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  const committing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { cost, meter } = measure(() => {
    committing.resolve();
    return release.promise;
  });
  let entered = 0;
  const unaligned = measure();
  const effects = registerEffects(
    [
      {
        ...replay,
        async run(input: CloudEvent) {
          if (input.subject !== targetId) return withQueryAccounting(unaligned.meter, () => replay.run(input));
          if (++entered === width) ready.resolve();
          await proceed.promise;
          await withQueryAccounting(meter, () => replay.run(input));
        },
      },
    ],
    pool,
  );
  const receipts = async () =>
    (
      await admin.query<{ state: string }>(
        'SELECT state FROM core.history_event_consumer WHERE workflow_id=ANY($1::text[])',
        [ids],
      )
    ).rows.map((row) => row.state);
  await launchWork({ databaseUrl: url });
  try {
    const deadline = Promise.withResolvers<void>();
    const timeout = setTimeout(() => deadline.reject(new Error('No concurrent reaction workflows')), 15_000);
    try {
      await Promise.all(source.map(({ partition }) => relayEffects(pool, effects, partition)));
      await Promise.race([ready.promise, deadline.promise]);
      proceed.resolve();
      await Promise.race([committing.promise, deadline.promise]);
      expect(await receipts()).toEqual(Array(width).fill('open'));
      expect(await read(targetId)).toEqual({ counts: [], watermark: null });
    } finally {
      clearTimeout(timeout);
      proceed.resolve();
      release.resolve();
    }
    await Promise.all(ids.map((id) => DBOS.retrieveWorkflow(id).getResult({ pollingIntervalMs: 10 })));
    expect(entered).toBe(width);
    expect(await receipts()).toEqual(Array(width).fill('completed'));
    expect(cost.schemaReads).toBeLessThanOrEqual(width + 1);
    expect(cost).toEqual({
      sql: width + 6 + cost.schemaReads,
      schemaReads: cost.schemaReads,
      commits: 1,
      transactions: 1,
      cutovers: width,
      ownerLocks: 1,
      totalWrites: 1,
    });
    expect((await read(targetId)).counts).toEqual([{ kind: 'upvote', count: width }]);
    const { rows } = await admin.query(
      `SELECT count(*)::int AS writes, count(DISTINCT version)::int AS commits FROM (
         SELECT xmin::text AS version FROM content.reaction_contribution WHERE route=$1 AND target_id=$2
         UNION ALL SELECT xmin::text FROM content.reaction_count WHERE route=$1 AND target_id=$2
         UNION ALL SELECT xmin::text FROM content.reaction_total WHERE route=$1 AND target_id=$2
         UNION ALL SELECT xmin::text FROM content.subject_reactor WHERE route=$1 AND subject_id=$2
       ) x`,
      [routeOf(targetId), targetId],
    );
    expect(rows).toEqual([{ writes: width * 3 + 1, commits: 1 }]);
    console.info('Reaction projection hot delivery', JSON.stringify({ originals: width, ...cost, ...rows[0] }));

    // Repeat through the same registered receiver with no barrier. Dispatch
    // timing is variable; only exact results and paid bounds are invariant.
    const nextTarget = newId(0x6610);
    const later = await publish(nextTarget);
    await Promise.all(later.map(({ partition }) => relayEffects(pool, effects, partition)));
    await Promise.all(
      later.map((item) =>
        DBOS.retrieveWorkflow(effectWorkflowId({ ...item, events: [] }, 0, replay.name)).getResult({
          pollingIntervalMs: 10,
        }),
      ),
    );
    expect((await read(nextTarget)).counts).toEqual([{ kind: 'upvote', count: width }]);
    const ordinary = unaligned.cost;
    expect(ordinary.commits).toBeGreaterThanOrEqual(1);
    expect(ordinary.commits).toBeLessThanOrEqual(width);
    expect(ordinary.schemaReads).toBeLessThanOrEqual(width + ordinary.commits);
    expect(ordinary).toEqual({
      commits: ordinary.commits,
      transactions: ordinary.commits,
      cutovers: width,
      ownerLocks: ordinary.commits,
      totalWrites: ordinary.commits,
      sql: width + 6 * ordinary.commits + ordinary.schemaReads,
      schemaReads: ordinary.schemaReads,
    });
    console.info('Reaction projection unaligned delivery', JSON.stringify({ originals: width, ...ordinary }));
  } finally {
    await shutdownWork();
  }
}, 60_000);

test('different homes commit while another target moves, then its exact redelivery succeeds', async () => {
  const changes = Array.from({ length: width }, (_, i) =>
    event(newId(0x7100 + i * 16), newId(0x7600 + i * 16), 1, 'like'),
  );
  const first = changes[0]!;
  const owner = home(first.subject!);
  const { meter, cost } = measure();
  const blocker = await admin.connect();
  await blocker.query('BEGIN');
  try {
    await blocker.query("UPDATE core.partition SET write_state='moved',moved_to='other' WHERE partition_no=$1", [
      owner,
    ]);
    const blocked = withQueryAccounting(meter, () => replay.run(first));
    const moved = blocked.then(
      () => undefined,
      (error: unknown) => error,
    );
    await withQueryAccounting(meter, () => Promise.all(changes.slice(1).map((change) => replay.run(change))));
    expect(cost.commits).toBe(width - 1);
    expect((await read(first.subject!)).counts).toEqual([]);
    await blocker.query('COMMIT');
    expect(await moved).toMatchObject({ message: 'Content partition is unavailable' });
    expect(cost.cutovers).toBe(width);
    expect(cost.transactions).toBe(width);
    expect(cost.commits).toBe(width - 1);
    expect(cost.totalWrites).toBe(width - 1);
    expect((await read(first.subject!)).counts).toEqual([]);
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    await admin.query("UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=$1", [owner]);
  }
  await replay.run(first);
  for (const input of changes) expect((await read(input.subject!)).counts).toEqual([{ kind: 'like', count: 1 }]);
  console.info('Reaction projection moved owner', JSON.stringify({ originals: width, ...cost }));

  // The actor/source roster stays fixed. Price equal work for one serial
  // target and independent targets under concurrently funded deliveries.
  const hot = newId(0x7700);
  const actors = changes.map((_, i) => newId(0x7200 + i * 16));
  for (const mode of ['serial', 'disjoint'] as const) {
    const delivery = measure();
    const wave = changes.map((item, i) =>
      event(actors[i]!, mode === 'serial' ? hot : item.subject!, mode === 'serial' ? 1 : 2, 'upvote'),
    );
    await withQueryAccounting(delivery.meter, async () => {
      if (mode === 'serial') {
        for (const original of wave) await replay.run(original);
      } else await Promise.all(wave.map((original) => replay.run(original)));
    });
    expect(delivery.cost.schemaReads).toBeLessThanOrEqual(2 * width);
    expect(delivery.cost).toEqual({
      sql: width * 7 + delivery.cost.schemaReads,
      schemaReads: delivery.cost.schemaReads,
      commits: width,
      transactions: width,
      cutovers: width,
      ownerLocks: width,
      totalWrites: width,
    });
    console.info('Reaction projection control', JSON.stringify({ mode, originals: width, ...delivery.cost }));
  }
  expect((await read(hot)).counts).toEqual([{ kind: 'upvote', count: width }]);
});

test('same-home switches, stale replay, a newer clear and cutover retain exact actor assignments', async () => {
  const target = newId(0x6700);
  const [a, b, c, d] = [newId(0x6800), newId(0x6801), newId(0x6810), newId(0x6820)] as const;
  await admin.query(
    `INSERT INTO content.reaction_projection_baseline (source_partition,source_epoch,source_position)
    VALUES ($1,2,7) ON CONFLICT (source_partition) DO UPDATE SET source_epoch=2,source_position=7`,
    [home(d)],
  );
  await Promise.all(
    [event(a, target, 2, 'like'), event(b, target, 3, 'love'), event(c, target, 10, 'like')].map((e) => replay.run(e)),
  );
  const clear = event(c, target, 1, null, 2);
  const changes = [
    event(a, target, 5, 'love'),
    event(a, target, 4, 'sad'),
    event(b, target, 6, 'like'),
    clear,
    clear,
    event(c, target, 40, 'love'),
    event(d, target, 7, 'upvote', 2),
    event(d, target, 42, 'downvote'),
  ];
  const { meter, cost } = measure();
  await withQueryAccounting(meter, () => Promise.all(changes.map((e) => replay.run(e))));
  expect(cost.commits).toBe(1);
  expect(cost.totalWrites).toBe(2);
  const members = async () =>
    (
      await admin.query(
        'SELECT actor_account_id,kind FROM content.subject_reactor WHERE route=$1 AND subject_id=$2 ORDER BY actor_account_id',
        [routeOf(target), target],
      )
    ).rows;
  expect(await members()).toEqual(
    [
      { actor_account_id: a, kind: 'love' },
      { actor_account_id: b, kind: 'like' },
    ].sort((x, y) => x.actor_account_id.localeCompare(y.actor_account_id)),
  );
  expect(await read(target)).toEqual({
    counts: [
      { kind: 'like', count: 1 },
      { kind: 'love', count: 1 },
    ],
    watermark: { epoch: 2, position: 1n },
  });
  const repeated = measure();
  await withQueryAccounting(repeated.meter, () => Promise.all(changes.reverse().map((e) => replay.run(e))));
  expect(repeated.cost.totalWrites).toBe(0);
  expect(await members()).toHaveLength(2);
  await replay.run(event(d, target, 8, 'upvote', 2));
  expect((await read(target)).counts).toContainEqual({ kind: 'upvote', count: 1 });
  expect(await members()).toHaveLength(3);
});

test('a failed source or misplaced actor cannot borrow a peer cutover check', async () => {
  const target = newId(0x6900);
  const lost = event(newId(0x6910), target, 3, 'upvote');
  const accepted = event(newId(0x6920), target, 4, 'upvote');
  const wrong = { ...event(newId(0x6930), target, 5, 'upvote'), source: accepted.source };
  const failure = new Error('Cutover unavailable');
  const failOne: QueryAccounting = {
    connection: (dispatch) => dispatch(),
    async query(sql, _parameters, dispatch) {
      if (sql.includes('content.reaction_projection_baseline')) throw failure;
      return dispatch();
    },
  };
  const outcomes = await Promise.allSettled([
    withQueryAccounting(failOne, () => replay.run(lost)),
    replay.run(accepted),
    replay.run(wrong),
  ]);
  expect(outcomes[0]).toMatchObject({ status: 'rejected', reason: failure });
  expect(outcomes[1].status).toBe('fulfilled');
  expect(outcomes[2].status).toBe('rejected');
  expect((await read(target)).counts).toEqual([{ kind: 'upvote', count: 1 }]);
  await Promise.all([replay.run(lost), replay.run(accepted)]);
  expect(await read(target)).toEqual({ counts: [{ kind: 'upvote', count: 2 }], watermark: { epoch: 1, position: 4n } });
});

test('a failing reactor row rolls back the whole reduction without losing a different target', async () => {
  const target = newId(0x7a00);
  const other = newId(0x7b00);
  const left = event(newId(0x7300), target, 1, 'sad');
  const right = event(newId(0x7310), target, 1, 'like');
  const independent = event(newId(0x7320), other, 1, 'love');
  await admin.query(
    "ALTER TABLE content.subject_reactor ADD CONSTRAINT interrupt_reduction CHECK (kind <> 'sad') NOT VALID",
  );
  try {
    const outcomes = await Promise.allSettled([left, right, independent].map((e) => replay.run(e)));
    expect(outcomes.map((o) => o.status)).toEqual(['rejected', 'rejected', 'fulfilled']);
    for (const outcome of outcomes)
      if (outcome.status === 'rejected') expect(outcome.reason).toMatchObject({ code: '23514' });
    expect((await read(other)).counts).toEqual([{ kind: 'love', count: 1 }]);
    expect(await read(target)).toEqual({ counts: [], watermark: null });
    const { rows } = await admin.query(
      `SELECT EXISTS (
      SELECT 1 FROM content.reaction_contribution WHERE route=$1 AND target_id=$2
      UNION ALL SELECT 1 FROM content.reaction_count WHERE route=$1 AND target_id=$2
      UNION ALL SELECT 1 FROM content.subject_reactor WHERE route=$1 AND subject_id=$2
    ) AS partial`,
      [routeOf(target), target],
    );
    expect(rows).toEqual([{ partial: false }]);
  } finally {
    await admin.query('ALTER TABLE content.subject_reactor DROP CONSTRAINT interrupt_reduction');
  }
  await Promise.all([left, right, independent].map((e) => replay.run(e)));
  expect((await read(other)).counts).toEqual([{ kind: 'love', count: 1 }]);
  expect((await read(target)).counts).toEqual([
    { kind: 'like', count: 1 },
    { kind: 'sad', count: 1 },
  ]);
});

test('independent receivers lock overlapping actors in one order and a stale set cannot undo erasure', async () => {
  const target = newId(0x7c00);
  const second = createReactionCountEffect(pool);
  const actors = Array.from({ length: 4 }, (_, i) => newId(0x7d00 + i * 16));
  await Promise.all(actors.map((actor, i) => replay.run(event(actor, target, 1, i % 2 ? 'like' : 'love'))));
  const older = actors.map((actor, i) => event(actor, target, 2, i % 2 ? 'love' : 'like'));
  const newer = actors.map((actor, i) => event(actor, target, 3, i % 2 ? null : 'upvote')).reverse();
  await Promise.all([...older.map((input) => replay.run(input)), ...newer.map((input) => second.run(input))]);
  await Promise.all(older.map((input) => replay.run(input)));
  const { rows } = await admin.query(
    `SELECT a.actor_account_id,a.kind,a.source_position::text,r.kind AS member
     FROM content.reaction_contribution a LEFT JOIN content.subject_reactor r
       ON (r.route,r.subject_id,r.actor_account_id)=(a.route,a.target_id,a.actor_account_id)
     WHERE a.route=$1 AND a.target_id=$2 ORDER BY a.actor_account_id`,
    [routeOf(target), target],
  );
  expect(rows).toEqual(
    actors
      .map((actor_account_id, i) => {
        const kind = i % 2 ? null : 'upvote';
        return { actor_account_id, kind, source_position: '3', member: kind };
      })
      .sort((a, b) => a.actor_account_id.localeCompare(b.actor_account_id)),
  );
  expect(await read(target)).toEqual({ counts: [{ kind: 'upvote', count: 2 }], watermark: { epoch: 1, position: 3n } });
});
