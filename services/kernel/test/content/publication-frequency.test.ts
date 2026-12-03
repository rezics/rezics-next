import { expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { createPublicationFrequencyEffect } from '../../src/content/publication-frequency.ts';
import { prunePublicationFrequencyPage } from '../../src/content/publication-frequency-retention.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import type { Effect } from '../../src/events/effects.ts';
import { routeOf } from '../../src/route/route.ts';
import { createContentWorkModule } from '../../src/content/register.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { composeWork } from '../../src/work/registry.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';

async function publishedEvent(db: Pool, postId: string): Promise<CloudEvent> {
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
  const observed: string[] = [];
  const effect = createPublicationFrequencyEffect(pool, base.system.routeKey, async (signal) => {
    observed.push(signal.id);
  });

  try {
    const scenarios = [];
    for (const cohort of cohorts) {
      const boardId =
        cohort.name === 'aligned'
          ? base.mainBoardId
          : (await base.createRealmTarget(`Frequency comparison ${cohort.name}`, 'public')).boardId;
      scenarios.push({ ...cohort, boardId, events: [] as CloudEvent[] });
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
      const { boardId, events } = cohort;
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
      expect(buckets).toEqual(cohort.bucketCounts);
      cohortsObserved[cohort.name] = { distinct, spanMs, buckets };
      await pool.query(
        `INSERT INTO access.resource_grant
         (route,resource_id,subject_id,action,valid,transaction_id)
         VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
        [routeOf(boardId), boardId, base.other.accountId, crypto.randomUUID()],
      );
      const list = await base.call('GET', `/v1/boards/${boardId}/moderation/publicationSignals`, {
        bearer: base.other.bearer,
      });
      expect(list.response.status).toBe(200);
      expect(list.value?.items.map((signal: { id: string }) => signal.id)).toEqual(
        cohort.name === 'aligned' ? [events.at(-1)!.id] : [],
      );
      expect(list.text).not.toContain('Ferry reading notes');
    }
    expect(observed).toEqual([scenarios[0]!.events.at(-1)!.id]);
    console.info('Publication frequency comparison:', JSON.stringify({ cohorts: cohortsObserved, nativeSignals: 1 }));
  } finally {
    await base.system.close();
  }
}, 120_000);

test('rapid first publication is idempotent and separately visible to a current board moderator', async () => {
  const base = await createReactionRelayBase();
  try {
    const { pool } = base.system.database;
    const { mainBoardId: boardId } = base;
    const path = `/v1/boards/${boardId}/moderation/publicationSignals`;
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
    const delivered: string[] = [];
    const effect = createPublicationFrequencyEffect(pool, base.system.routeKey, async (signal) => {
      delivered.push(signal.id);
      if (delivered.length === 1) throw new Error('Injected after-commit enqueue refusal');
    });
    let last: CloudEvent | undefined;
    let target: Awaited<ReturnType<typeof base.createThread>> | undefined;
    for (let count = 1; count <= 7; count++) {
      base.system.clock.setCommandTime(new Date(clock + count).toISOString());
      target = await base.createThread(boardId, 'Publication frequency control');
      const event = await publishedEvent(pool, target.postId);
      if (count === 6) {
        last = event;
        await expect(effect.run(event)).rejects.toThrow('Injected after-commit enqueue refusal');
      }
      await effect.run(event);
      await effect.run(event);
    }
    if (!last) throw new Error('Threshold publication is missing');
    expect(delivered).toEqual([last.id, last.id, last.id]);
    const count = await pool.query<{ count: number }>(
      'SELECT cardinality(post_ids) AS count FROM content.publication_frequency_window WHERE board_id=$1',
      [boardId],
    );
    expect(count.rows).toEqual([{ count: 6 }]);

    await pool.query(
      `INSERT INTO access.resource_grant
       (route,resource_id,subject_id,action,valid,transaction_id)
       VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
      [routeOf(boardId), boardId, base.other.accountId, crypto.randomUUID()],
    );
    const visible = await base.call('GET', path, { bearer: base.other.bearer });
    expect(visible.response.status).toBe(200);
    expect(visible.response.headers.get('cache-control')).toBe('private, no-store');
    expect(visible.value).toEqual({
      state: 'pending',
      items: [
        {
          id: last.id,
          boardId,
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
    expect((await base.call('GET', `${path}?cursor=forged`, { bearer: base.other.bearer })).response.status).toBe(400);

    const reviewKey = crypto.randomUUID();
    const readAsReviewer = async (query = '') => base.call('GET', path + query, { bearer: base.other.bearer });
    const markPath = `${path}/${last.id}:markReviewed`;
    const mark = async (key = reviewKey, address = markPath) =>
      base.call('POST', address, { bearer: base.other.bearer, body: {}, key });
    expect((await base.call('POST', markPath, { body: {}, key: reviewKey })).response.status).toBe(401);
    expect((await mark()).response.status).toBe(403);
    expect((await readAsReviewer('?state=reviewed')).value).toEqual({
      state: 'reviewed',
      items: [],
      nextCursor: null,
      viewer: { markReviewed: 'denied' },
    });

    const writeGrant = [routeOf(boardId), boardId, base.other.accountId, crypto.randomUUID()];
    const grantWrite = () =>
      pool.query(
        `INSERT INTO access.resource_grant
         (route,resource_id,subject_id,action,valid,transaction_id)
         VALUES ($1,$2,$3,'moderation:takedown',tstzrange(NULL,NULL),$4)`,
        writeGrant,
      );
    await grantWrite();
    expect((await readAsReviewer()).value?.viewer).toEqual({ markReviewed: 'permitted' });
    expect((await mark(reviewKey, `${path}/${Bun.randomUUIDv7()}:markReviewed`)).response.status).toBe(404);
    const saved = await mark();
    expect(saved.response.status).toBe(200);
    expect(saved.response.headers.get('cache-control')).toBe('private, no-store');
    expect(saved.value).toEqual({ boardId, signalId: last.id, reviewedAt: expect.any(String) });
    expect((await mark()).value).toEqual(saved.value);
    expect((await mark(crypto.randomUUID())).response.status).toBe(409);
    expect((await readAsReviewer()).value?.items).toEqual([]);
    expect((await readAsReviewer('?state=reviewed')).value?.items).toEqual([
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
    expect((await mark(reviewKey, `${path}/${otherSignalIds[0]}:markReviewed`)).response.status).toBe(422);
    const pending = await readAsReviewer('?state=pending');
    expect(pending.value?.items).toHaveLength(10);
    expect(pending.value?.nextCursor).toEqual(expect.any(String));
    const cursor = encodeURIComponent(pending.value!.nextCursor);
    expect((await readAsReviewer(`?state=reviewed&cursor=${cursor}`)).response.status).toBe(400);
    expect((await readAsReviewer(`?state=pending&cursor=${cursor}`)).value?.items).toHaveLength(1);

    await pool.query(
      `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3
       AND action='moderation:takedown'`,
      writeGrant.slice(0, 3),
    );
    expect((await mark()).response.status).toBe(403);
    expect((await readAsReviewer('?state=reviewed')).value?.viewer).toEqual({ markReviewed: 'denied' });
    await grantWrite();
    await pool.query(
      `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3
      AND action='moderation:read_reports'`,
      [routeOf(boardId), boardId, base.other.accountId],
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

test('the native worker returns public classification to the board moderator and withholds protected text', async () => {
  const base = await createReactionRelayBase();
  const { pool } = base.system.database;
  const databaseUrl = pool.options.connectionString!;
  let client: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  let worker: Awaited<ReturnType<typeof composeWork>> | undefined;
  try {
    const requests: unknown[] = [];
    const module = createContentWorkModule({
      readIdentityMappings: readTestRealmSubjectIdentityMappings,
      now: Date.now,
      async fetch(request) {
        expect(request.url).toBe('https://classifier.example.test/assess');
        requests.push(await request.json());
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
    await worker.launch();
    const frequency = registered.find((effect) => effect.name === 'content_publication_frequency');
    if (!frequency) throw new Error('Production publication frequency effect is absent');

    const clock = Math.ceil(Date.now() / 60_000) * 60_000 + 1_500;
    const protectedTarget = await base.createRealmTarget('Protected classifier board', 'protected', 'protected');
    const publicBoard = base.mainBoardId;
    for (const boardId of [publicBoard, protectedTarget.boardId]) {
      let last: CloudEvent | undefined;
      for (let count = 1; count <= 6; count++) {
        base.system.clock.setCommandTime(new Date(clock + count).toISOString());
        const target = await base.createThread(boardId, 'Triage sample');
        last = await publishedEvent(pool, target.postId);
        await frequency.run(last);
      }
      if (!last) throw new Error('Missing test publication');
      await client.retrieveWorkflow(`content.moderation.assess-publication:${last.id}`).getResult();
      await frequency.run(last);
    }
    expect(requests).toEqual([{ policy: 'public-post-v1', model: 'fixture-model', text: 'Triage sample first post' }]);

    await pool.query(
      `INSERT INTO access.resource_grant
       (route,resource_id,subject_id,action,valid,transaction_id)
       VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
      [routeOf(publicBoard), publicBoard, base.other.accountId, crypto.randomUUID()],
    );
    const visible = await base.call('GET', `/v1/boards/${publicBoard}/moderation/publicationSignals`, {
      bearer: base.other.bearer,
    });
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
