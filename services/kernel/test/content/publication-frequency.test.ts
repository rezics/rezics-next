import { expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { classifyUnavailability } from '../../src/access/unavailable.ts';
import { createAccountErasureEffect } from '../../src/content/account-erasure.ts';
import { threadTarget } from '../../src/content/commands.ts';
import { createPublicationFrequencyEffect } from '../../src/content/publication-frequency.ts';
import { prunePublicationFrequencyPage } from '../../src/content/publication-frequency-retention.ts';
import {
  createPublicationFrequencyShadowEffect,
  settlePublicationShadowDuePage,
} from '../../src/content/publication-frequency-shadow.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import type { Effect } from '../../src/events/effects.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createContentWorkModule } from '../../src/content/register.ts';
import {
  bindWorkApplication,
  createNativeWorkPorts,
  tryWorkApplication,
  unbindWorkApplication,
} from '../../src/work/adapters/index.ts';
import { createWorkApplication } from '../../src/work/application/index.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { composeWork } from '../../src/composition/work.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { installRealmMember } from './support/native-board-host.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';

type PublishedEvent = CloudEvent & { subject: string };

async function publishedEvent(db: Pool, postId: string): Promise<PublishedEvent> {
  const { rows } = await db.query<{
    id: string;
    partition_no: number;
    epoch: number;
    position: string;
    recorded_at: Date;
    type: string;
    data: unknown;
  }>(
    `SELECT id,partition_no,epoch,position,recorded_at,type,data
     FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.post.published.v1'`,
    [postId],
  );
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  return {
    id: row.id,
    source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
    sequence: String(row.position).padStart(19, '0'),
    specversion: '1.0',
    datacontenttype: 'application/json',
    type: row.type,
    subject: postId,
    time: row.recorded_at.toISOString(),
    data: row.data,
  };
}

test('measure the UTC boundary gap in native Board publication frequency review', async () => {
  const base = await createReactionRelayBase();
  const { pool } = base.system.database;
  const cohorts = [
    { name: 'aligned', times: [5, 10, 15, 20, 25, 30], bucketCounts: [6], withinMinute: true },
    { name: 'crossMinute', times: [47, 52, 58, 62, 67, 71], bucketCounts: [3, 3], withinMinute: true },
    { name: 'sparse', times: [0, 1, 2, 117, 118, 119], bucketCounts: [3, 3], withinMinute: false },
    { name: 'cutoff', times: [0, 1, 2, 58, 59, 60], bucketCounts: [5, 1], withinMinute: false },
  ] as const;
  const effect = createPublicationFrequencyEffect(pool, base.system.routeKey);

  try {
    const scenarios = [];
    for (const cohort of cohorts) {
      const { boardId, realmId } =
        cohort.name === 'aligned'
          ? base.mainTarget
          : await base.createRealmTarget(`Frequency comparison ${cohort.name}`, 'public');
      scenarios.push({ ...cohort, boardId, realmId, events: [] as PublishedEvent[] });
    }
    // Interleave native writes by time to keep all scenarios inside the same Auth credential lifetime.
    const origin = Math.ceil(Date.now() / 60_000) * 60_000;
    const writes = scenarios
      .flatMap((scenario) => scenario.times.map((seconds) => ({ scenario, seconds })))
      .sort((a, b) => a.seconds - b.seconds);
    // The production outbox uses PostgreSQL time independently of the command clock.
    // Set the default inside this test's isolated database before each native write.
    try {
      for (const { scenario, seconds } of writes) {
        const timestamp = origin + seconds * 1000;
        const at = new Date(timestamp).toISOString();
        await base.system.clock.setCommandTime(at);
        await pool.query(
          `ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT to_timestamp(${timestamp / 1000})`,
        );
        const target = await base.createThread(scenario.boardId, `Ferry reading notes ${scenario.name}`);
        const event = await publishedEvent(pool, target.postId);
        expect(event.time).toBe(at);
        scenario.events.push(event);
      }
    } finally {
      await pool.query('ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT now()');
    }

    const cohortsObserved: Record<string, { distinct: number; spanMs: number; buckets: number[] }> = {};
    for (const cohort of scenarios) {
      const { boardId, realmId, events } = cohort;
      const distinct = new Set(events.map((event) => event.subject)).size;
      const times = events.map((event) => Date.parse(event.time!));
      const first = Math.min(...times);
      const last = Math.max(...times);
      const spanMs = last - first;
      expect(distinct).toBe(6);
      expect(spanMs < 60_000).toBe(cohort.withinMinute);

      // The boundary cases receive out-of-order delivery and two exact replays.
      const deliver = cohort.name === 'aligned' ? events : [3, 0, 4, 1, 5, 2, 5, 0].map((index) => events[index]!);
      for (const event of deliver) await effect.run(event);
      const { rows } = await pool.query<{ count: number }>(
        `SELECT cardinality(post_ids) AS count FROM content.publication_frequency_window
         WHERE route=$1 AND board_id=$2 AND starts_at BETWEEN $3 AND $4
         ORDER BY starts_at`,
        [routeOf(boardId), boardId, new Date(Math.floor(first / 60_000) * 60_000), new Date(last)],
      );
      const buckets = rows.map(({ count }) => count);
      expect(buckets).toEqual([...cohort.bucketCounts]);
      cohortsObserved[cohort.name] = { distinct, spanMs, buckets };
      await pool.query(
        `INSERT INTO access.resource_grant
         (route,resource_id,subject_id,action,valid,transaction_id)
         VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
        [routeOf(realmId), realmId, base.other.accountId, crypto.randomUUID()],
      );
      const list = await base.call(
        'GET',
        `/v1/publication-places/${realmId}/moderation/publicationSignals?kind=discussion`,
        {
          bearer: base.other.bearer,
        },
      );
      expect(list.response.status).toBe(200);
      expect(list.value?.items.map((signal: { id: string }) => signal.id)).toEqual(
        cohort.name === 'aligned' ? [events.at(-1)!.id] : [],
      );
      expect(list.text).not.toContain('Ferry reading notes');
    }
    console.info('Publication frequency comparison:', JSON.stringify({ cohorts: cohortsObserved, nativeSignals: 1 }));
  } finally {
    await base.system.close();
  }
}, 120_000);

type FrequencyFixture = Awaited<ReturnType<typeof createReactionRelayBase>>;

function preciseTime(origin: number, offsetMicros: number): string {
  const ms = Math.floor(offsetMicros / 1000);
  const micros = String(offsetMicros - ms * 1000).padStart(3, '0');
  return new Date(origin + ms).toISOString().replace('Z', `${micros}Z`);
}

async function pinPublicationTime(pool: Pool, time: string): Promise<void> {
  // Every timestamp comes from preciseTime, and the default belongs to this isolated native database.
  await pool.query(`ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT '${time}'::timestamptz`);
}

async function precisePublishedEvent(pool: Pool, postId: string, time: string): Promise<PublishedEvent> {
  const event = await publishedEvent(pool, postId);
  const { rows } = await pool.query<{ recorded_at: string }>(
    `SELECT to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at
     FROM core.outbox WHERE id=$1 AND subject=$2`,
    [event.id, postId],
  );
  expect(rows).toEqual([{ recorded_at: time }]);
  return { ...event, time };
}

async function startFrequencyWorker(fixture: FrequencyFixture) {
  const { pool } = fixture.system.database;
  const databaseUrl = pool.options.connectionString!;
  const module = createContentWorkModule({
    readIdentityMappings: readTestRealmSubjectIdentityMappings,
    now: Date.now,
    async fetch(request) {
      throw new Error(`Unexpected outbound shadow observation request: ${request.url}`);
    },
  });
  await DBOS.shutdown({ deregister: true });
  const client = await createWorkClient(databaseUrl, pool);
  const previousWork = tryWorkApplication();
  let worker: Awaited<ReturnType<typeof composeWork>> | undefined;
  const effects: Effect[] = [];
  const stop = async () => {
    try {
      await worker?.shutdown();
    } finally {
      try {
        await client.close();
      } finally {
        if (previousWork) bindWorkApplication(previousWork);
        else unbindWorkApplication();
      }
    }
  };
  try {
    // Each fixture owns one native composition and restores the process binding on exit.
    bindWorkApplication(createWorkApplication(createNativeWorkPorts()));
    worker = await composeWork(
      [
        {
          name: module.name,
          register(context) {
            return module.register({
              ...context,
              addEffects(items) {
                effects.push(...items);
                context.addEffects(items);
              },
            });
          },
        },
      ],
      {
        databaseUrl,
        pool,
        client,
        env: workerTestEnv({
          KERNEL_ROUTE_KEY: Buffer.from(fixture.system.routeKey).toString('base64url'),
          CONTENT_TEST_COLLECTION_PARTITIONS: '0',
        }),
      },
    );
    await worker.launch();
    return { client, effects, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

test('settles exact Board shadow observations without changing the human signal queue', async () => {
  const base = await createReactionRelayBase();
  const { pool } = base.system.database;
  const routeKey = base.system.routeKey;
  let runtime: Awaited<ReturnType<typeof startFrequencyWorker>> | undefined;
  try {
    const cohort = (name: string, offsets: number[]) => ({
      name,
      offsets,
      boardId: '',
      realmId: '',
      events: [] as PublishedEvent[],
    });
    const crossing = cohort('cross-minute', [47e6, 52e6, 58e6, 62e6, 67e6, 71e6, 71e6]);
    const under = cohort('under-sixty', [0, 1e6, 2e6, 58e6, 59e6, 60e6 - 1]);
    const exact = cohort('exactly-sixty', [0, 1e6, 2e6, 58e6, 59e6, 60e6]);
    const withdrawn = cohort('withdrawn-support', [47e6, 52e6, 58e6, 62e6, 67e6, 71e6]);
    const overflow = cohort('over-bound', [0, 61e6, 62e6, 63e6, 64e6, 65e6, 66e6]);
    const age = cohort('admission-age', [0, 1, 120e6, 120e6 + 1]);
    const scenarios = [crossing, under, exact, withdrawn, overflow, age];
    for (const scenario of scenarios) {
      const target = await base.createRealmTarget(`Shadow ${scenario.name}`, 'public');
      scenario.boardId = target.boardId;
      scenario.realmId = target.realmId;
    }

    // Use a complete UTC minute in the past so a new worker can settle the retained work immediately.
    const origin = Math.floor(Date.now() / 60_000) * 60_000 - 4 * 60_000;
    try {
      for (const { scenario, offset } of scenarios.flatMap((scenario) =>
        scenario.offsets.map((offset) => ({ scenario, offset })),
      )) {
        const time = preciseTime(origin, offset);
        await pinPublicationTime(pool, time);
        const target = await base.createThread(scenario.boardId, `Real shadow publication ${scenario.name}`);
        scenario.events.push(await precisePublishedEvent(pool, target.postId, time));
      }
    } finally {
      await pool.query('ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT now()');
    }

    const legacy = createPublicationFrequencyEffect(pool, routeKey);
    const shadow = createPublicationFrequencyShadowEffect(pool, routeKey, { now: () => preciseTime(origin, 80e6) });
    const lastReceived = crossing.events[2]!;
    for (const index of [3, 0, 4, 1, 6, 5]) {
      const event = crossing.events[index]!;
      await legacy.run(event);
      await shadow.run(event);
    }
    await legacy.run(lastReceived);
    await Promise.all([shadow.run(lastReceived), shadow.run(lastReceived)]);
    await shadow.run(crossing.events[5]!);

    for (const scenario of [under, exact, withdrawn]) {
      for (const event of scenario.events) {
        if (scenario === under) await legacy.run(event);
        await shadow.run(event);
      }
    }
    const unavailable = withdrawn.events[1]!;
    await base.command('DELETE', `/v1/posts/${unavailable.subject}`, undefined);
    const withdrawnPost = await base.call('GET', `/v1/posts/${unavailable.subject}`);
    expect(withdrawnPost.response.status).toBe(200);
    expect(withdrawnPost.value?.post).toMatchObject({ id: unavailable.subject, removed: true, body: null });
    await shadow.run(unavailable);

    const bounded = createPublicationFrequencyShadowEffect(pool, routeKey, {
      now: () => preciseTime(origin, 80e6),
      observationLimit: 6,
    });
    for (const event of overflow.events) await bounded.run(event);
    const ageBound = createPublicationFrequencyShadowEffect(pool, routeKey, { now: () => preciseTime(origin, 120e6) });
    for (const event of age.events) await ageBound.run(event);

    const observations = async (boardId: string) =>
      (
        await pool.query<{ post_id: string }>(
          `SELECT post_id::text FROM content.publication_frequency_shadow_observation
           WHERE route=$1 AND board_id=$2 ORDER BY recorded_at,post_id`,
          [routeOf(boardId), boardId],
        )
      ).rows.map(({ post_id }) => post_id);
    const orderedCrossing = crossing.events.toSorted(
      (left, right) => left.time.localeCompare(right.time) || left.subject.localeCompare(right.subject),
    );
    const crossingAnchor = orderedCrossing[5]!;
    expect(await observations(crossing.boardId)).toEqual(orderedCrossing.map((event) => event.subject));
    expect(await observations(overflow.boardId)).toHaveLength(6);
    expect(await observations(age.boardId)).toEqual([age.events[1]!.subject, age.events[2]!.subject]);
    const coverage = await pool.query<{ reason: string }>(
      `SELECT DISTINCT reason FROM content.publication_frequency_shadow_coverage
       WHERE route=ANY($1::integer[]) AND count>0 ORDER BY reason`,
      [[routeOf(overflow.boardId), routeOf(age.boardId)]],
    );
    expect(coverage.rows.map(({ reason }) => reason)).toEqual(expect.arrayContaining(['future', 'late', 'overflow']));

    async function signals(boardId: string) {
      const { rows } = await pool.query<{
        event_id: string;
        post_id: string;
        thread_id: string;
        revision_id: string;
        recorded_at: string;
        baseline_signal: boolean;
      }>(
        `SELECT event_id::text,post_id::text,thread_id::text,revision_id::text,
                to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at,
                baseline_signal
         FROM content.publication_frequency_shadow_result WHERE route=$1 AND board_id=$2 AND state='signal'`,
        [routeOf(boardId), boardId],
      );
      return rows;
    }
    expect(await signals(crossing.boardId)).toEqual([]);
    await settlePublicationShadowDuePage(pool, routeKey, undefined, { now: () => preciseTime(origin, 120e6 - 1) });
    expect(await signals(crossing.boardId)).toEqual([]);

    // The production work registration is loaded after the effects that populated the persisted due state.
    runtime = await startFrequencyWorker(base);
    expect(runtime.effects.filter(({ name }) => name === 'content_publication_frequency_shadow')).toHaveLength(1);
    const scheduleName = 'content.publication-frequency.shadow.every-minute';
    expect(await runtime.client.getSchedule(scheduleName)).toMatchObject({
      workflowName: 'content.publication-frequency.shadow',
      queueName: 'maintenance',
    });
    const wake = await runtime.client.triggerSchedule(scheduleName);
    await wake.getResult();

    function anchor(event: PublishedEvent, baselineSignal: boolean) {
      const { threadId, revisionId } = event.data as { threadId: string; revisionId: string };
      return {
        event_id: event.id,
        post_id: event.subject,
        thread_id: threadId,
        revision_id: revisionId,
        recorded_at: event.time,
        baseline_signal: baselineSignal,
      };
    }
    expect(await signals(crossing.boardId)).toEqual([anchor(crossingAnchor, false)]);
    expect(await signals(under.boardId)).toEqual([anchor(under.events[5]!, true)]);
    expect(await signals(exact.boardId)).toEqual([]);
    expect(await signals(withdrawn.boardId)).toEqual([]);
    expect(await signals(overflow.boardId)).toEqual([]);
    expect(
      (
        await pool.query<{ state: string }>(
          `SELECT state FROM content.publication_frequency_shadow_result
           WHERE route=$1 AND board_id=$2 AND state='incomplete'`,
          [routeOf(overflow.boardId), overflow.boardId],
        )
      ).rows,
    ).not.toHaveLength(0);
    await settlePublicationShadowDuePage(pool, routeKey);
    expect(await signals(crossing.boardId)).toEqual([anchor(crossingAnchor, false)]);

    await pool.query(
      `INSERT INTO access.resource_grant
       (route,resource_id,subject_id,action,valid,transaction_id)
       VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
      [routeOf(crossing.realmId), crossing.realmId, base.other.accountId, crypto.randomUUID()],
    );
    const path = `/v1/publication-places/${crossing.realmId}/moderation/publicationSignals?kind=discussion`;
    const queue = await base.call('GET', path, { bearer: base.other.bearer });
    expect(queue.response.status).toBe(200);
    expect(queue.value).toEqual({ state: 'pending', items: [], nextCursor: null, viewer: { markReviewed: 'denied' } });
    expect((await base.call('GET', path)).response.status).toBe(401);
    expect(
      (await pool.query('SELECT 1 FROM content.report WHERE target_id=$1', [crossingAnchor.subject])).rowCount,
    ).toBe(0);
  } finally {
    try {
      await runtime?.stop();
    } finally {
      await base.system.close();
    }
  }
}, 180_000);

async function waitForFrequencyCondition(condition: () => Promise<boolean>, label: string, timeout: number) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await Bun.sleep(25);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

test('the Content erasure participant drains the Board shadow while a previous permit is in flight', async () => {
  const base = await createReactionRelayBase();
  const { pool } = base.system.database;
  const routeKey = base.system.routeKey;
  const boardId = base.mainBoardId;
  const boardRoute = routeOf(boardId)!;
  let runtime: Awaited<ReturnType<typeof startFrequencyWorker>> | undefined;
  try {
    const auth = accountDeletionRuntime(base.system);
    let author = await auth.person();
    while (partitionOf(routeOf(author.accountId)!) === partitionOf(boardRoute)) author = await auth.person();
    const authorRoute = routeOf(author.accountId)!;
    expect(partitionOf(authorRoute)).not.toBe(partitionOf(boardRoute));
    await installRealmMember(pool, base.mainTarget.realmId, author.accountId);
    await seedGovernanceAuthority(pool, boardRoute, base.mainTarget.realmId, author.accountId, ['thread:create']);

    const origin = Math.floor(Date.now() / 60_000) * 60_000 - 4 * 60_000;
    const events: CloudEvent[] = [];
    try {
      for (const offset of [47e6, 52e6, 58e6, 62e6, 67e6, 71e6, 72e6]) {
        let key = crypto.randomUUID();
        while (
          [authorRoute, boardRoute].some(
            (route) => partitionOf(threadTarget(routeKey, author.accountId, key).route) === partitionOf(route),
          )
        ) {
          key = crypto.randomUUID();
        }
        const time = preciseTime(origin, offset);
        await pinPublicationTime(pool, time);
        const { thread } = await base.command<{ thread: { id: string; firstPost: { id: string } } }>(
          'POST',
          '/v1/threads',
          {
            title: 'Publication before account deletion',
            body: fromPlainText('A genuine first publication on this Board'),
            licence: 'CC0-1.0',
            subjectIds: [],
            placeId: base.mainTarget.realmId,
            visibility: 'published',
          },
          { bearer: author.bearer, key },
        );
        expect(new Set([authorRoute, boardRoute, routeOf(thread.id)!].map(partitionOf)).size).toBe(3);
        events.push(await precisePublishedEvent(pool, thread.firstPost.id, time));
      }
    } finally {
      await pool.query('ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT now()');
    }

    const shadow = createPublicationFrequencyShadowEffect(pool, routeKey, { now: () => preciseTime(origin, 80e6) });
    for (const event of events.slice(0, -1)) await shadow.run(event);
    await settlePublicationShadowDuePage(pool, routeKey, undefined, { now: () => preciseTime(origin, 191e6) });
    const scopedRows = async () =>
      (
        await pool.query<{ groups: number; observations: number; results: number; locators: number }>(
          `SELECT (SELECT count(*)::int FROM content.publication_frequency_shadow_group
                 WHERE route=$1 AND board_id=$2) AS groups,
                (SELECT count(*)::int FROM content.publication_frequency_shadow_observation
                 WHERE route=$1 AND board_id=$2) AS observations,
                (SELECT count(*)::int FROM content.publication_frequency_shadow_result
                 WHERE route=$1 AND board_id=$2) AS results,
                (SELECT count(*)::int FROM content.publication_frequency_shadow_locator
                 WHERE route=$3 AND account_id=$4 AND board_route=$1 AND board_id=$2) AS locators`,
          [boardRoute, boardId, authorRoute, author.accountId],
        )
      ).rows[0]!;
    expect(await scopedRows()).toMatchObject({ groups: 1, observations: 6, locators: 1 });
    expect((await scopedRows()).results).toBeGreaterThan(0);

    const held = await pool.connect();
    const inFlightEvent = events.at(-1)!;
    let inFlight: Promise<unknown> | undefined;
    try {
      await held.query('BEGIN');
      const {
        rows: [locker],
      } = await held.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      expect(
        (
          await held.query(
            `SELECT 1 FROM content.publication_frequency_shadow_group WHERE route=$1 AND board_id=$2 FOR UPDATE`,
            [boardRoute, boardId],
          )
        ).rowCount,
      ).toBe(1);
      inFlight = shadow.run(inFlightEvent).then(
        () => undefined,
        (error: unknown) => error,
      );
      await waitForFrequencyCondition(
        async () =>
          (
            await pool.query<{ blocked: boolean }>(
              `SELECT EXISTS(SELECT 1 FROM pg_stat_activity
             WHERE $1=ANY(pg_blocking_pids(pid)) AND query LIKE '%publication_frequency_shadow_group%') AS blocked`,
              [locker!.pid],
            )
          ).rows[0]!.blocked,
        'a reserved writer to wait at the Board',
        10_000,
      );

      await deletePersona({ version: 1, pool, auth: auth.auth }, author);
      const {
        rows: [tombstone],
      } = await pool.query<{
        id: string;
        partition_no: number;
        epoch: number;
        position: string;
        recorded_at: string;
        data: unknown;
      }>(
        `SELECT id,partition_no,epoch,position::text,
           to_char(recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at,
           data FROM core.outbox
         WHERE subject=$1 AND type='com.rezics.access.account-tombstoned.v1'`,
        [author.accountId],
      );
      if (!tombstone) throw new Error('Native Auth deletion did not commit its tombstone');
      runtime = await startFrequencyWorker(base);
      await createAccountErasureEffect({ client: runtime.client, pool }).run({
        specversion: '1.0',
        id: tombstone.id,
        source: `urn:rezics:log:${tombstone.partition_no}.${tombstone.epoch}`,
        sequence: tombstone.position.padStart(19, '0'),
        subject: author.accountId,
        type: 'com.rezics.access.account-tombstoned.v1',
        time: tombstone.recorded_at,
        datacontenttype: 'application/json',
        data: tombstone.data,
      });
      await waitForFrequencyCondition(
        async () =>
          (
            await pool.query(
              `SELECT 1 FROM content.erasure_fence WHERE route=$1 AND account_id=$2 AND closed_at IS NOT NULL`,
              [authorRoute, author.accountId],
            )
          ).rowCount === 1,
        'the Content account fence to close',
        10_000,
      );

      // A fresh delivery through the same published source must return without waiting on the held Board row.
      await shadow.run(inFlightEvent);
    } finally {
      try {
        await held.query('ROLLBACK');
      } finally {
        held.release();
      }
      await inFlight;
    }
    const originalOutcome = await inFlight;
    if (originalOutcome !== undefined) expect(classifyUnavailability(originalOutcome)).toBe('deadline');
    await waitForFrequencyCondition(
      async () => (await readErasureStatus(pool, author.accountId))?.participants.content?.outcome === 'erased',
      'the Content erasure acknowledgement',
      100_000,
    );

    const empty = { groups: 0, observations: 0, results: 0, locators: 0 };
    expect(await scopedRows()).toEqual(empty);
    await shadow.run(inFlightEvent);
    await settlePublicationShadowDuePage(pool, routeKey);
    expect(await scopedRows()).toEqual(empty);
  } finally {
    try {
      await runtime?.stop();
    } finally {
      await base.system.close();
    }
  }
}, 180_000);

test('rapid first publication is idempotent and separately visible to a current board moderator', async () => {
  const base = await createReactionRelayBase();
  try {
    const { pool } = base.system.database;
    const { boardId, realmId } = base.mainTarget;
    const signals = `/v1/publication-places/${realmId}/moderation/publicationSignals`;
    const path = `${signals}?kind=discussion`;
    const clock = Math.ceil(Date.now() / 60_000) * 60_000 + 500;
    expect((await base.call('GET', path)).response.status).toBe(401);
    expect((await base.call('GET', path, { bearer: base.other.bearer })).response.status).toBe(404);

    const draft = await base.createThread(boardId, 'Unpublished traffic control', 'draft');
    expect(
      (
        await pool.query("SELECT 1 FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.post.published.v1'", [
          draft.postId,
        ])
      ).rowCount,
    ).toBe(0);
    const effect = createPublicationFrequencyEffect(pool, base.system.routeKey);
    let last: CloudEvent | undefined;
    let target: Awaited<ReturnType<typeof base.createThread>> | undefined;
    await pinPublicationTime(pool, preciseTime(Math.floor(Date.now() / 60_000) * 60_000, 0));
    try {
      for (let count = 1; count <= 7; count++) {
        await base.system.clock.setCommandTime(new Date(clock + count).toISOString());
        target = await base.createThread(boardId, 'Publication frequency control');
        const event = await publishedEvent(pool, target.postId);
        if (count === 6) last = event;
        await effect.run(event);
        await effect.run(event);
      }
    } finally {
      await pool.query('ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT now()');
    }
    if (!last) throw new Error('Threshold publication is missing');
    // Enabling the provider later cannot enroll a previously unconfigured signal.
    await createPublicationFrequencyEffect(pool, base.system.routeKey, true).run(last);
    expect(
      (
        await pool.query(
          `SELECT assessment_due_at, assessment_attempt FROM content.publication_frequency_signal
           WHERE route=$1 AND board_id=$2 AND signal_id=$3`,
          [routeOf(boardId), boardId, last.id],
        )
      ).rows,
    ).toEqual([{ assessment_due_at: null, assessment_attempt: 0 }]);
    const count = await pool.query<{ count: number }>(
      'SELECT cardinality(post_ids) AS count FROM content.publication_frequency_window WHERE board_id=$1',
      [boardId],
    );
    expect(count.rows).toEqual([{ count: 6 }]);

    await pool.query(
      `INSERT INTO access.resource_grant
       (route,resource_id,subject_id,action,valid,transaction_id)
       VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
      [routeOf(realmId), realmId, base.other.accountId, crypto.randomUUID()],
    );
    const visible = await base.call('GET', path, { bearer: base.other.bearer });
    expect(visible.response.status).toBe(200);
    expect(visible.response.headers.get('cache-control')).toBe('private, no-store');
    expect(visible.value).toEqual({
      state: 'pending',
      items: [
        {
          id: last.id,
          placeId: realmId,
          postId: last.subject,
          threadId: (last.data as { threadId: string }).threadId,
          revisionId: (last.data as { revisionId: string }).revisionId,
          detectedAt: expect.any(String),
          reviewedAt: null,
          kind: 'rapid_publication',
          threshold: 6,
          windowSeconds: 60,
        },
      ],
      nextCursor: null,
      viewer: { markReviewed: 'denied' },
    });
    expect(visible.text).not.toContain(base.author.accountId);
    expect(visible.text).not.toContain('Publication frequency control');
    expect(visible.text).not.toContain(target?.postId ?? '');
    expect((await base.call('GET', `${path}&cursor=forged`, { bearer: base.other.bearer })).response.status).toBe(400);

    const reviewKey = crypto.randomUUID();
    const readAsReviewer = async (query = '') => base.call('GET', path + query, { bearer: base.other.bearer });
    const reviewPath = (id: string) => `${signals}/${id}:markReviewed?kind=discussion`;
    const markPath = reviewPath(last.id);
    const mark = async (key = reviewKey, address = markPath) =>
      base.call('POST', address, { bearer: base.other.bearer, body: {}, key });
    expect((await base.call('POST', markPath, { body: {}, key: reviewKey })).response.status).toBe(401);
    expect((await mark()).response.status).toBe(403);
    expect((await readAsReviewer('&state=reviewed')).value).toEqual({
      state: 'reviewed',
      items: [],
      nextCursor: null,
      viewer: { markReviewed: 'denied' },
    });

    const writeGrant = [routeOf(realmId), realmId, base.other.accountId, crypto.randomUUID()];
    const grantWrite = () =>
      pool.query(
        `INSERT INTO access.resource_grant
         (route,resource_id,subject_id,action,valid,transaction_id)
         VALUES ($1,$2,$3,'moderation:takedown',tstzrange(NULL,NULL),$4)`,
        writeGrant,
      );
    await grantWrite();
    expect((await readAsReviewer()).value?.viewer).toEqual({ markReviewed: 'permitted' });
    expect((await mark(reviewKey, reviewPath(Bun.randomUUIDv7()))).response.status).toBe(404);
    const saved = await mark();
    expect(saved.response.status).toBe(200);
    expect(saved.response.headers.get('cache-control')).toBe('private, no-store');
    expect(saved.value).toEqual({ placeId: realmId, signalId: last.id, reviewedAt: expect.any(String) });
    expect((await mark()).value).toEqual(saved.value);
    expect((await mark(crypto.randomUUID())).response.status).toBe(409);
    expect((await readAsReviewer()).value?.items).toEqual([]);
    expect((await readAsReviewer('&state=reviewed')).value?.items).toEqual([
      { ...visible.value!.items[0], reviewedAt: saved.value!.reviewedAt },
    ]);

    const otherSignalIds = Array.from({ length: 11 }, () => Bun.randomUUIDv7());
    await pool.query(
      `INSERT INTO content.publication_frequency_signal
       (route,board_id,signal_id,post_id,thread_id,revision_id,detected_at,expires_at)
       SELECT route,board_id,other_id,post_id,thread_id,revision_id,detected_at,expires_at
       FROM content.publication_frequency_signal CROSS JOIN unnest($4::uuid[]) AS other(other_id)
       WHERE route=$1 AND board_id=$2 AND signal_id=$3`,
      [routeOf(boardId), boardId, last.id, otherSignalIds],
    );
    expect((await mark(reviewKey, reviewPath(otherSignalIds[0]!))).response.status).toBe(422);
    const pending = await readAsReviewer('&state=pending');
    expect(pending.value?.items).toHaveLength(10);
    expect(pending.value?.nextCursor).toEqual(expect.any(String));
    const cursor = encodeURIComponent(pending.value!.nextCursor);
    expect((await readAsReviewer(`&state=reviewed&cursor=${cursor}`)).response.status).toBe(400);
    expect((await readAsReviewer(`&state=pending&cursor=${cursor}`)).value?.items).toHaveLength(1);

    await pool.query(
      `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3
       AND action='moderation:takedown'`,
      writeGrant.slice(0, 3),
    );
    expect((await mark()).response.status).toBe(403);
    expect((await readAsReviewer('&state=reviewed')).value?.viewer).toEqual({ markReviewed: 'denied' });
    await grantWrite();
    await pool.query(
      `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3
      AND action='moderation:read_reports'`,
      [routeOf(realmId), realmId, base.other.accountId],
    );
    expect((await base.call('GET', path, { bearer: base.other.bearer })).response.status).toBe(404);
    expect((await mark()).response.status).toBe(404);

    const audit = await pool.query(
      `SELECT event.data, basis.actor_account_id, basis.client_id
       FROM core.outbox event JOIN editorial.write_basis basis
         USING (partition_no, epoch, position)
       WHERE event.subject=$1 AND event.type='com.rezics.content.moderation.publication-signal-reviewed.v1'`,
      [boardId],
    );
    expect(audit.rows).toEqual([
      { data: { boardId, signalId: last.id }, actor_account_id: base.other.accountId, client_id: expect.any(String) },
    ]);
    expect((await pool.query('SELECT 1 FROM content.report WHERE target_id=$1', [last.subject])).rowCount).toBe(0);
    expect(
      (
        await pool.query('SELECT visibility FROM content.post WHERE route=$1 AND post_id=$2', [
          routeOf(last.subject!),
          last.subject,
        ])
      ).rows,
    ).toEqual([{ visibility: 'published' }]);

    const tomorrow = new Date(clock + 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      await prunePublicationFrequencyPage(pool, 'publication_frequency_window', tomorrow, Date.now() + 30_000),
    ).toBeGreaterThanOrEqual(1);
    expect(
      await prunePublicationFrequencyPage(pool, 'publication_frequency_signal', tomorrow, Date.now() + 30_000),
    ).toBe(0);
    expect(
      await prunePublicationFrequencyPage(
        pool,
        'publication_frequency_signal',
        new Date(clock + 8 * 24 * 60 * 60 * 1000).toISOString(),
        Date.now() + 30_000,
      ),
    ).toBeGreaterThanOrEqual(1);
  } finally {
    await base.system.close();
  }
}, 120_000);

test('native assessment retries the same public signal, fences late results and withholds protected text', async () => {
  const base = await createReactionRelayBase();
  const { pool } = base.system.database;
  const databaseUrl = pool.options.connectionString!;
  let client: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  let worker: Awaited<ReturnType<typeof composeWork>> | undefined;
  try {
    const publicBoard = base.mainBoardId;
    const requests: unknown[] = [];
    const keys: (string | null)[] = [];
    const deliveries = new Map<string, CloudEvent>();
    const module = createContentWorkModule({
      readIdentityMappings: readTestRealmSubjectIdentityMappings,
      now: Date.now,
      async fetch(request) {
        expect(request.url).toBe('https://classifier.example.test/assess');
        requests.push(await request.json());
        keys.push(request.headers.get('idempotency-key'));
        if (requests.length === 1) return new Response(null, { status: 503 });
        if (requests.length === 2) {
          // The provider finishes after this attempt lost its lease.
          await pool.query(
            `UPDATE content.publication_frequency_signal SET assessment_due_at=statement_timestamp()
             WHERE route=$1 AND board_id=$2 AND signal_id=$3 AND assessment_attempt=2`,
            [routeOf(publicBoard), publicBoard, deliveries.get(publicBoard)!.id],
          );
          return Response.json({ category: 'none', confidence: 1 });
        }
        return Response.json({ category: 'spam', confidence: 0.93 });
      },
    });
    const env = workerTestEnv({
      KERNEL_ROUTE_KEY: Buffer.from(base.system.routeKey).toString('base64url'),
      CONTENT_TEST_COLLECTION_PARTITIONS: '0',
      CONTENT_MODERATION_CLASSIFIER_URL: 'https://classifier.example.test/assess',
      CONTENT_MODERATION_CLASSIFIER_TOKEN: 'fixture-token',
      CONTENT_MODERATION_CLASSIFIER_MODEL: 'fixture-model',
    });
    const registered: Effect[] = [];
    await DBOS.shutdown({ deregister: true });
    client = await createWorkClient(databaseUrl, pool);
    worker = await composeWork(
      [
        {
          name: module.name,
          register(context) {
            return module.register({
              ...context,
              addEffects(effects) {
                registered.push(...effects);
                context.addEffects(effects);
              },
            });
          },
        },
      ],
      { databaseUrl, pool, client, env },
    );
    const frequency = registered.find((effect) => effect.name === 'content_publication_frequency');
    if (!frequency) throw new Error('Production publication frequency effect is absent');

    const clock = Math.ceil(Date.now() / 60_000) * 60_000 + 1_500;
    const protectedTarget = await base.createRealmTarget('Protected classifier board', 'protected', 'protected');
    await pinPublicationTime(pool, preciseTime(Math.floor(Date.now() / 60_000) * 60_000, 0));
    try {
      for (const boardId of [publicBoard, protectedTarget.boardId]) {
        for (let count = 1; count <= 6; count++) {
          await base.system.clock.setCommandTime(new Date(clock + count).toISOString());
          const target = await base.createThread(boardId, 'Triage sample');
          const event = await publishedEvent(pool, target.postId);
          await frequency.run(event);
          if (count === 6) deliveries.set(boardId, event);
        }
      }
    } finally {
      await pool.query('ALTER TABLE core.outbox ALTER COLUMN recorded_at SET DEFAULT now()');
    }
    const state = async (boardId: string, signalId: string) =>
      (
        await pool.query<{ pending: boolean; attempt: number; assessed: boolean }>(
          `SELECT assessment_due_at IS NOT NULL AS pending, assessment_attempt AS attempt,
                  assessment IS NOT NULL AS assessed
           FROM content.publication_frequency_signal WHERE route=$1 AND board_id=$2 AND signal_id=$3`,
          [routeOf(boardId), boardId, signalId],
        )
      ).rows[0];
    for (const [boardId, event] of deliveries)
      expect(await state(boardId, event.id)).toEqual({ pending: true, attempt: 0, assessed: false });
    const stale = Bun.randomUUIDv7();
    await pool.query(
      `INSERT INTO content.publication_frequency_signal
         (route,board_id,signal_id,post_id,thread_id,revision_id,detected_at,expires_at,assessment_due_at)
       SELECT route,board_id,$4,post_id,thread_id,revision_id,now()-interval '25 hours',expires_at,now()
       FROM content.publication_frequency_signal WHERE route=$1 AND board_id=$2 AND signal_id=$3`,
      [routeOf(publicBoard), publicBoard, deliveries.get(publicBoard)!.id, stale],
    );
    await worker.launch();
    for (const [boardId, last] of deliveries) {
      await waitForFrequencyCondition(
        async () => (await state(boardId, last.id))?.pending === false,
        'native publication assessment',
        30_000,
      );
      await frequency.run(last);
      expect(await state(boardId, last.id)).toEqual({
        pending: false,
        attempt: boardId === publicBoard ? 3 : 1,
        assessed: boardId === publicBoard,
      });
    }
    expect(await state(publicBoard, stale)).toEqual({ pending: false, attempt: 0, assessed: false });
    const oldJobs = await pool.query('SELECT 1 FROM dbos.workflow_status WHERE name=$1 LIMIT 1', [
      'content.moderation.assess-publication',
    ]);
    expect(oldJobs.rows).toHaveLength(0);
    expect(keys[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(keys).toEqual([keys[0], keys[0], keys[0]]);
    const sample = { policy: 'public-post-v1', model: 'fixture-model', text: 'Triage sample first post' };
    expect(requests).toEqual([sample, sample, sample]);

    await pool.query(
      `INSERT INTO access.resource_grant
       (route,resource_id,subject_id,action,valid,transaction_id)
       VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
      [routeOf(base.mainTarget.realmId), base.mainTarget.realmId, base.other.accountId, crypto.randomUUID()],
    );
    const visible = await base.call(
      'GET',
      `/v1/publication-places/${base.mainTarget.realmId}/moderation/publicationSignals?kind=discussion`,
      {
        bearer: base.other.bearer,
      },
    );
    expect(visible.response.status).toBe(200);
    expect(visible.value?.items[0]?.assessment).toEqual({
      category: 'spam',
      confidence: 0.93,
      disposition: 'prioritize',
      model: 'fixture-model',
      policy: 'public-post-v1',
      assessedAt: expect.any(String),
    });
    expect(visible.text).not.toContain('Triage sample');
  } finally {
    try {
      await worker?.shutdown();
    } finally {
      try {
        await client?.close();
      } finally {
        await base.system.close();
      }
    }
  }
}, 120_000);
