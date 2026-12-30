import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { syncReadingTotals } from '../../src/library/reading-totals.ts';
import { createPersonalLabelCommands } from '../../src/library/label-commands.ts';
import { libraryErasureWorkflowId } from '../../src/library/erasure-participant.ts';
import { runCommand } from '../../src/command/command.ts';
import {
  createNativeLibrarySourceCustody,
  type NativeSourceFrontier,
  type NativeSourceIdentity,
} from '../../src/library/native-source-custody.ts';
import { readNativeCollectionMetadata } from '../../src/library/collection-source-native.ts';
import { builtinCollectionId } from '../../src/library/builtin-identity.ts';
import { CANONICAL_SOURCE_WORKFLOW } from '../../src/library/canonical-source-store.ts';
import { readOwnerIndexWorkFrontier } from '../../src/library/owner-index.ts';
import { nextOwnerPin } from '../../src/library/owner-index-metadata.ts';
import { OWNER_INDEX_WORKFLOW } from '../../src/library/owner-index-work.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { libraryScopeSourceKey } from '../../src/semantic/identity-scoped-observations.ts';
import { deletePersona, drainEffects } from '../support/account-deletion.ts';
import { testTokens } from '../support/test-kernel.ts';
import { createOwnedErasureFixture } from './support/erasure-worker.ts';

let f: Awaited<ReturnType<typeof createOwnedErasureFixture>>;
let workerReady: Promise<void> | undefined;
beforeAll(async () => {
  f = await createOwnedErasureFixture();
}, 360000);
afterAll(async () => {
  await f?.close();
});

function startWorker() {
  return (workerReady ??= f.start());
}

type Result = {
  state: string;
  owned: { pages: number; removed: number };
  remainingStores: string[];
  continuation: { segment: number } | null;
  blockers: string[];
};
async function terminal(accountId: string) {
  await drainEffects(f.db.pool, partitionOf(routeOf(accountId)!));
  const root = libraryErasureWorkflowId(accountId);
  const deadline = Date.now() + 30000;
  while (!(await f.client.getWorkflow(root))) {
    if (Date.now() >= deadline) throw new Error('Default Library workflow did not start');
    await Bun.sleep(10);
  }
  let id = root;
  const results: Result[] = [];
  for (;;) {
    const result = (await f.client.retrieveWorkflow(id).getResult()) as Result;
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(4096);
    expect(result.state).toBe('pending');
    expect(result.owned.pages).toBeLessThanOrEqual(100);
    results.push(result);
    if (result.continuation === null) break;
    id = `${root}:${result.continuation.segment}`;
  }
  expect(results.at(-1)!.remainingStores).toEqual([]);
  expect(results.at(-1)!.blockers).toContain(
    'shared receipt/outbox/write_basis/work payloads: no exact Library producer custody/minimizer handoff',
  );
  expect(await readErasureStatus(f.db.pool, accountId)).toMatchObject({
    state: 'pending',
    completedAt: null,
    participants: { library: { outcome: 'pending' } },
  });
  expect(
    (
      await f.db.admin.query(
        "SELECT 1 FROM access.erasure_acknowledgement WHERE route=$1 AND account_id=$2 AND participant='library'",
        [routeOf(accountId), accountId],
      )
    ).rows,
  ).toEqual([]);
  return results;
}

test('reading feedback only contributes shared answers and replaces each report once', async () => {
  const as = f.people.bob;
  const subjectId = await f.subject();
  const path = '/v1/libraryReadingFeedback/' + subjectId;
  const summary = () => f.json(null, 'GET', '/v1/subjects/' + subjectId + '/readingSignals', 200);
  const sync = () => syncReadingTotals(f.db.pool, partitionOf(routeOf(as.accountId)!), subjectId);
  const feedback = {
    moods: ['lighthearted', 'moving'],
    pace: 'steady',
    difficulty: 'easy',
    focus: ['world', 'plot'],
    dnfReason: 'translation',
  };
  const draft = { revision: null, shared: false, feedback };
  const first = await f.json(as, 'PUT', path, 200, draft);
  expect((await f.json(as, 'GET', path, 200)).item).toEqual({ ...first, shared: false, feedback });
  expect(await f.json(f.people.alice, 'GET', path, 200)).toEqual({ item: null });
  expect(await summary()).toMatchObject({ readers: 0, moods: [], warnings: [], noWarnings: 0, creator: null });
  const share = { revision: first.revision, shared: true, feedback };
  await f.json(as, 'PUT', path, 403, {
    ...share,
    creatorCreditId: newId(routeOf(subjectId)!),
    feedback: { warnings: [] },
  });
  const warning = { warning: 'tragedy', intensity: 'moderate' };
  await f.json(as, 'PUT', path, 400, {
    ...share,
    feedback: { warnings: [warning, { ...warning, intensity: 'graphic' }] },
  });
  const opened = await f.json(as, 'PUT', path, 200, share);
  await sync();
  expect(await summary()).toMatchObject({
    readers: 1,
    noWarnings: 0,
    warnings: [],
    dnfReason: [{ value: 'translation', count: 1 }],
  });
  await f.json(as, 'PUT', path, 409, share);
  const none = await f.json(as, 'PUT', path, 200, {
    revision: opened.revision,
    shared: true,
    feedback: { warnings: [] },
  });
  await sync();
  expect(await summary()).toMatchObject({ readers: 1, moods: [], noWarnings: 1, warnings: [] });
  const revised = await f.json(as, 'PUT', path, 200, {
    revision: none.revision,
    shared: true,
    feedback: { warnings: [warning] },
  });
  await sync();
  await sync();
  expect(await summary()).toMatchObject({ readers: 1, noWarnings: 0, warnings: [{ ...warning, count: 1 }] });
  const withdrawn = await f.json(as, 'PUT', path, 200, { ...draft, revision: revised.revision });
  await sync();
  expect(await summary()).toMatchObject({ readers: 0, warnings: [], noWarnings: 0 });
  expect((await f.request(as, 'DELETE', path + '?revision=' + revised.revision)).status).toBe(409);
  expect((await f.request(as, 'DELETE', path + '?revision=' + withdrawn.revision)).status).toBe(204);
  expect(await f.json(as, 'GET', path, 200)).toEqual({ item: null });
}, 30000);

test('default native worker removes private sessions/history, labels, archives, pins and Collection children, retaining only immutable deidentified public contribution', async () => {
  const as = f.people.bob;
  const subjectId = await f.subject();
  const entry = (await f.json(as, 'PUT', `/v1/libraryEntries/${subjectId}`, 201, { state: 'planned' })).libraryEntry;
  // Actual retained clear, never a manually fabricated archive or sequence head.
  const clear = await f.request(
    as,
    'DELETE',
    `/v1/libraryEntries/${subjectId}?revision=${entry.revision}&incarnationId=${entry.incarnationId}`,
  );
  expect(clear.status).toBe(204);
  const actor = await f.kernel.testAccess.authenticate(as.bearer, { pool: f.db.pool, deadline: Date.now() + 5000 });
  const labels = createPersonalLabelCommands({ pool: f.db.pool, tokens: testTokens() });
  const label = (await labels.createLabel(actor, { name: 'private retained label' }, crypto.randomUUID())).value.label;
  const privateIds: string[] = [];
  for (const visibility of ['private', 'unlisted'] as const) {
    const collection = (
      await f.json(as, 'POST', '/v1/collections', 201, { title: `private ${visibility}`, visibility })
    ).collection;
    privateIds.push(collection.id);
    await f.json(as, 'POST', `/v1/collections/${collection.id}/members`, 201, {
      target: { family: 'subject', id: subjectId },
      note: 'private child',
    });
  }
  await f.json(as, 'PUT', `/v1/libraryPins/${privateIds[0]}`, 200, { revision: 0 });
  const publicCollection = (
    await f.json(as, 'POST', '/v1/collections', 201, {
      title: 'Completed public contribution',
      description: 'Frozen published meaning',
      visibility: 'public',
    })
  ).collection;
  const publicMember = (
    await f.json(as, 'POST', `/v1/collections/${publicCollection.id}/members`, 201, {
      target: { family: 'subject', id: subjectId },
      note: 'Completed public member',
    })
  ).member;
  const session = (
    await f.json(as, 'POST', '/v1/progressSessions', 201, {
      subjectId,
      mode: 'scalar_amount',
      unit: 'page',
      total: '500',
    })
  ).progressSession;
  await f.json(as, 'POST', `/v1/progressSessions/${session.id}:record`, 200, {
    revision: session.revision,
    amount: '3',
  });
  await f.json(as, 'PATCH', `/v1/progressSessions/${session.id}/journal`, 200, {
    revision: 0,
    assessment: { units: 17 },
  });
  const log = (
    await f.json(as, 'POST', '/v1/publishedLogs', 201, { sessionId: session.id, note: 'private progress snapshot' })
  ).publishedLog;
  const retirementKey = crypto.randomUUID();
  const retire = () =>
    f.kernel.handle(
      new Request(`http://kernel.test/v1/progressSessions/${session.id}:retire`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${as.bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(retirementKey),
        },
        body: JSON.stringify({ revision: 2 }),
      }),
    );
  expect((await retire()).status).toBe(200);
  expect((await f.request(as, 'GET', `/v1/progressSessions/${session.id}`)).status).toBe(404);
  const owner = [routeOf(as.accountId), as.accountId];
  // Each page must release the target identities before deleting live and retired records.
  await f.db.admin.query(
    'INSERT INTO library.resource_head(route,account_id,generation) VALUES($1,$2,gen_random_uuid())',
    owner,
  );
  await f.db.admin.query(
    `WITH owned AS (
       INSERT INTO library.resource(route,account_id,resource_id,revision,draft,retained_draft,deletion_id)
       SELECT $1,$2,gen_random_uuid(),2,
              CASE WHEN i=1 THEN '{"kind":"project","name":"Private","targets":[]}'::jsonb END,
              CASE WHEN i>1 THEN '{"kind":"project","name":"Withdrawn","targets":[]}'::jsonb END,
              CASE WHEN i>1 THEN gen_random_uuid() END
       FROM generate_series(1,101) AS i RETURNING route,account_id,resource_id
     )
     INSERT INTO library.resource_target(route,account_id,resource_id,target_id)
     SELECT route,account_id,resource_id,gen_random_uuid() FROM owned`,
    owner,
  );
  const syncTotals = () => syncReadingTotals(f.db.pool, partitionOf(routeOf(as.accountId)!), subjectId);
  const totals = () => f.json(null, 'GET', '/v1/subjects/' + subjectId + '/readingSignals', 200);
  await f.json(as, 'PUT', '/v1/libraryReadingFeedback/' + subjectId, 200, {
    revision: null,
    shared: true,
    feedback: { moods: ['healing'], warnings: [] },
  });
  await syncTotals();
  expect(await totals()).toMatchObject({ readers: 1, noWarnings: 1 });
  // Cross the check-in deletion limit and recreate a fence on the short final page.
  await f.db.admin.query(
    `INSERT INTO library.reading_day(route,account_id,day,revision)
     SELECT $1,$2,DATE '2024-01-01' + (i::integer - 1),revision
     FROM unnest($3::uuid[]) WITH ORDINALITY AS input(revision, i)`,
    [...owner, Array.from({ length: 101 }, () => newId(routeOf(as.accountId)!))],
  );
  // Cross the three-parent erasure page, including the full cascade of 96 references.
  const postIds = Array.from({ length: 32 }, () => newId(routeOf(as.accountId)!));
  for (let i = 0; i < 4; i++)
    await f.json(as, 'POST', '/v1/libraryFic', 201, {
      label: 'My route ' + i,
      note: 'Erase this reading',
      postIds,
    });
  const withdrawn = await f.json(as, 'POST', '/v1/libraryFic', 201, { label: 'Private archive', postIds });
  expect((await f.request(as, 'DELETE', `/v1/libraryFic/${withdrawn.id}?revision=1`)).status).toBe(204);
  const mal = await f.json(as, 'POST', '/v1/libraryImports/mal:preview', 200, {
    xml: '<myanimelist><anime><series_animedb_id>1</series_animedb_id><series_title>Private retained tags</series_title><my_tags>erase this evidence</my_tags></anime></myanimelist>',
  });
  expect(
    (
      await f.request(as, 'POST', `/v1/libraryImports/mal/${mal.id}/review`, {
        row: 0,
        target: subjectId,
        skip: false,
        replace: false,
        labels: [{ value: 0, target: { name: 'Adopted before erasure' } }],
      })
    ).status,
  ).toBe(200);
  const reviewKey = (await f.json(as, 'GET', `/v1/libraryImports/mal/${mal.id}`, 200)).rows[0].review.version;
  const adoption = await f.json(as, 'POST', `/v1/libraryImports/mal/${mal.id}/apply`, 200, {
    confirm: true,
    rows: [{ row: 0, version: reviewKey, fields: ['tags'] }],
  });
  expect(adoption.outcomes[0].labels[0].status).toBe('accepted');
  const bangumi = await f.json(as, 'POST', '/v1/libraryImports/bangumi:preview', 200, {
    upload: JSON.stringify({
      format: 'rezics.bangumi-collection.v1',
      collections: [
        { subject_id: 42, subject_type: 2, type: 1, tags: ['erase retained tag'], comment: 'private note' },
      ],
    }),
  });
  const bangumiReview = await f.json(as, 'POST', `/v1/libraryImports/bangumi/${bangumi.uploadId}:review`, 200, {
    ordinal: 0,
    target: subjectId,
  });
  const bangumiLabels = await f.json(as, 'POST', `/v1/libraryImports/bangumi/${bangumi.uploadId}:reviewLabels`, 200, {
    ordinal: 0,
    rowRevision: bangumiReview.review.token,
    mappings: [{ index: 0, target: { name: 'Erased Bangumi label' } }],
  });
  const bangumiAdoption = await f.json(as, 'POST', `/v1/libraryImports/bangumi/${bangumi.uploadId}:applyLabels`, 200, {
    ordinal: 0,
    reviewToken: bangumiLabels.labels.review.token,
  });
  expect(bangumiAdoption.outcomes[0].status).toBe('assigned');
  const vndb = await f.json(as, 'POST', '/v1/libraryImports/vndb:preview', 200, {
    xml: '<vndb-export version="1.0"><vns><vn id="v9999999999999999"><label label="erase consent"/></vn></vns></vndb-export>',
  });
  const vndbReview = await f.json(as, 'POST', `/v1/libraryImports/vndb/${vndb.uploadId}:review`, 200, {
    ordinal: 0,
    action: 'retain',
    targetId: subjectId,
  });
  await f.json(as, 'POST', `/v1/libraryImports/vndb/${vndb.uploadId}/labels:review`, 200, {
    rows: [{ ordinal: 0, reviewId: vndbReview.reviewId }],
    mappings: [{ source: 'erase consent', target: { name: 'Erased consent only' } }],
  });
  for (const table of [
    'reading_feedback',
    'fic',
    'fic_post',
    'private_withdrawal',
    'reading_day',
    'resource_target',
    'resource',
    'resource_head',
    'list_import_mal',
    'bangumi_upload',
    'bangumi_upload_row',
    'vndb_import',
    'vndb_label_adoption',
    'vndb_label_adoption_item',
    'entry_deleted',
    'entry_clear',
    'personal_label',
    'collection_pins',
    'progress_session',
    'progress_head',
    'published_log',
    'owner_write_counter',
    'fact_source_head',
  ])
    expect(
      (await f.db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND account_id=$2 LIMIT 1`, owner)).rows,
    ).toHaveLength(1);
  expect(
    (
      await f.db.admin.query('SELECT 1 FROM library.progress_change WHERE route=$1 AND session_id=$2 LIMIT 1', [
        owner[0],
        session.id,
      ])
    ).rows,
  ).toHaveLength(1);
  expect(
    (
      await f.db.admin.query(
        'SELECT journal_assessment_units FROM library.progress_session WHERE route=$1 AND session_id=$2',
        [owner[0], session.id],
      )
    ).rows,
  ).toEqual([{ journal_assessment_units: 17 }]);
  await deletePersona(f.options, as);
  expect((await f.request(as, 'GET', '/v1/libraryFic')).status).toBe(401);
  expect((await retire()).status).toBe(401); // Terminal authority precedes the original receipt.
  expect((await f.request(as, 'POST', `/v1/progressSessions/${session.id}:reopen`, { revision: 3 })).status).toBe(401);
  expect((await f.request(as, 'GET', `/v1/progressSessions/${session.id}`)).status).toBe(401);
  expect((await f.request(as, 'GET', `/v1/libraryImports/vndb/${vndb.uploadId}/labels`)).status).toBe(401);
  expect((await f.request(as, 'GET', `/v1/libraryImports/bangumi/${bangumi.uploadId}`)).status).toBe(401);
  await startWorker();
  const results = await terminal(as.accountId);
  await syncTotals();
  expect(await totals()).toMatchObject({ readers: 0, noWarnings: 0, moods: [] });
  expect(results.reduce((sum, result) => sum + result.owned.removed, 0)).toBeGreaterThan(10);
  for (const table of [
    'reading_feedback',
    'fic',
    'fic_post',
    'private_withdrawal',
    'reading_day',
    'resource_target',
    'resource',
    'resource_head',
    'list_import_mal',
    'vndb_import',
    'vndb_label_adoption',
    'vndb_label_adoption_item',
    'entry_deleted',
    'entry_clear',
    'personal_label',
    'collection_pins',
    'progress_session',
    'progress_head',
    'published_log',
    'owner_write_counter',
    'fact_source_head',
  ])
    expect(
      (await f.db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND account_id=$2 LIMIT 1`, owner)).rows,
    ).toEqual([]);
  for (const table of ['progress_unit', 'progress_change'])
    expect(
      (
        await f.db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND session_id=$2 LIMIT 1`, [
          owner[0],
          session.id,
        ])
      ).rows,
    ).toEqual([]);
  for (const id of privateIds)
    for (const table of ['collection', 'collection_member', 'canonical_source_fact', 'canonical_source_state'])
      expect(
        (
          await f.db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND collection_id=$2 LIMIT 1`, [
            owner[0],
            id,
          ])
        ).rows,
      ).toEqual([]);
  for (const id of [...privateIds, publicCollection.id]) {
    expect(
      (
        await f.db.admin.query(
          'SELECT 1 FROM library.collection_listing_history WHERE route=$1 AND collection_id=$2 LIMIT 1',
          [owner[0], id],
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await f.db.admin.query(
          'SELECT 1 FROM library.canonical_source_fact WHERE route=$1 AND collection_id=$2 LIMIT 1',
          [owner[0], id],
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await f.db.admin.query(
          'SELECT 1 FROM library.canonical_source_state WHERE route=$1 AND collection_id=$2 LIMIT 1',
          [owner[0], id],
        )
      ).rows,
    ).toEqual([]);
  }
  expect(
    (
      await f.db.admin.query(
        'SELECT curator_account_id,title,description FROM library.collection WHERE route=$1 AND collection_id=$2',
        [owner[0], publicCollection.id],
      )
    ).rows,
  ).toEqual([{ curator_account_id: null, title: publicCollection.title, description: publicCollection.description }]);
  expect(
    (
      await f.db.admin.query(
        'SELECT subject_id,note FROM library.collection_member WHERE route=$1 AND collection_id=$2 AND member_id=$3',
        [owner[0], publicCollection.id, publicMember.id],
      )
    ).rows,
  ).toEqual([{ subject_id: subjectId, note: 'Completed public member' }]);
  const publicRead = (await f.json(null, 'GET', `/v1/collections/${publicCollection.id}`, 200)).collection;
  expect(publicRead.curatorAccountId).toBeNull();
  expect(publicRead.title).toBe(publicCollection.title);
  expect((await f.request(null, 'GET', `/v1/publishedLogs/${log.id}`)).status).toBe(404);
  await expect(labels.readLabel(actor, label.id)).rejects.toMatchObject({ name: 'GrantDeniedError' });
  // Same-ID recovery uses committed native steps and cannot reopen the terminal record.
  const id = libraryErasureWorkflowId(as.accountId);
  const before = await f.client.retrieveWorkflow(id).getResult();
  const steps = await f.client.listWorkflowSteps(id);
  await f.client.resumeWorkflow(id, { queueName: 'workflows' });
  expect(await f.client.retrieveWorkflow(id).getResult()).toEqual(before);
  expect(await f.client.listWorkflowSteps(id)).toEqual(steps);
}, 90000);

test('native owned graph crosses its finite segment boundary, commits heads last and replays without recreating a private graph', async () => {
  const as = f.people.alice;
  const subjectId = await f.subject();
  const ids: string[] = [];
  for (let i = 0; i < 30; i++) {
    const session = (
      await f.json(as, 'POST', '/v1/progressSessions', 201, { subjectId, mode: 'scalar_amount', unit: 'page' })
    ).progressSession;
    ids.push(session.id);
    await f.json(as, 'POST', `/v1/progressSessions/${session.id}:record`, 200, {
      revision: session.revision,
      amount: '1',
    });
  }
  await deletePersona(f.options, as);
  expect(
    (await f.request(as, 'POST', `/v1/progressSessions/${ids[0]}:record`, { revision: 2, amount: '2' })).status,
  ).toBe(401);
  const results = await terminal(as.accountId);
  expect(results.length).toBeGreaterThan(1);
  expect(results[0]!.owned.pages).toBe(100);
  const receipts = (
    await f.db.admin.query(
      `SELECT response,position FROM core.receipt WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
      AND command_kind='library.account-graph.purge' ORDER BY position LIMIT 300`,
      [partitionOf(routeOf(as.accountId)!), as.accountId],
    )
  ).rows;
  expect(receipts.length).toBe(results.reduce((sum, result) => sum + result.owned.pages, 0));
  for (const { response } of receipts) {
    expect(response.removed).toBeLessThanOrEqual(100);
    expect(Buffer.byteLength(JSON.stringify(response))).toBeLessThan(512);
  }
  expect(receipts.at(-1)!.response.kind).toBe('fact_source_head');
  for (const id of ids)
    for (const table of ['progress_session', 'progress_unit', 'progress_change'])
      expect(
        (
          await f.db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND session_id=$2 LIMIT 1`, [
            routeOf(as.accountId),
            id,
          ])
        ).rows,
      ).toEqual([]);
  const root = libraryErasureWorkflowId(as.accountId);
  const before = await f.client.retrieveWorkflow(root).getResult();
  await f.client.enqueue(
    {
      workflowName: 'library.accountErasure',
      workflowID: root,
      workflowIDReusePolicy: 'return-existing',
      queueName: 'workflows',
    },
    as.accountId,
  );
  expect(await f.client.retrieveWorkflow(root).getResult()).toEqual(before);
  expect(
    (
      await f.db.admin.query('SELECT 1 FROM library.fact_source_head WHERE route=$1 AND account_id=$2', [
        routeOf(as.accountId),
        as.accountId,
      ])
    ).rows,
  ).toEqual([]);
}, 90000);

test('default native erasure releases the logical Everything registration and retires exact captures without a Library acknowledgement', async () => {
  const as = await f.createHuman('logical_everything_erasure');
  const row = (
    await f.json(as, 'POST', '/v1/collections', 201, { title: 'Terminal native source', visibility: 'private' })
  ).collection;
  const route = routeOf(row.id)!;
  const work = () => ({
    deadline: Date.now() + 30000,
    allowance: {
      reservationId: crypto.randomUUID(),
      remaining: {
        candidateKeys: 100,
        nativeRows: 10000,
        nativePoints: 256,
        identityMetadataRows: 3, // Partition, receipt and captured-output metadata probes.
        witnessKeys: 0,
        statements: 100,
        bytes: 1024 * 1024,
        emptySeeks: 100,
      },
    },
  });
  const metadata = await readNativeCollectionMetadata(f.db.pool, { route, collectionId: row.id }, work());
  if (!metadata.metadata) throw new Error('Missing native source');
  const identity: NativeSourceIdentity = {
    route,
    collectionId: row.id,
    accountId: as.accountId,
    incarnation: metadata.metadata.incarnation,
    generation: metadata.metadata.sourceGeneration,
    scope: 'curated',
    receivingEpoch: '1',
    effectKey: crypto.randomUUID(),
    ownerEpoch: (await f.db.pool.query('SELECT epoch FROM core.partition WHERE partition_no=$1', [partitionOf(route)]))
      .rows[0].epoch,
  };
  const custody = createNativeLibrarySourceCustody({ pool: f.db.pool });
  let frontier: NativeSourceFrontier | null = null;
  for (let n = 0; n < 30; n++) {
    const page = await custody.capturePage({ ...work(), identity, frontier, limit: 100 });
    if (page.status !== 'pending') throw new Error(`Native capture unavailable: ${JSON.stringify(page)}`);
    frontier = page.frontier;
    if (frontier.driver === 'done') break;
  }
  if (!frontier || frontier.driver !== 'done') throw new Error('Finite capture did not complete');
  const completed = await custody.finishCapture({ ...work(), identity, frontier });
  if (completed.status !== 'complete') throw new Error('Missing native receipt');
  const captureId = completed.capture.captureId,
    holdId = crypto.randomUUID();
  for (const operation of ['readAndHold', 'releaseHold'] as const) {
    const result = await runCommand(
      f.db.pool,
      { maintenance: true, partition: partitionOf(route) },
      async (client, { time }) => ({
        value: await custody[operation]({ ...work(), client, at: time, identity, captureId, holdId }),
        events: [{ type: 'com.rezics.library.collection.updated.v1', data: { collectionId: row.id } }],
      }),
    );
    expect(result.value.status).toBe(operation === 'readAndHold' ? 'held' : 'released');
  }

  const { accountId } = as;
  const subjectId = await f.subject();
  await f.json(as, 'PUT', `/v1/libraryEntries/${subjectId}`, 201, { state: 'planned' });
  await startWorker();
  for (let turn = 0; turn < 24; turn++) {
    const ownerFrontier = await readOwnerIndexWorkFrontier(f.db.pool, accountId);
    const metadata = ownerFrontier?.phase === 'ready';
    if (metadata && (await nextOwnerPin(f.db.pool, accountId)) === undefined) break;
    const handle = await f.client.enqueue(
      { workflowName: OWNER_INDEX_WORKFLOW, queueName: 'workflows', workflowID: crypto.randomUUID() },
      { accounts: [accountId], frontier: ownerFrontier, metadata },
    );
    await handle.getResult();
  }
  const collectionId = builtinCollectionId(accountId, { kind: 'everything' });
  const incarnation = `${collectionId}:everything`;
  const partition = partitionOf(route);
  const sourceKey = libraryScopeSourceKey(
    { route, collectionId, incarnation, scope: 'private_builtin' },
    { accountId },
  );
  let sourceState: unknown;
  for (let turn = 0; turn < 40; turn++) {
    const handle = await f.client.enqueue(
      { workflowName: CANONICAL_SOURCE_WORKFLOW, queueName: 'workflows', workflowID: crypto.randomUUID() },
      { accounts: [accountId], collectionId },
    );
    sourceState = await handle.getResult();
    if (sourceState === 'ready') break;
    // Default maintenance can win the same native capture or registration fence.
    if (sourceState === 'unavailable') await Bun.sleep(100);
  }
  expect(sourceState).toBe('ready');
  const {
    rows: [logical],
  } = await f.db.pool.query<{ captureId: string; registration: string; released: boolean }>(
    `SELECT s.capture_id AS "captureId",s.registration,h.released
     FROM library.canonical_source_head head
     JOIN library.canonical_source_generation g USING (route,collection_id,generation)
     JOIN semantic.identity_scope_summary s
       ON (s.partition_no,s.source_key,s.scope_id)=($4,$5,'collection-source')
      AND (s.capture_id,s.revision)=(g.query_capture_id,g.query_capture_revision)
     JOIN library.native_source_capture c
       ON (c.route,c.capture_id)=(g.route,s.capture_id)
      AND (c.collection_id,c.account_id,c.incarnation,c.scope)=($2,$3,$6,'private_builtin')
     JOIN library.native_source_hold h ON (h.route,h.capture_id,h.hold_id)=(c.route,s.capture_id,s.registration)
     WHERE (head.route,head.collection_id,g.logical_owner_id)=($1,$2,$3)
       AND c.complete AND s.state='ready'`,
    [route, collectionId, accountId, partition, sourceKey, incarnation],
  );
  if (!logical) throw new Error('Installed logical Everything registration has no exact native hold');
  expect(logical.released).toBe(false);
  const logicalStructure = async () =>
    (
      await f.db.admin.query<{
        head: boolean;
        generation: boolean;
        sourceReference: boolean;
        scope: boolean;
      }>(
        `SELECT
           EXISTS (SELECT 1 FROM library.canonical_source_head WHERE (route,collection_id)=($1,$2)) AS head,
           EXISTS (SELECT 1 FROM library.canonical_source_generation WHERE (route,collection_id)=($1,$2)) AS generation,
           EXISTS (SELECT 1 FROM library.canonical_source_reference WHERE (route,collection_id)=($1,$2)) AS "sourceReference",
           EXISTS (SELECT 1 FROM library.canonical_source_scope WHERE (route,collection_id)=($1,$2)) AS scope`,
        [route, collectionId],
      )
    ).rows[0];
  expect(await logicalStructure()).toEqual({ head: true, generation: true, sourceReference: true, scope: true });

  const erasure = await deletePersona(f.options, as);
  expect(erasure.accountId).toBe(accountId);
  await terminal(as.accountId);
  expect(await logicalStructure()).toEqual({ head: false, generation: false, sourceReference: false, scope: false });
  for (const table of ['native_source_capture', 'native_source_receipt', 'native_source_hold'])
    expect(
      (
        await f.db.pool.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND capture_id IN ($2,$3)`, [
          route,
          captureId,
          logical.captureId,
        ])
      ).rows,
    ).toEqual([]);
  expect(
    (
      await f.db.pool.query(
        `SELECT state FROM semantic.identity_scope_summary
         WHERE (partition_no,source_key,scope_id,registration,capture_id)=($1,$2,'collection-source',$3,$4)`,
        [partition, sourceKey, logical.registration, logical.captureId],
      )
    ).rows,
  ).toEqual([{ state: 'retired' }]);
  const { rows: graphReceipts } = await f.db.admin.query<{ response: { blocked: boolean; removed: number } }>(
    `SELECT response FROM core.receipt WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
      AND command_kind='library.account-graph.purge' AND response->>'kind'='native_source_capture'
      AND response->>'parent'=$3 ORDER BY position`,
    [partition, accountId, logical.captureId],
  );
  expect(graphReceipts.some(({ response }) => response.blocked)).toBe(true);
  expect(graphReceipts.filter(({ response }) => !response.blocked && response.removed > 0)).toHaveLength(1);
  expect(
    (
      await f.db.pool.query('SELECT 1 FROM library.native_source_fence WHERE route=$1 AND account_id=$2', [
        route,
        as.accountId,
      ])
    ).rows,
  ).toEqual([]);
  expect(
    (await f.db.pool.query('SELECT 1 FROM library.collection WHERE route=$1 AND collection_id=$2', [route, row.id]))
      .rows,
  ).toEqual([]);
  const late = await runCommand(
    f.db.pool,
    { maintenance: true, partition: partitionOf(route) },
    async (client, { time }) => ({
      value: await custody.readAndHold({
        ...work(),
        client,
        at: time,
        identity,
        captureId,
        holdId: crypto.randomUUID(),
      }),
      events: [{ type: 'com.rezics.library.collection.updated.v1', data: { collectionId: row.id } }],
    }),
  );
  expect(late.value.status).toBe('unavailable');
  expect(
    (
      await f.db.pool.query('SELECT 1 FROM library.native_source_fence WHERE route=$1 AND account_id=$2', [
        route,
        as.accountId,
      ])
    ).rows,
  ).toEqual([]);
}, 180000);
