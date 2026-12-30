import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import {
  acknowledgeErasure,
  readErasureStatus,
  recordLateErasureItem,
  resolveRetention,
} from '../../src/access/erasure.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { nativeReceiptKeyCandidates } from '../../src/command/receipt-key.ts';
import { createAccountErasureEffect } from '../../src/content/account-erasure.ts';
import { purgeAccountStatementsPage } from '../../src/content/account-erasure-moderation.ts';
import { readLikedVersion } from '../../src/content/liked-read.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { beginSemanticErasure } from '../../src/semantic/account-erasure.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { accountDeletionRuntime, deletePersona, drainEffects } from '../support/account-deletion.ts';
import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './support/native-system.ts';
import { HIGH_RATE_OVERRIDES, seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { erasureFixture, type Person } from './support/erasure-fixture.ts';

setDefaultTimeout(360_000);
type OutboxRow = {
  partition_no: number;
  position: string;
  event_seq: number;
  epoch: number;
  id: string;
  type: string;
  subject: string | null;
  data: unknown;
  recorded_at: Date;
};

let system: NativeContentSystem;
let f: Awaited<ReturnType<typeof erasureFixture>>;

async function grant(person: Person, resourceId: string, actions: string[]) {
  const route = routeOf(resourceId)!;
  await seedGovernanceAuthority(system.database.pool, route, resourceId, person.accountId, actions);
}

async function erase(person: Person) {
  const runtime = accountDeletionRuntime(system);
  const result = await deletePersona({ version: 1, pool: system.database.pool, auth: runtime.auth }, person);
  await drainEffects(system.database.pool, partitionOf(routeOf(person.accountId)!), { deadlineMs: 120_000 });
  return result;
}

async function eventFor(accountId: string): Promise<CloudEvent> {
  const { rows } = await system.database.pool.query<OutboxRow>(
    `SELECT partition_no,position::text,event_seq,epoch,id::text,type,subject,data,recorded_at
     FROM core.outbox WHERE type='com.rezics.access.account-tombstoned.v1' AND data->>'accountId'=$1
     ORDER BY position DESC,event_seq LIMIT 1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) throw new Error('Committed tombstone event is missing');
  return {
    specversion: '1.0',
    id: row.id,
    source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
    type: row.type,
    ...(row.subject ? { subject: row.subject } : {}),
    time: row.recorded_at.toISOString(),
    datacontenttype: 'application/json',
    sequence: row.position.padStart(19, '0'),
    data: row.data,
  };
}

async function resumeParticipant(person: Person) {
  const url = system.database.pool.options.connectionString;
  if (!url) throw new Error('Native database URL is missing');
  const client = await createWorkClient(url);
  try {
    let step: string | undefined;
    await f.waitUntil(async () => {
      const { rows } = await system.database.pool.query<{ step: string }>(
        'SELECT step::text FROM content.account_erasure_progress WHERE route=$1 AND account_id=$2',
        [routeOf(person.accountId), person.accountId],
      );
      step = rows[0]?.step;
      return step !== undefined;
    }, `content erasure progress for ${person.accountId}`);
    await client.enqueue(
      {
        workflowName: 'content.account-erasure.step',
        queueName: 'governance',
        workflowID: `test-content-account-erasure-resume:${person.accountId}:${step}`,
        workflowIDReusePolicy: 'return-existing',
      },
      person.accountId,
      Number(step),
    );
  } finally {
    await client.close();
  }
}

beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL!, includeRetainedReactionSets: true },
    HIGH_RATE_OVERRIDES,
  );
  f = await erasureFixture(system, { label: 'Account', grant });
});

afterAll(async () => {
  try {
    await f?.close();
  } finally {
    await system?.close();
  }
});

test('deleting an account with content in every role leaves only its retained public contributions and acknowledges content erased', async () => {
  const person = await f.createPerson();
  await seedGovernanceAuthority(system.database.pool, routeOf(GLOBAL_CONTEXT)!, GLOBAL_CONTEXT, person.accountId, [
    'subject:create',
    'statement:propose',
    'reaction:set',
  ]);
  await f.grantMediaCreate(person);
  const published = await f.createThread(person, 'Retained authored contribution');
  await f.grantMediaCreate(person, published.id);
  const mediaAvatar = await f.upload(person, person.accountId, 'avatar');
  const standalone = await f.upload(person, published.id);
  const retainedMedia = await f.upload(person, published.id);
  await f.waitMediaReady(mediaAvatar);
  await f.waitMediaReady(standalone);
  await f.waitMediaReady(retainedMedia);
  await grant(person, published.id, ['post:create', 'thread:read']);
  await f.call(person, 'POST', `/v1/threads/${published.id}/posts`, {
    body: fromPlainText('Retained reply with image'),
    mediaIds: [retainedMedia],
    licence: 'CC0-1.0',
    subjectIds: [],
    parentId: published.firstPost.id,
  });
  const draft = await f.createThread(person, 'Draft contribution', 'draft');
  const otherThread = await f.createThread(f.staff(), 'Other account target');
  const targetPost = otherThread.firstPost.id;
  await grant(person, targetPost, ['report:create']);
  await f.call(person, 'PUT', `/v1/posts/${targetPost}/reaction`, { kind: 'like' });
  await f.call(person, 'POST', '/v1/reports', {
    target: { kind: 'post', id: targetPost },
    reason: 'other',
    evidence: `Private report evidence ${person.accountId}`,
  });
  await f.call(person, 'PUT', `/v1/subjects/${f.subjectId}/reaction`, { kind: 'like' });

  const field = await f.call<{ subject: { id: string; statements: Record<string, { id: string }[]> } }>(
    person,
    'POST',
    '/v1/subjects',
    {
      type: 'schema:Recipe',
      labels: { en: 'Erased authored field' },
      statements: {
        'schema:abstract': [
          {
            property: { id: 'schema:abstract' },
            value: {
              type: 'value',
              content: {
                document: fromPlainText('Authored field that is deleted before account erasure'),
                licence: 'CC-BY-4.0',
                language: 'en',
              },
            },
            references: [
              {
                parts: [
                  { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.test/field' } },
                ],
              },
            ],
          },
        ],
      },
    },
  );
  const fieldRow = (
    await system.database.pool.query<{ id: string; candidate: string }>(
      'SELECT id::text,candidate::text FROM content.authored_field WHERE route=$1 AND subject=$2',
      [routeOf(field.subject.id), field.subject.id],
    )
  ).rows[0]!;
  const abstractCandidate = field.subject.statements['schema:abstract']?.[0];
  if (!abstractCandidate) throw new Error('Native authored field is missing its abstract candidate');
  await seedGovernanceAuthority(system.database.pool, routeOf(GLOBAL_CONTEXT)!, GLOBAL_CONTEXT, f.staff().accountId, [
    'moderation:hide',
  ]);
  await f.call(f.staff(), 'POST', `/v1/subjects/${field.subject.id}/candidates/${abstractCandidate.id}:hide`, {
    reason: 'Private authored field',
  });

  await seedGovernanceAuthority(system.database.pool, routeOf(GLOBAL_CONTEXT)!, GLOBAL_CONTEXT, f.staff().accountId, [
    'reaction:set',
  ]);
  const otherVersion = await readLikedVersion(system.database.pool, { actorAccountId: f.staff().accountId });
  await f.call(f.staff(), 'PUT', `/v1/subjects/${f.subjectId}/reaction`, { kind: 'love' });
  const otherVersionAfterLike = await readLikedVersion(system.database.pool, { actorAccountId: f.staff().accountId });
  expect(otherVersionAfterLike).toBeGreaterThan(otherVersion);
  const version = await readLikedVersion(system.database.pool, { actorAccountId: person.accountId });
  expect(version).toBeGreaterThan(0n);

  await f.drainRelays();
  const erased = await erase(person);
  await f.waitParticipant(person, 'content', 'erased');
  await f.waitParticipant(person, 'delivery', 'erased');
  await f.drainRelays();

  const tombstone = await eventFor(person.accountId);
  const workClient = await createWorkClient(system.database.pool.options.connectionString!);
  try {
    await createAccountErasureEffect({ client: workClient }).run(tombstone);
  } finally {
    await workClient.close();
  }
  await f.drainRelays();

  const retainedRead = await f.call<{ post: { attribution: { displayName: string }; revisionId: string } }>(
    f.staff(),
    'GET',
    `/v1/posts/${published.firstPost.id}`,
  );
  expect(retainedRead.post.revisionId).toBe(published.firstPost.revisionId);
  expect(retainedRead.post.attribution).toEqual({ displayName: 'Deleted account' });
  expect(retainedRead.post).not.toHaveProperty('authorId');
  expect(JSON.stringify(retainedRead)).not.toContain(person.accountId);
  expect(
    (
      await system.database.pool.query('SELECT availability,author_erased FROM content.post WHERE post_id=$1', [
        published.firstPost.id,
      ])
    ).rows[0],
  ).toEqual({ availability: 'available', author_erased: true });
  expect(
    (await system.database.pool.query('SELECT availability,title FROM content.thread WHERE thread_id=$1', [draft.id]))
      .rows[0],
  ).toEqual({ availability: 'available', title: null });
  expect(
    (await system.database.pool.query('SELECT availability FROM content.post WHERE post_id=$1', [draft.firstPost.id]))
      .rows[0].availability,
  ).toBe('erased');
  expect(
    (await system.database.pool.query('SELECT body FROM content.authored_field WHERE id=$1', [fieldRow.id])).rows[0]
      .body,
  ).toBeNull();
  const fieldRead = await system.kernel.handle(
    new Request(`https://content.test/v1/documents/${fieldRow.id}`, {
      headers: { authorization: `Bearer ${f.staff().bearer}` },
    }),
  );
  expect(fieldRead.status).toBe(404);
  expect(
    (
      await system.database.pool.query(
        'SELECT evidence,reporter_account_id FROM content.report WHERE reporter_account_id IS NULL AND target_id=$1',
        [targetPost],
      )
    ).rows,
  ).toEqual(expect.arrayContaining([{ evidence: null, reporter_account_id: null }]));
  expect(
    (
      await system.database.pool.query('SELECT 1 FROM content.reaction WHERE route=$1 AND actor_account_id=$2', [
        routeOf(person.accountId),
        person.accountId,
      ])
    ).rows,
  ).toEqual([]);
  expect(
    (
      await system.database.pool.query(
        'SELECT 1 FROM content.reaction_liked_version WHERE route=$1 AND actor_account_id=$2',
        [routeOf(person.accountId), person.accountId],
      )
    ).rows,
  ).toEqual([]);
  expect(await readLikedVersion(system.database.pool, { actorAccountId: person.accountId })).toBe(0n);
  expect(
    (
      await system.database.pool.query('SELECT 1 FROM content.reaction WHERE route=$1 AND actor_account_id=$2', [
        routeOf(person.accountId),
        person.accountId,
      ])
    ).rows,
  ).toEqual([]);
  expect(await readLikedVersion(system.database.pool, { actorAccountId: f.staff().accountId })).toBe(
    otherVersionAfterLike,
  );
  expect(f.fake.objects.has(`m/${retainedMedia}/original`)).toBe(true);
  for (const id of [mediaAvatar, standalone])
    expect([...f.fake.objects.keys()].some((object) => object.startsWith(`m/${id}/`))).toBe(false);
  expect(new Date(erased.at).getTime()).toBeGreaterThan(0);
});

test('deleting an account with no content acknowledges content none', async () => {
  const person = await f.createPerson();
  await erase(person);
  await f.waitParticipant(person, 'content', 'none');
  await f.waitParticipant(person, 'delivery', 'none');
});

test('lost delivery progress survives a video coverage gap without reopening retirement', async () => {
  const person = await f.createPerson();
  const { pool } = system.database;
  const { accountId, at } = await deletePersona(
    { version: 1, pool, auth: accountDeletionRuntime(system).auth },
    person,
  );
  const route = routeOf(accountId)!;
  const cursor = { phase: 'fields', after: null };

  // Simulate a crash between the Access acknowledgement and the Content progress commit.
  await pool.query(
    `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
     ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
    [route, accountId],
  );
  await pool.query(
    `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,cursor,erased_at)
     VALUES ($1,$2,'uploads',12,$3,$4)`,
    [route, accountId, cursor, at],
  );
  await acknowledgeErasure({ pool }, { accountId, participant: 'delivery', outcome: 'none' });

  await pool.query('UPDATE core.partition_coverage SET ready=false WHERE singleton');
  try {
    await resumeParticipant(person);
    const resumed = () =>
      pool.query(
        'SELECT phase,cursor FROM content.account_erasure_progress WHERE route=$1 AND account_id=$2 AND step>12',
        [route, accountId],
      );
    await f.waitUntil(async () => (await resumed()).rowCount === 1, 'the interrupted delivery step to retry');
    expect((await resumed()).rows).toEqual([{ phase: 'uploads', cursor }]);
  } finally {
    await pool.query('SELECT core.refresh_partition_coverage()');
  }
  await resumeParticipant(person);
  await f.waitParticipant(person, 'content', 'none');
  await f.waitParticipant(person, 'delivery', 'none');
});

test('Memo alone requires Content erasure, including recent trash and held revisions', async () => {
  const person = await f.createPerson();
  const { pool } = system.database;
  const route = routeOf(person.accountId)!;
  const base = `/v1/accounts/${person.accountId}/knowledge/memos`;
  const create = (text: string) =>
    f.call<{ memoId: string; versionId: string }>(person, 'POST', base, { body: fromPlainText(text) });
  const held = await create('Held owner-only note');
  const live = await create('Private earlier revision');
  await f.call(person, 'PUT', `${base}/${live.memoId}`, {
    expectedVersionId: live.versionId,
    body: fromPlainText('Private replacement'),
    pinned: true,
    tags: ['Travel', 'Ideas'],
  });
  const trash = await create('Within the restore window');
  await f.call(person, 'POST', `${base}/${trash.memoId}:trash`, { expectedVersionId: trash.versionId });
  const hold = (enabled: boolean) =>
    pool.query('UPDATE content.knowledge_memo SET legal_hold=$3 WHERE route=$1 AND memo_id=$2', [
      route,
      held.memoId,
      enabled,
    ]);
  const residue = async () =>
    (
      await pool.query(
        `SELECT memo_id FROM content.knowledge_memo WHERE route=$1 AND owner_account_id=$2
         UNION ALL SELECT memo_id FROM content.knowledge_memo_tag WHERE route=$1 AND owner_account_id=$2
         UNION ALL SELECT memo_id FROM content.knowledge_memo_revision WHERE route=$1 AND memo_id=ANY($3::uuid[])`,
        [route, person.accountId, [held.memoId, live.memoId, trash.memoId]],
      )
    ).rows;
  expect(
    (await pool.query('SELECT 1 FROM content.knowledge_memo_tag WHERE route=$1 AND memo_id=$2', [route, live.memoId]))
      .rowCount,
  ).toBe(2);
  await hold(true);
  await erase(person);
  await f.waitUntil(async () => {
    const page = await pool.query(
      `SELECT 1 FROM content.account_erasure_progress
       WHERE route=$1 AND account_id=$2 AND phase='knowledge' AND cursor->>'phase'='memos'
         AND phase_pending AND content_found`,
      [route, person.accountId],
    );
    return page.rowCount === 1;
  }, 'held Memo to keep Content pending after unheld siblings drained');
  expect(await residue()).toEqual([{ memo_id: held.memoId }, { memo_id: held.memoId }]);
  expect((await readErasureStatus(pool, person.accountId))?.participants.content?.outcome).toBe('pending');
  await hold(false);
  await resumeParticipant(person);
  await f.waitParticipant(person, 'content', 'erased');
  expect(await residue()).toEqual([]);
});

test('Content erasure purges the deleted account’s private favorite and leaves another owner’s favorite intact', async () => {
  const person = await f.createPerson();
  const survivor = f.staff();
  const thread = await f.createThread(f.staff(), 'Thread shared by two favorite owners');
  for (const owner of [person, survivor]) {
    await grant(owner, GLOBAL_CONTEXT, ['gate:content_favorites']);
    await grant(owner, f.policyId, ['board:read']);
    await grant(owner, thread.id, ['thread:read']);
    await grant(owner, thread.firstPost.id, ['post:read']);
  }

  const path = '/v1/contentFavorites';
  const target = { family: 'thread', id: thread.id };
  const saved = await f.call<{ id: string }>(person, 'PUT', `${path}/target`, { target });
  const kept = await f.call<{ id: string }>(survivor, 'PUT', `${path}/target`, { target });
  await f.call(person, 'PATCH', `${path}/${saved.id}`, { note: 'Private note to erase', expectedNote: null });
  await f.call(survivor, 'PATCH', `${path}/${kept.id}`, { note: 'Private note to retain', expectedNote: null });

  const ownedRows = async (owner: Person) =>
    (
      await system.database.pool.query<{ id: string; note: string | null }>(
        'SELECT favorite_id::text AS id,note FROM content.favorite WHERE route=$1 AND account_id=$2',
        [routeOf(owner.accountId), owner.accountId],
      )
    ).rows;
  await f.call(person, 'POST', `${path}/${saved.id}/remove`, { expectedNote: 'Private note to erase' });
  const replacement = await f.call<{ id: string }>(person, 'PUT', `${path}/target`, { target });
  expect(await ownedRows(person)).toEqual(
    expect.arrayContaining([
      { id: saved.id, note: 'Private note to erase' },
      { id: replacement.id, note: null },
    ]),
  );

  await erase(person);
  await f.waitParticipant(person, 'content', 'erased');

  expect(await ownedRows(person)).toEqual([]);
  expect(await ownedRows(survivor)).toEqual([{ id: kept.id, note: 'Private note to retain' }]);
  expect(await f.call(survivor, 'GET', path)).toMatchObject({
    entries: [{ id: kept.id, note: 'Private note to retain', target }],
  });
});

test('Content erasure waits for held Knowledge and leaves unrelated late work pending', async () => {
  const person = await f.createPerson();
  const notebook = await f.call<{ notebookId: string; structureRevisionId: string }>(
    person,
    'POST',
    '/v1/knowledge/notebooks',
    { subjectId: f.subjectId, title: 'Held private notebook' },
  );
  const document = await f.call<{ documentId: string }>(
    person,
    'POST',
    `/v1/knowledge/notebooks/${notebook.notebookId}/documents`,
    {
      title: 'Held private document',
      body: fromPlainText('Private Knowledge must precede upload erasure'),
      licence: 'MIT',
      subjectIds: [],
      parentPlacementId: null,
      expectedStructureRevisionId: notebook.structureRevisionId,
    },
  );
  // Legal hold is retention setup; all erasure, continuation and acknowledgement
  // transitions below use the existing native account/worker protocol.
  await system.database.pool.query(
    'UPDATE content.knowledge_document SET legal_hold=true WHERE route=$1 AND document_id=$2',
    [routeOf(document.documentId), document.documentId],
  );
  await f.grantMediaCreate(person);
  const avatar = await f.upload(person, person.accountId, 'avatar');
  await f.waitMediaReady(avatar);
  await f.drainRelays();
  const obligation = await erase(person);

  const { pool } = system.database;
  const route = routeOf(person.accountId)!;
  const tombstone = await eventFor(person.accountId);
  const admission = await pool.query(
    `SELECT d.state, s.queue_name,
       NOT EXISTS (SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=d.workflow_id) AS native
     FROM core.history_event_consumer d
     JOIN dbos.workflow_status s ON s.workflow_uuid=$3
     WHERE d.partition_no=$1 AND d.position=$2 AND d.consumer='content_account_erasure'`,
    [partitionOf(route), tombstone.sequence, `content-account-erasure:${person.accountId}:close:0`],
  );
  expect(admission.rows).toEqual([{ state: 'transferred', queue_name: 'governance', native: true }]);

  type Progress = { step: string; phase: string; cursor: unknown; phase_pending: boolean; content_found: boolean };
  const progress = async () =>
    (
      await system.database.pool.query<Progress>(
        `SELECT step::text,phase,cursor,phase_pending,content_found
     FROM content.account_erasure_progress WHERE route=$1 AND account_id=$2`,
        [routeOf(person.accountId), person.accountId],
      )
    ).rows[0];
  await f.waitUntil(async () => {
    const row = await progress();
    return row?.phase === 'knowledge' && row.phase_pending && row.cursor !== null;
  }, 'held Knowledge to withhold the upload phase');
  const first = (await progress())!;
  expect(first.content_found).toBe(true);
  // A held document must not pin a governance worker while awaiting the next page.
  await f.waitUntil(async () => {
    const prefix = `content-account-erasure:${person.accountId}:knowledge:`;
    const delayed = await pool.query(
      `SELECT 1 FROM dbos.workflow_status page, dbos.workflow_status successor
       WHERE page.workflow_uuid=$1 AND page.status='SUCCESS'
         AND successor.workflow_uuid=$2 AND successor.status='DELAYED'
         AND successor.queue_name='governance' AND successor.delay_until_epoch_ms>successor.created_at`,
      [prefix + (BigInt(first.step) - 1n), prefix + first.step],
    );
    return delayed.rowCount === 1;
  }, 'the completed Knowledge page to hand its retry to the governance queue');
  expect((await readErasureStatus(system.database.pool, person.accountId))?.participants.content?.outcome).toBe(
    'pending',
  );
  expect((await readErasureStatus(system.database.pool, person.accountId))?.participants.delivery?.outcome).toBe(
    'pending',
  );
  expect(f.fake.objects.has(`m/${avatar}/original`)).toBe(true);
  expect(
    (
      await system.database.pool.query('SELECT erased FROM content.media WHERE route=$1 AND media_id=$2', [
        routeOf(avatar),
        avatar,
      ])
    ).rows[0].erased,
  ).toBe(false);

  // Hold a separate participant's locator open through the Content acknowledgement.
  await beginSemanticErasure(pool, person.accountId);
  await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
    const fence = await tx.query(
      'SELECT 1 FROM semantic.erasure_fence WHERE route=$1 AND account_id=$2 AND at IS NOT NULL FOR UPDATE',
      [route, person.accountId],
    );
    expect(fence.rowCount).toBe(1);
    await recordLateErasureItem(tx, {
      accountId: person.accountId,
      participant: 'semantic',
      locator: 'fixture:semantic-copy',
    });
    return noEffect(null);
  });

  // Resume the current native step while the hold persists. The source cursor
  // stays fixed, but a new step and receipt must replace the withheld attempt.
  await resumeParticipant(person);
  await f.waitUntil(async () => BigInt((await progress())!.step) > BigInt(first.step), 'fresh held Knowledge step');
  const second = (await progress())!;
  expect(second).toMatchObject({
    phase: 'knowledge',
    cursor: first.cursor,
    phase_pending: true,
    content_found: true,
  });
  for (const step of [first.step, second.step]) {
    const key = `${person.accountId}:${BigInt(step) - 1n}`;
    for (const kind of ['content.account-erasure.knowledge', 'content.account-erasure.progress']) {
      const { rowCount } = await pool.query(
        `SELECT 1 FROM core.receipt WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
         AND command_kind=$3 AND idempotency_key=ANY($4::text[])`,
        [partitionOf(route), person.accountId, kind, nativeReceiptKeyCandidates(pool, kind, person.accountId, key)],
      );
      expect(rowCount).toBe(1);
    }
  }
  expect(
    (
      await system.database.pool.query(
        `SELECT 1 FROM access.erasure_acknowledgement
     WHERE route=$1 AND account_id=$2 AND participant IN ('content','delivery')`,
        [routeOf(person.accountId), person.accountId],
      )
    ).rows,
  ).toEqual([]);
  expect(f.fake.objects.has(`m/${avatar}/original`)).toBe(true);

  await system.database.pool.query(
    'UPDATE content.knowledge_document SET legal_hold=false WHERE route=$1 AND document_id=$2',
    [routeOf(document.documentId), document.documentId],
  );
  await resumeParticipant(person);
  await f.waitParticipant(person, 'content', 'erased');
  await f.waitParticipant(person, 'delivery', 'erased');
  expect(await readErasureStatus(pool, person.accountId)).toMatchObject({
    at: obligation.at,
    state: 'pending',
    outstanding: { lateItems: true },
    participants: { content: { outcome: 'erased' }, semantic: { outcome: 'pending' } },
  });
  expect(
    (
      await system.database.pool.query('SELECT 1 FROM content.knowledge_notebook WHERE route=$1 AND notebook_id=$2', [
        routeOf(person.accountId),
        notebook.notebookId,
      ])
    ).rows,
  ).toEqual([]);
  expect([...f.fake.objects.keys()].some((key) => key.startsWith(`m/${avatar}/`))).toBe(false);

  const acknowledgement = async () =>
    (
      await system.database.pool.query(
        `SELECT to_jsonb(a) AS value,a.xmin::text AS version FROM access.erasure_acknowledgement a
     WHERE route=$1 AND account_id=$2 AND participant='content'`,
        [routeOf(person.accountId), person.accountId],
      )
    ).rows;
  const committed = await acknowledgement();
  expect(committed).toHaveLength(1);
  expect(committed[0].value.outcome).toBe('erased');
  const client = await createWorkClient(system.database.pool.options.connectionString!);
  try {
    const replay = await client.enqueue(
      {
        workflowName: 'effect',
        queueName: 'effects',
        workflowID: crypto.randomUUID(),
        queuePartitionKey: `content_account_erasure:${partitionOf(route)}`,
      },
      'content_account_erasure',
      tombstone,
    );
    await replay.getResult();
  } finally {
    await client.close();
  }
  await f.drainRelays();
  expect(await acknowledgement()).toEqual(committed);
});

test('a replayed tombstone event neither repeats work nor acknowledges twice, and pending Collection media delays the acknowledgement', async () => {
  const person = await f.createPerson();
  await f.grantMediaCreate(person);
  const dayAgo = new Date(Date.now() - 2 * 86400000).toISOString();
  await system.clock.setCommandTime(dayAgo);
  const digest = createHash('sha256').update(f.png).digest('hex');
  const reservation = await f.call<{ media: { id: string } }>(
    { ...person, bearer: person.websiteBearer! },
    'POST',
    '/v1/media',
    {
      containerId: person.accountId,
      purpose: 'avatar',
      mediaType: 'image/png',
      byteCount: f.png.length,
      sha256: digest,
    },
  );
  const mediaId = reservation.media.id;
  f.fake.objects.set(`m/${mediaId}/original`, f.png);
  await f.drainRelays();

  const collectionStorage = {
    async get(key: string) {
      return f.fake.objects.get(key) ?? null;
    },
    async put(key: string, bytes: Uint8Array) {
      f.fake.objects.set(key, Buffer.from(bytes));
    },
    async deletePrefix() {
      throw new Error('collection storage is temporarily unavailable');
    },
  };
  const { createCollectionJob } = await import('../../src/content/collection-job.ts');
  const partition = partitionOf(routeOf(mediaId)!);
  await expect(
    createCollectionJob(system.database.pool, collectionStorage).collectPartition(partition, 10),
  ).rejects.toThrow();
  expect(
    (await system.database.pool.query('SELECT collection_pending FROM content.media WHERE media_id=$1', [mediaId]))
      .rows[0].collection_pending,
  ).toBe(true);

  await system.clock.setCommandTime(new Date().toISOString());
  await f.drainRelays();
  await erase(person);
  await f.waitUntil(async () => {
    const status = await readErasureStatus(system.database.pool, person.accountId);
    return status?.participants.content?.outcome === 'pending' && status.participants.delivery?.outcome === 'pending';
  }, 'pending collection media to keep both participants unacknowledged');
  const tombstone = await eventFor(person.accountId);
  const url = system.database.pool.options.connectionString!;
  const client = await createWorkClient(url);
  try {
    await createAccountErasureEffect({ client }).run(tombstone);
  } finally {
    await client.close();
  }

  const completeCollectionStorage = {
    async get(key: string) {
      return f.fake.objects.get(key) ?? null;
    },
    async put(key: string, bytes: Uint8Array) {
      f.fake.objects.set(key, Buffer.from(bytes));
    },
    async deletePrefix(prefix: string) {
      for (const key of f.fake.objects.keys()) if (key.startsWith(prefix)) f.fake.objects.delete(key);
    },
  };
  await createCollectionJob(system.database.pool, completeCollectionStorage).collectPartition(partition, 10);
  await resumeParticipant(person);
  await f.waitParticipant(person, 'content', 'erased');
  await f.waitParticipant(person, 'delivery', 'erased');
  const final = await readErasureStatus(system.database.pool, person.accountId);
  expect(final?.participants.content?.outcome).toBe('erased');
  expect(final?.participants.delivery?.outcome).toBe('erased');
});

test("a moderator's recent statements are acknowledged as one retention exception and resolved after the expiry purge", async () => {
  const person = await f.createPerson();
  const staff = await system.auth.issue({
    accountId: f.staff().accountId,
    clientId: system.auth.ordinaryClient.id,
    scopes: system.actors.other.actor.scopes,
  });
  const author = { accountId: staff.actor.accountId, bearer: staff.bearer };
  const targets = [
    await f.createThread(author, 'First moderated public contribution'),
    await f.createThread(author, 'Second moderated public contribution'),
  ];
  for (const target of targets) await grant(person, target.firstPost.id, ['moderation:takedown']);
  const now = Date.now();
  const firstAt = new Date(now - 40 * 86400000);
  const secondAt = new Date(now - 10 * 86400000);
  const decisions: { id: string; decidedAt: Date }[] = [];
  for (const [index, at] of [firstAt, secondAt].entries()) {
    await system.clock.setCommandTime(at.toISOString());
    await f.call(person, 'POST', `/v1/posts/${targets[index]!.firstPost.id}:takeDown`, {
      reason: 'Complaint statement retained',
    });
    const { rows } = await system.database.pool.query<{ decision_id: string; decided_at: Date }>(
      'SELECT decision_id::text,decided_at FROM content.moderation_decision WHERE target_id=$1 ORDER BY decided_at',
      [targets[index]!.firstPost.id],
    );
    decisions.push(...rows.map((row) => ({ id: row.decision_id, decidedAt: row.decided_at })));
  }
  await system.clock.setCommandTime(new Date().toISOString());
  await f.drainRelays();
  await erase(person);
  await f.waitParticipant(person, 'content', 'erased');

  const status = await readErasureStatus(system.database.pool, person.accountId);
  const retained = status?.participants.content?.retained ?? [];
  expect(retained).toHaveLength(1);
  expect(retained[0]).toMatchObject({
    store: 'content.moderation_decision',
    fields: ['statement'],
    purpose: 'Statements of reasons kept for complaints by the affected person, open six months after each decision',
    resolvedAt: null,
  });
  // This Content worker does not run the independent Search participant.
  // Resolving a Content exception must not mark the whole erasure complete.
  expect(status).toMatchObject({
    state: 'pending',
    completedAt: null,
    participants: { search: { outcome: 'pending' } },
  });
  const dueAt = decisions
    .map(({ decidedAt }) => new Date(decidedAt.getTime() + 183 * 86400000))
    .sort((a, b) => a.getTime() - b.getTime());
  expect(new Date(retained[0]!.expiresAt).getTime()).toBe(dueAt[1]!.getTime());
  await f.waitUntil(async () => {
    const { rowCount } = await system.database.pool.query(
      `SELECT 1 FROM dbos.workflow_status
       WHERE workflow_uuid=$1 AND name='content.account-erasure.retention'
         AND queue_name='governance' AND status='DELAYED' AND delay_until_epoch_ms >= $2`,
      [`content-account-erasure:${person.accountId}:retention:${dueAt[0]!.toISOString()}`, dueAt[0]!.getTime()],
    );
    return rowCount === 1;
  }, 'statement retention to leave the governance worker free until the earliest expiry');

  const firstPurge = await purgeAccountStatementsPage({ pool: system.database.pool }, person.accountId, {
    asOf: new Date(dueAt[0]!.getTime() + 1),
    after: null,
  });
  expect(firstPurge.found).toBe(1);
  expect(firstPurge.nextDueAt?.getTime()).toBe(dueAt[1]!.getTime());
  expect(
    (
      await system.database.pool.query(
        'SELECT statement FROM content.moderation_decision WHERE target_id = ANY($1::uuid[]) ORDER BY decided_at',
        [targets.map((target) => target.firstPost.id)],
      )
    ).rows.map((row) => row.statement),
  ).toEqual(['', 'Complaint statement retained']);
  const half = await readErasureStatus(system.database.pool, person.accountId);
  expect(half?.participants.content?.retained).toEqual(retained);
  expect(half?.state).toBe('pending');

  const secondPurge = await purgeAccountStatementsPage({ pool: system.database.pool }, person.accountId, {
    asOf: new Date(dueAt[1]!.getTime() + 1),
    after: null,
  });
  expect(secondPurge.found).toBe(1);
  expect(secondPurge.nextDueAt).toBeNull();
  await resolveRetention(
    { pool: system.database.pool, clock: () => new Date(dueAt[1]!.getTime() + 1) },
    {
      accountId: person.accountId,
      participant: 'content',
      store: 'content.moderation_decision',
    },
  );
  const purged = await readErasureStatus(system.database.pool, person.accountId);
  expect(purged).toMatchObject({
    state: 'pending',
    completedAt: null,
    participants: { search: { outcome: 'pending' } },
  });
  expect(purged?.participants.content?.retained).toHaveLength(1);
  expect(purged?.participants.content?.retained[0]).toEqual({ ...retained[0]!, resolvedAt: expect.any(String) });
  expect(
    (
      await system.database.pool.query(
        'SELECT statement FROM content.moderation_decision WHERE target_id = ANY($1::uuid[]) ORDER BY decided_at',
        [targets.map((target) => target.firstPost.id)],
      )
    ).rows,
  ).toEqual([{ statement: '' }, { statement: '' }]);
});
