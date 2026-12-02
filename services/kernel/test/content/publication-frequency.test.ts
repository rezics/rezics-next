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
      items: [
        {
          id: last.id,
          boardId,
          postId: last.subject,
          threadId: (last.data as { threadId: string }).threadId,
          revisionId: (last.data as { revisionId: string }).revisionId,
          detectedAt: expect.any(String),
          kind: 'rapid_publication',
          threshold: 6,
          windowSeconds: 60,
        },
      ],
      nextCursor: null,
    });
    expect(visible.text).not.toContain(base.author.accountId);
    expect(visible.text).not.toContain('Publication frequency control');
    expect(visible.text).not.toContain(target?.postId ?? '');
    expect((await base.call('GET', `${path}?cursor=forged`, { bearer: base.other.bearer })).response.status).toBe(400);

    await pool.query(
      `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3
      AND action='moderation:read_reports'`,
      [routeOf(boardId), boardId, base.other.accountId],
    );
    expect((await base.call('GET', path, { bearer: base.other.bearer })).response.status).toBe(404);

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
