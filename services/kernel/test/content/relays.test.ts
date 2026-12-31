import { recordDiscussionPost, replayDiscussionEvents, seedDiscussionPlace } from './support/discussion-place-seed.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { fromPlainText, serializeDocument } from '@rezics/document';
import pg from 'pg';
import { runCommand, type CommandEvent } from '../../src/command/command.ts';
import { readBoardCandidates } from '../../src/content/board-projection.ts';
import { coordinateContentEffect } from '../../src/content/effect-source.ts';
import { contentEffects, createMediaEffects, createUrlImportEffect } from '../../src/content/relays.ts';
import {
  CONTENT_QUEUES,
  CONTENT_WORKFLOWS,
  MEDIA_WORK_EVENTS,
  contentWorkSource,
  contentWorkWorkflowId,
} from '../../src/content/work-contract.ts';
import { createPool } from '../../src/database/pool.ts';
import { registerEffects, relayEffects, type Effect } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { readBatch, readCommittedProjectionEnvelope, type CloudEvent, type Envelope } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { startWorker } from '../../src/worker.ts';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkModule } from '../../src/work/registry.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(url);
const admin = new pg.Pool({ connectionString: url, max: 2 });
let client: WorkClient;
let workerTemplateUrl = process.env.CONTENT_EFFECT_TEMPLATE;
let templateAdmin: pg.Pool | undefined;
let templateName: string | undefined;
beforeAll(async () => {
  if (!workerTemplateUrl) {
    const source = new URL(url);
    const template = decodeURIComponent(source.pathname.slice(1)).replaceAll('"', '""');
    source.pathname = '/postgres';
    templateAdmin = new pg.Pool({ connectionString: source.href });
    templateName = `content_effect_template_${crypto.randomUUID().replaceAll('-', '')}`;
    await templateAdmin.query(`CREATE DATABASE ${templateName} TEMPLATE "${template}"`);
    source.pathname = `/${templateName}`;
    workerTemplateUrl = source.href;
  }
  client = await createWorkClient(url);
  for (const [name, options] of Object.entries(WORK_QUEUES)) await client.registerQueue(name, options);
});
afterAll(async () => {
  await client?.close();
  await Promise.all([pool.end(), admin.end()]);
  if (templateAdmin) {
    await templateAdmin.query(`DROP DATABASE ${templateName}`);
    await templateAdmin.end();
  }
});

let nextPartition = 2500;
const freshPartition = () => nextPartition++;
const uploaded = (partition: number) => ({
  mediaId: newId(partition * 16),
  containerId: newId(partition * 16),
  actorId: newId(16),
});

async function append(partition: number, events: CommandEvent[], db = pool): Promise<Envelope> {
  const result = await runCommand(db, { maintenance: true, partition }, async () => ({ value: null, events }));
  const consumer = `capture_${crypto.randomUUID().replaceAll('-', '')}`;
  await db.query('INSERT INTO core.consumer_checkpoint (partition_no,consumer,epoch,position) VALUES ($1,$2,$3,$4)', [
    partition,
    consumer,
    result.position === 1n ? null : result.epoch,
    result.position - 1n,
  ]);
  let envelope: Envelope | undefined;
  await readBatch(db, {
    consumer,
    partition,
    envelopes: 1,
    apply: async (batch) => {
      envelope = batch[0];
    },
  });
  if (!envelope) throw new Error('Native command envelope was not read');
  return envelope;
}

function effectFor(event: CloudEvent, db = pool, work = client): Effect {
  const matches = contentEffects(db, work, readTestRealmSubjectIdentityMappings).filter((effect) =>
    effect.types.includes(event.type),
  );
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

async function row(id: string, db = admin) {
  const stored = (
    await db.query(
      `SELECT ws.*, wi.inputs AS durable_inputs FROM dbos.workflow_status ws
     LEFT JOIN dbos.workflow_input wi USING (workflow_uuid) WHERE ws.workflow_uuid=$1`,
      [id],
    )
  ).rows[0];
  if (stored) stored.inputs = JSON.stringify(JSON.parse(stored.durable_inputs ?? stored.inputs).json);
  return stored;
}

async function until(condition: () => Promise<boolean>) {
  const deadline = Date.now() + 15_000;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('Native worker did not catch up');
    await Bun.sleep(10);
  }
}

async function appendMalformed(partition: number, type: string, data: unknown) {
  const advanced = await admin.query(
    'UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING epoch,position',
    [partition],
  );
  const state = advanced.rows[0];
  if (!state) throw new Error(`Missing partition ${partition}`);
  await admin.query(
    `INSERT INTO core.outbox (partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
     VALUES ($1,$2,0,1,$3,$4,$5,$6,$7)`,
    [partition, state.position, state.epoch, crypto.randomUUID(), type, crypto.randomUUID(), JSON.stringify(data)],
  );
}

test('URL imports enter their own queue atomically and converge with legacy delivery in either order', async () => {
  const partition = freshPartition();
  const effect = createUrlImportEffect(pool, client);
  const [first, second] = [uploaded(partition).mediaId, uploaded(partition).mediaId];
  const envelope = await append(partition, [
    { type: 'com.rezics.subject.created.v1', data: { id: newId(16) } },
    ...[first, second].map((mediaId) => ({ type: effect.types[0]!, subject: mediaId, data: { mediaId } })),
  ]);
  const firstId = contentWorkWorkflowId(envelope, 1, 'importFromUrl', first);
  const secondId = contentWorkWorkflowId(envelope, 2, 'importFromUrl', second);
  const failure = new Error('Admission interrupted');
  let interrupt = true;
  const effects = registerEffects(
    [
      {
        ...effect,
        async admit(tx, event) {
          await effect.admit(tx, event);
          if (interrupt) throw failure;
        },
      },
    ],
    pool,
  );
  const checkpoint = () =>
    admin.query("SELECT position FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer='effects'", [
      partition,
    ]);
  const consumers = () =>
    admin.query(
      'SELECT state, workflow_id FROM core.history_event_consumer WHERE partition_no=$1 AND consumer=$2 ORDER BY event_seq',
      [partition, effect.name],
    );
  await expect(relayEffects(pool, effects, partition)).rejects.toBe(failure);
  expect(await row(firstId)).toBeUndefined();
  expect((await consumers()).rows).toEqual([]);
  expect((await checkpoint()).rows).toEqual([{ position: '0' }]);

  await effect.run(envelope.events[2]!);
  expect(await row(secondId)).toMatchObject({ status: 'ENQUEUED' });
  interrupt = false;
  expect(await relayEffects(pool, effects, partition)).toEqual({
    status: 'read',
    envelopes: 1,
    position: envelope.position,
  });
  expect(await row(firstId)).toMatchObject({ status: 'ENQUEUED' });
  await effect.run(envelope.events[1]!);
  expect((await checkpoint()).rows).toEqual([{ position: envelope.position.toString() }]);
  const outerIds = [1, 2].map((index) => effectWorkflowId(envelope, index, 'content_url_import'));
  expect((await consumers()).rows).toEqual(outerIds.map((workflow_id) => ({ state: 'transferred', workflow_id })));
  const jobs = await admin.query<{ workflow_uuid: string }>(
    'SELECT workflow_uuid FROM dbos.workflow_status WHERE workflow_uuid LIKE $1 ORDER BY workflow_uuid',
    [`fx:${envelope.epoch}:${partition}:${envelope.position}:%`],
  );
  expect(jobs.rows.map(({ workflow_uuid }) => workflow_uuid)).toEqual([firstId, secondId]);
  for (const [id, index, mediaId] of [
    [firstId, 1, first],
    [secondId, 2, second],
  ] as const) {
    expect(await row(id)).toMatchObject({
      status: 'ENQUEUED',
      name: CONTENT_WORKFLOWS.importFromUrl,
      queue_name: CONTENT_QUEUES.importFromUrl,
      queue_partition_key: String(partition),
      inputs: JSON.stringify([{ mediaId, source: contentWorkSource(envelope, index) }]),
    });
  }
});

test('malformed, unanchored, wrong and unknown closed events are rejected without guessing a position or event index', async () => {
  const partition = freshPartition();
  const envelope = await append(partition, [
    { type: MEDIA_WORK_EVENTS.image, data: uploaded(partition) },
    { type: MEDIA_WORK_EVENTS.image, data: uploaded(partition) },
  ]);
  const [event, sibling] = envelope.events;
  if (!event || !sibling) throw new Error('Missing uploaded media originals');
  const received: string[] = [];
  const record = async (mediaId: string) => {
    received.push(mediaId);
  };
  const effect = createMediaEffects(pool, { image: record, purge: record }).find(({ types }) =>
    types.includes(event.type),
  )!;
  for (const change of [
    { source: `urn:rezics:log:0${partition}.${envelope.epoch}` },
    { source: `urn:rezics:log:${partition}.0` },
    { source: 'urn:rezics:log:4096.1' },
    { source: `urn:rezics:log:${partition}.2147483648` },
    { sequence: '1' },
    { sequence: '0000000000000000000' },
    { sequence: '9223372036854775808' },
    { id: 'invalid' },
    { id: crypto.randomUUID() },
    { id: sibling.id },
    { data: sibling.data },
    { sequence: (envelope.position + 1n).toString().padStart(19, '0') },
    { source: `urn:rezics:log:${partition + 1}.1` },
    { type: 'com.rezics.content.unknown.v1' },
    { data: { ...(event.data as object), body: 'private authored bytes' } },
    { type: 'com.rezics.subject.created.v1', data: { id: newId(16) } },
  ])
    await expect(effect.run({ ...event, ...change } as CloudEvent)).rejects.toThrow();
  expect(received).toEqual([]);
  await effect.run(event);
  expect(received).toEqual([(event.data as { mediaId: string }).mediaId]);
  for (const [type, data, reason] of [
    ['com.rezics.content.unknown.v1', {}, 'unknown_type'],
    ['com.rezics.content.media.uploaded.v1', { ...uploaded(partition), body: 'private' }, 'invalid_data'],
  ] as const) {
    const broken = freshPartition();
    await appendMalformed(broken, type, data);
    expect(
      await readBatch(pool, {
        consumer: 'effects',
        partition: broken,
        apply: async () => {
          throw new Error('Poison delivered');
        },
      }),
    ).toEqual({ status: 'stopped', reason, envelopes: 0, position: 0n });
  }
});

test('author erasure binds the validated native requested event before enqueue and survives enqueue failure', async () => {
  const partition = freshPartition();
  const route = partition * 16;
  const operationId = newId(route);
  const threadId = newId(route);
  const anchorPostId = newId(route);
  const revisionId = newId(route);
  const authorId = newId(16);
  const anchorBody = Buffer.from(serializeDocument(fromPlainText('Relay author erasure fixture')));
  const setup = await admin.connect();
  try {
    await setup.query('BEGIN');
    const { policyId, realmId } = await seedDiscussionPlace(setup, route, authorId);
    await setup.query(
      `INSERT INTO content.thread
        (route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id, publication_place_id)
       VALUES ($1,$2,$3,$4,'Fixture','published',1,$5,$6)`,
      [route, threadId, authorId, policyId, crypto.randomUUID(), realmId],
    );
    await setup.query(
      `INSERT INTO content.post
        (route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
       VALUES ($1,$2,$3,$4,$5,'published',1,$6)`,
      [route, threadId, anchorPostId, authorId, revisionId, crypto.randomUUID()],
    );
    await setup.query(
      `INSERT INTO content.revision
        (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
       VALUES ($1,$2,$3,$4,$5,sha256($5),'Relay author erasure fixture','CC0-1.0','{}',$6,'available',$7)`,
      [route, threadId, anchorPostId, revisionId, anchorBody, policyId, crypto.randomUUID()],
    );
    await setup.query(
      `INSERT INTO content.operation
        (route,operation_id,initiator_account_id,author_account_id,thread_id,anchor_post_id,actor_kind,actor_account_id,
         actor_client_id,actor_scopes,actor_authn_epoch,empty_scope,requested_at,recorded_transaction_id)
       VALUES ($1,$2,$3,$3,$4,$5,'account',$3,'rezics-web',ARRAY['content:write'],1,true,now(),$6)`,
      [route, operationId, authorId, threadId, anchorPostId, crypto.randomUUID()],
    );
    await setup.query('COMMIT');
  } finally {
    await setup.query('ROLLBACK');
    setup.release();
  }
  const envelope = await append(partition, [
    { type: 'com.rezics.subject.created.v1', data: { id: newId(16) } },
    { type: 'com.rezics.content.author-erasure.requested.v1', data: { operationId, threadId, authorId } },
  ]);
  const event = envelope.events[1]!;
  const id = contentWorkWorkflowId(envelope, 1, 'authorErase', operationId);
  const failing = await createWorkClient(url);
  await failing.close();
  await expect(effectFor(event, pool, failing).run(event)).rejects.toThrow();
  expect(
    (
      await admin.query(
        'SELECT native_workflow_id,source_event_index FROM content.operation WHERE route=$1 AND operation_id=$2',
        [route, operationId],
      )
    ).rows,
  ).toEqual([{ native_workflow_id: id, source_event_index: 1 }]);
  expect(await row(id)).toBeUndefined();
  await effectFor(event).run(event);
  await effectFor(event).run(event);
  expect(await row(id)).toMatchObject({
    status: 'ENQUEUED',
    name: CONTENT_WORKFLOWS.authorErase,
    inputs: JSON.stringify([{ operationId, source: contentWorkSource(envelope, 1) }]),
  });
  const wrong = await append(partition, [
    { type: event.type, data: { operationId, threadId: newId(route), authorId } },
  ]);
  await expect(effectFor(wrong.events[0]!).run(wrong.events[0]!)).rejects.toThrow();
  expect(await row(contentWorkWorkflowId(wrong, 0, 'authorErase', operationId))).toBeUndefined();
});

const workerTest =
  'module effects register through WorkContext.addEffects once in the sole worker and native retries project the correct partitions';
test(
  workerTest,
  async () => {
    if (process.env.CONTENT_EFFECT_CHILD !== '1') {
      const child = Bun.spawn([process.execPath, 'test', import.meta.path, '--test-name-pattern', `^${workerTest}$`], {
        env: { ...process.env, CONTENT_EFFECT_CHILD: '1', CONTENT_EFFECT_TEMPLATE: workerTemplateUrl },
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [code, output, errors] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      expect(code, `${output}\n${errors}`).toBe(0);
      return;
    }
    const databaseUrl = workerTemplateUrl!;
    const db = createPool(databaseUrl);
    const dbAdmin = new pg.Pool({ connectionString: databaseUrl });
    const register = spyOn(DBOS, 'registerWorkflow');
    const partition = 2700;
    const first = uploaded(partition);
    const second = uploaded(partition);
    const erased = { mediaId: newId(partition * 16), containerId: newId(partition * 16) };
    const rejected = { mediaId: newId(partition * 16), containerId: newId(partition * 16), decisionId: newId(16) };
    const originals = [
      { kind: 'purge', type: MEDIA_WORK_EVENTS.purge[0], data: erased },
      { kind: 'image', type: MEDIA_WORK_EVENTS.image, data: first },
      { kind: 'image', type: MEDIA_WORK_EVENTS.image, data: second },
      { kind: 'purge', type: MEDIA_WORK_EVENTS.purge[1], data: rejected },
    ] as const;
    const attempts = new Map<string, { kind: string; mediaId: string; state: string | undefined }[]>();
    async function deliver(kind: 'image' | 'purge', mediaId: string) {
      const workflow = DBOS.workflowID;
      if (!workflow) throw new Error('Media delivery requires a running effect');
      const { rows } = await dbAdmin.query<{ state: string }>(
        'SELECT state FROM core.history_event_consumer WHERE workflow_id=$1',
        [workflow],
      );
      const calls = attempts.get(workflow) ?? [];
      calls.push({ kind, mediaId, state: rows[0]?.state });
      attempts.set(workflow, calls);
      if (mediaId === first.mediaId && calls.length === 1) throw new Error('Interrupted image application');
    }
    let additions = 0;
    let effects: Effect[] = [];
    const module: WorkModule = {
      name: 'content_effect_fixture',
      register(context) {
        expect(DBOS.isInitialized()).toBe(false);
        const media = createMediaEffects(context.pool, {
          image: (mediaId) => deliver('image', mediaId),
          purge: (mediaId) => deliver('purge', mediaId),
        });
        effects = [...contentEffects(context.pool, context.client, readTestRealmSubjectIdentityMappings), ...media].map(
          (effect) => coordinateContentEffect(context.pool, effect),
        );
        context.addEffects(effects);
        additions++;
      },
    };
    let worker: Awaited<ReturnType<typeof startWorker>> | undefined;
    try {
      worker = await startWorker({ databaseUrl, poolSize: 10, executorId: 'content-effects-fixture' }, [module]);
      expect(additions).toBe(1);
      expect(register.mock.calls.filter((call) => call[1]?.name === 'effect')).toHaveLength(1);
      expect(register.mock.calls.map((call) => call[1]?.name)).toEqual(['effect']);
      expect(new Set(effects.map((effect) => effect.name)).size).toBe(effects.length);
      // Seed immutable source facts through native command/outbox fences. This
      // fixture composes only content effects; Auth owns a separate DBOS runtime.
      const actorId = newId(16);
      const place = await seedDiscussionPlace(dbAdmin, 0x7130, actorId);
      const { id: threadId } = await recordDiscussionPost(db, place, {
        route: 0x1234,
        author: actorId,
        text: 'Private opening',
        at: new Date().toISOString(),
      });
      const target = { kind: 'thread' as const, id: threadId };
      const reportId = newId(0x5678);
      const report = await runCommand(
        db,
        { maintenance: true, partition: partitionOf(0x5678) },
        async (tx, context) => {
          await tx.query(
            `INSERT INTO content.report
          (route,report_id,target_kind,target_id,reason,evidence,reporter_account_id,created_at,recorded_transaction_id)
          VALUES ($1,$2,'thread',$3,'spam','Private evidence',$4,now(),$5)`,
            [0x5678, reportId, threadId, actorId, context.transactionId],
          );
          return {
            value: { reportId },
            events: [
              {
                type: 'com.rezics.content.report.created.v1',
                subject: reportId,
                data: { reportId, targetKind: target.kind, targetId: target.id },
              },
            ],
          };
        },
      );
      const candidates = () => readBoardCandidates(db, place.policyId, null, 100);
      const reports = async () => ({
        entries: (
          await db.query<{ id: string }>(
            `SELECT report_id AS id FROM content.report_target
         WHERE route=$1 AND target_kind=$2 AND target_id=$3 ORDER BY report_id`,
            [routeOf(target.id), target.kind, target.id],
          )
        ).rows,
      });
      await until(async () => (await candidates()).candidates.some((candidate) => candidate.id === threadId));
      await until(async () => (await reports()).entries.some((entry) => entry.id === report.value.reportId));
      const threadPartition = partitionOf(routeOf(threadId)!);
      expect(partitionOf(routeOf(place.policyId)!)).not.toBe(threadPartition);
      expect(report.partition).not.toBe(threadPartition);
      const before = await candidates();
      const beforeReports = await reports();
      await replayDiscussionEvents(db, routeOf(threadId)!, threadId);
      const original = await readCommittedProjectionEnvelope(db, report, 1);
      if (!original?.events[0]) throw new Error('Missing committed report');
      await effects.find((effect) => effect.name === 'content_report_target')!.run(original.events[0]);
      expect((await candidates()).candidates).toEqual(before.candidates);
      expect((await reports()).entries).toEqual(beforeReports.entries);

      // Both uploads have the same position and type. Only their consumer receipts distinguish them.
      const envelope = await append(
        partition,
        originals.map(({ type, data }) => ({ type, data, subject: data.mediaId })),
        db,
      );
      const ids = originals.map(({ kind }, index) => effectWorkflowId(envelope, index, `content_media_${kind}`));
      await until(async () => {
        const result = await dbAdmin.query(
          "SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=ANY($1::text[]) AND status='SUCCESS'",
          [ids],
        );
        return result.rowCount === ids.length;
      });
      const { rows } = await dbAdmin.query(
        `SELECT c.partition_no,c.position::text,c.event_seq,c.consumer,c.state,c.coordinate_only,
                w.workflow_uuid,w.name,w.queue_name,w.queue_partition_key,COALESCE(i.inputs,w.inputs)::jsonb->'json' AS inputs,
                to_jsonb(w) AS status_copy,to_jsonb(i) AS input_copy,to_jsonb(o) AS output_copy,
                (SELECT jsonb_agg(to_jsonb(s)) FROM dbos.operation_outputs s
                 WHERE s.workflow_uuid=w.workflow_uuid) AS steps
         FROM dbos.workflow_status w
         LEFT JOIN dbos.workflow_input i USING (workflow_uuid)
         LEFT JOIN dbos.workflow_output o USING (workflow_uuid)
         LEFT JOIN core.history_event_consumer c ON c.workflow_id=w.workflow_uuid
         WHERE w.workflow_uuid LIKE $1 OR w.name IN ('content.image','content.purge')
         ORDER BY c.event_seq`,
        [`fx:${envelope.epoch}:${partition}:${envelope.position}:%`],
      );
      expect(rows).toHaveLength(originals.length);
      const persisted = JSON.stringify(rows);
      for (const [index, { kind, type, data }] of originals.entries()) {
        const consumer = `content_media_${kind}`;
        const { id, source, sequence } = envelope.events[index]!;
        const workflow = ids[index]!;
        expect(rows[index]).toMatchObject({
          partition_no: partition,
          position: envelope.position.toString(),
          event_seq: index,
          consumer,
          state: 'completed',
          coordinate_only: true,
          workflow_uuid: workflow,
          name: 'effect',
          queue_name: CONTENT_QUEUES[kind],
          queue_partition_key: kind === 'image' ? `${consumer}:${partition}` : null,
        });
        expect(rows[index].inputs).toEqual([consumer, { source, sequence, type }]);
        const call = { kind, mediaId: data.mediaId, state: 'open' };
        expect(attempts.get(workflow)).toEqual(data.mediaId === first.mediaId ? [call, call] : [call]);
        for (const value of [id, ...Object.values(data)]) expect(persisted).not.toContain(value);
      }
      expect(
        (await dbAdmin.query("SELECT DISTINCT consumer FROM core.consumer_checkpoint WHERE consumer LIKE 'content_%'"))
          .rows,
      ).toEqual([]);
    } finally {
      register.mockRestore();
      await worker?.stop();
      await dbAdmin.end();
      await db.end();
    }
  },
  60_000,
);
