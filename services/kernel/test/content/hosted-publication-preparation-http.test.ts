import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { withStageObservation } from './hosted-publication-preparation-fixture.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { IdempotencyConflictError } from '../../src/command/command.ts';
import type { HostedPlacement } from '../../src/content/hosted-chapters-model.ts';
import { appendHostedPublicationPreparationBatch } from '../../src/content/hosted-publication-preparation.ts';
import { HOSTED_PUBLICATION_STAGING_BATCH_LIMIT } from '../../src/content/hosted-publication-staging-model.ts';
import { newId, ROUTES, routeOf } from '../../src/route/route.ts';

setDefaultTimeout(240_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
const PREPARATION_CHANGED_EVENT = 'com.rezics.content.hosted-catalogue.preparation.changed.v1';

beforeAll(async () => {
  f = await hostedChaptersFixture();
});

afterAll(async () => {
  await f?.close();
});

async function newBook(additionalRootChapters = 0, repeatedTitle?: string) {
  const thread = await f.native.thread();
  const route = routeOf(thread.firstPost.id);
  if (route === null) throw new Error('Preparation fixture has no catalogue route');
  const book = {
    catalogueId: thread.firstPost.id,
    threadId: thread.id,
    newId: () => f.newOccurrenceIdFor(thread.firstPost.id),
  };
  const target = f.target(thread);
  const rootPart = book.newId();
  const childPart = book.newId();
  const nestedChapter = book.newId();
  const publicChapter = book.newId();
  const placements: HostedPlacement[] = [
    { occurrenceId: rootPart, parentId: null, position: 0, title: 'Part one', kind: 'part' },
    { occurrenceId: childPart, parentId: rootPart, position: 0, title: 'Nested part', kind: 'part' },
    {
      occurrenceId: nestedChapter,
      parentId: childPart,
      position: 0,
      title: 'Nested chapter',
      kind: 'chapter',
      target,
    },
    {
      occurrenceId: publicChapter,
      parentId: null,
      position: 1,
      title: 'Existing release A',
      kind: 'chapter',
      target,
    },
    ...Array.from({ length: additionalRootChapters }, (_, index) => ({
      occurrenceId: book.newId(),
      parentId: null,
      position: index + 2,
      title: repeatedTitle ?? `Additional chapter ${index + 1}`,
      kind: 'chapter' as const,
      target,
    })),
  ];
  const path = `/v1/hostedCatalogues/${book.catalogueId}`;
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: book.catalogueId,
    threadId: book.threadId,
    placements,
  });
  const published = await f.native.command(
    `${path}:publish`,
    {
      expectedRevisionId: created.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [publicChapter],
    },
    200,
  );
  return { ...book, path, target, placements, rootPart, childPart, nestedChapter, publicChapter, created, published };
}

async function selectedRelease(catalogueId: string): Promise<string | null> {
  const row = (
    await f.native.pool.query<{ publication_id: string | null }>(
      'SELECT publication_id FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2',
      [routeOf(catalogueId), catalogueId],
    )
  ).rows[0];
  return row?.publication_id ?? null;
}

function prepPath(path: string, stageId: string): string {
  return `${path}/publicationPreparations/${stageId}`;
}

async function preparationEventCount(catalogueId: string): Promise<number> {
  return Number(
    (
      await f.native.pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM core.outbox WHERE subject=$1 AND type=$2',
        [catalogueId, PREPARATION_CHANGED_EVENT],
      )
    ).rows[0]?.count ?? '0',
  );
}

async function withFixedDateNow<T>(instant: number, work: () => Promise<T>): Promise<T> {
  const current = Date.now;
  Date.now = () => instant;
  try {
    return await work();
  } finally {
    Date.now = current;
  }
}

async function waitForBlockedStageRow(blockerPid: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    // The complete stage projection can exceed pg_stat_activity's query text limit.
    // This backend holds just the target row, so identify its waiter by lock ownership.
    const waiting = await f.native.pool.query(
      `SELECT 1 FROM pg_stat_activity
       WHERE datname=current_database() AND wait_event_type='Lock'
         AND $1=ANY(pg_blocking_pids(pid))
         AND EXISTS (
           SELECT 1 FROM pg_locks l WHERE l.pid=pg_stat_activity.pid AND l.granted
             AND l.relation='content.hosted_publication_staging'::regclass AND l.mode='RowShareLock'
         )`,
      [blockerPid],
    );
    if (waiting.rowCount) return;
    await Bun.sleep(5);
  }
  throw new Error('Fresh preparation did not wait on the retained stage row');
}

test('fresh prepare waits on an existing stage before acquiring the catalogue lock', async () => {
  const book = await newBook();
  const input = {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  } as const;
  const first = await f.native.call('POST', `${book.path}:prepareRelease`, input);
  expect(first.status).toBe(202);

  const route = routeOf(book.catalogueId)!;
  const readStage = () =>
    f.native.pool.query(
      `SELECT (SELECT count(*)::text FROM content.hosted_publication_staging
               WHERE route=$1 AND catalogue_id=$2) AS retained_count,
              source_revision_id,expected_head_revision_id,expected_publication_id,mode,status,
              to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS expires_at
       FROM content.hosted_publication_staging
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [route, book.catalogueId, input.stageId],
    );
  const retainedBefore = await readStage();
  expect(retainedBefore.rows).toHaveLength(1);

  const held = await f.native.pool.connect();
  await held.query('BEGIN');
  const blockerPid = (await held.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
  let catalogueLockAcquired = false;
  let repeated: Promise<{ value: Awaited<ReturnType<typeof f.native.call>> } | { error: unknown }> | undefined;
  try {
    await held.query(
      `SELECT 1 FROM content.hosted_publication_staging
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 FOR UPDATE`,
      [route, book.catalogueId, input.stageId],
    );
    repeated = f.native.call('POST', `${book.path}:prepareRelease`, input, { key: crypto.randomUUID() }).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    await waitForBlockedStageRow(blockerPid);

    const probe = await f.native.pool.connect();
    try {
      await probe.query('BEGIN');
      await probe.query(`SELECT 1 FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2 FOR UPDATE NOWAIT`, [
        route,
        book.catalogueId,
      ]);
      catalogueLockAcquired = true;
    } catch {
      await probe.query('ROLLBACK').catch(() => {});
    } finally {
      await probe.query('ROLLBACK').catch(() => {});
      probe.release();
    }
  } finally {
    await held.query('ROLLBACK').catch(() => {});
    held.release();
    if (repeated) await repeated;
  }

  if (!repeated) throw new Error('Fresh preparation was not submitted');
  const retry = await repeated;
  if ('error' in retry) throw retry.error;
  expect(catalogueLockAcquired).toBe(true);
  expect(retry.value.status).toBe(412);
  expect((await readStage()).rows).toEqual(retainedBefore.rows);
});

test('progress emits only for a persisted expiry transition and authorized receipt replay emits no duplicate', async () => {
  const book = await newBook();
  const started = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(started.status).toBe(202);
  const stageId = started.value.stageId as string,
    stagePath = prepPath(book.path, stageId);
  const eventsBeforeProgress = await preparationEventCount(book.catalogueId);
  expect(eventsBeforeProgress).toBeGreaterThan(0);

  const liveKey = crypto.randomUUID(),
    liveProgress = await f.native.call('POST', `${stagePath}:progress`, {}, { key: liveKey });
  expect(liveProgress.status).toBe(200);
  const liveReplay = await f.native.call('POST', `${stagePath}:progress`, {}, { key: liveKey });
  expect(liveReplay.value).toEqual(liveProgress.value);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeProgress);

  await expect(
    f.native.pool.query(
      `UPDATE content.hosted_publication_staging SET expires_at=clock_timestamp()-interval '1 second'
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [routeOf(book.catalogueId), book.catalogueId, stageId],
    ),
  ).rejects.toThrow('Hosted publication staging binding is immutable');
  const expiryKey = crypto.randomUUID(),
    expired = await withStageObservation(f.native.pool, stageId, 'expired', () =>
      f.native.call('POST', `${stagePath}:progress`, {}, { key: expiryKey }),
    );
  expect(expired.status).toBe(200);
  expect(expired.value.stage.state).toBe('expired');
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeProgress + 1);
  expect((await f.native.call('POST', `${stagePath}:progress`, {}, { key: expiryKey })).value).toEqual(expired.value);
  expect(
    (await f.native.call('POST', `${stagePath}:progress`, {}, { key: crypto.randomUUID() })).value.stage.state,
  ).toBe('expired');
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeProgress + 1);
});

test.each(['replacement', 'in-place mutation'] as const)(
  'native selection retains the original order and receipt after caller array %s',
  async (mutation) => {
    const book = await newBook();
    const stageId = book.newId();
    const started = await f.native.call('POST', `${book.path}:prepareRelease`, {
      stageId,
      expectedRevisionId: book.created.revisionId,
      expectedPublicationId: book.published.revisionId,
      mode: 'selection',
    });
    expect(started.status).toBe(202);
    const before = await preparationEventCount(book.catalogueId);
    const { pool, system } = f.native;
    const deps = {
      pool,
      access: system.access,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      clock: () => new Date(),
    };
    const idempotencyKey = crypto.randomUUID();
    const original = { batchId: book.newId(), occurrenceIds: [book.publicChapter, book.nestedChapter] };
    const deadline = Date.now() + 120_000;
    const actor = await f.native.authenticate('author', deadline);
    const append = (input: typeof original) =>
      appendHostedPublicationPreparationBatch(deps, actor, book.catalogueId, stageId, input, {
        idempotencyKey,
        requestId: crypto.randomUUID(),
        deadline,
      });
    const input = structuredClone(original);
    const pending = append(input);
    if (mutation === 'replacement') {
      input.batchId = book.newId();
      input.occurrenceIds = [book.nestedChapter];
    } else {
      input.occurrenceIds.reverse();
    }
    const committed = await pending;
    expect(committed.replayed).toBe(false);
    expect(await append(original)).toEqual({ ...committed, replayed: true });
    await expect(append({ ...original, occurrenceIds: input.occurrenceIds })).rejects.toBeInstanceOf(
      IdempotencyConflictError,
    );
    await expect(append({ ...original, batchId: book.newId() })).rejects.toBeInstanceOf(IdempotencyConflictError);

    const stored = await pool.query(
      `SELECT batch_id, encode(payload_sha256, 'hex') AS digest,
              ARRAY(SELECT occurrence_id::text FROM content.hosted_publication_staging_input
                    WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 ORDER BY input_position) AS occurrence_ids
       FROM content.hosted_publication_staging_batch
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [routeOf(book.catalogueId), book.catalogueId, stageId],
    );
    expect(stored.rows).toEqual([
      {
        batch_id: original.batchId,
        digest: createHash('sha256').update(JSON.stringify(original.occurrenceIds)).digest('hex'),
        occurrence_ids: original.occurrenceIds,
      },
    ]);
    expect(await preparationEventCount(book.catalogueId)).toBe(before + 1);
  },
);

test('Freeze emits once for the first input version and not for exact or fresh-key retries', async () => {
  const book = await newBook();
  const started = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'selection',
  });
  expect(started.status).toBe(202);
  const stageId = started.value.stageId as string;
  const stagePath = prepPath(book.path, stageId);
  const appended = await f.native.call('POST', `${stagePath}:appendSelectionBatch`, {
    batchId: book.newId(),
    occurrenceIds: [book.publicChapter],
  });
  expect(appended.status).toBe(200);

  const eventsBeforeFreeze = await preparationEventCount(book.catalogueId);
  const saved = await f.native.call('POST', `${stagePath}:progress`, {
    checkOccurrenceIds: [book.rootPart, book.publicChapter],
  });
  expect(saved.status).toBe(200);
  expect(saved.value.savedOccurrenceIds).toEqual([book.publicChapter]);
  const changed = await f.native.call('POST', `${stagePath}:appendSelectionBatch`, {
    batchId: book.newId(),
    occurrenceIds: [book.rootPart],
    expectedInputCount: '0',
  });
  expect(changed.status).toBe(412);
  expect((await f.native.call('POST', `${stagePath}:freezeSelection`, { expectedInputCount: '0' })).status).toBe(412);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeFreeze);
  const freezeKey = crypto.randomUUID();
  const frozen = await f.native.call(
    'POST',
    `${stagePath}:freezeSelection`,
    { expectedInputCount: '1' },
    { key: freezeKey },
  );
  expect(frozen.status).toBe(200);
  expect(frozen.value).toMatchObject({
    catalogueId: book.catalogueId,
    stageId,
    stage: { state: 'building', mode: 'selection', inputCount: '1' },
    candidate: null,
    candidateReady: false,
  });
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeFreeze + 1);

  const replayed = await f.native.call(
    'POST',
    `${stagePath}:freezeSelection`,
    { expectedInputCount: '1' },
    { key: freezeKey },
  );
  expect(replayed.status).toBe(200);
  expect(replayed.value).toEqual(frozen.value);

  const freshKeyRetry = await f.native.call(
    'POST',
    `${stagePath}:freezeSelection`,
    { expectedInputCount: '1' },
    { key: crypto.randomUUID() },
  );
  expect(freshKeyRetry.status).toBe(200);
  expect(freshKeyRetry.value).toEqual(frozen.value);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeFreeze + 1);
});

// Given a Book has an observed draft and selected publication.
// When an author starts preparation and resumes its batches for whole and nested selections.
// Then the complete candidate is private, and repeated steps reuse their original acknowledgement.
test('mounted whole and nested selection builds complete private candidates with exact retry and resume', async () => {
  const book = await newBook(37);
  const startBody = {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  } as const;
  const startKey = crypto.randomUUID();
  let events = await preparationEventCount(book.catalogueId);
  const [started, eventsAfterStart, freshStartReplay] = await withFixedDateNow(
    Date.now(),
    async () =>
      [
        await f.native.call('POST', `${book.path}:prepareRelease`, startBody, { key: startKey }),
        await preparationEventCount(book.catalogueId),
        await f.native.call('POST', `${book.path}:prepareRelease`, startBody, { key: crypto.randomUUID() }),
      ] as const,
  );
  expect(started.status).toBe(202);
  expect(started.value).toMatchObject({
    catalogueId: book.catalogueId,
    stage: { state: 'building', mode: 'whole', candidateCount: '0' },
    candidate: null,
    candidateReady: false,
  });
  const stageId = startBody.stageId;
  expect(started.value.stageId).toBe(stageId);
  const stagePath = prepPath(book.path, stageId);
  expect(eventsAfterStart).toBe(++events);
  expect([freshStartReplay.value, await preparationEventCount(book.catalogueId)]).toEqual([started.value, events]);
  const wrongRouteStepId = newId((routeOf(book.catalogueId)! + 1) % ROUTES);
  const retainedCounts = async (retainedStageId: string) =>
    (
      await f.native.pool.query<{
        candidates: string;
        nativeSteps: string;
        advanceReceipts: string;
        candidatePages: string;
        stageTargetCount: string;
        targetRows: string;
      }>(
        `SELECT
           (SELECT count(*)::text FROM content.hosted_publication_staging_candidate
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS candidates,
           (SELECT count(*)::text FROM content.hosted_publication_staging_step
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS "nativeSteps",
           (SELECT count(*)::text FROM content.hosted_publication_staging_step
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND result_preparation IS NOT NULL)
            AS "advanceReceipts",
           (SELECT count(*)::text FROM content.hosted_version_release_candidate_page
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS "candidatePages",
           (SELECT target_observation_count::text FROM content.hosted_publication_staging
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS "stageTargetCount",
           (SELECT count(*)::text FROM content.hosted_publication_staging_target
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS "targetRows"`,
        [routeOf(book.catalogueId), book.catalogueId, retainedStageId],
      )
    ).rows[0];

  const wholeStepId = book.newId();
  const wholeStepKey = crypto.randomUUID();
  const wholeStep = await f.native.call('POST', `${stagePath}:advance`, { stepId: wholeStepId }, { key: wholeStepKey });
  expect(wholeStep.status).toBe(200);
  expect(wholeStep.value.stage).toMatchObject({ state: 'building', sourceFrontier: '19', candidateCount: '20' });
  const savedWholeCheckpoint = await f.native.pool.query<{ result_checkpoint: unknown }>(
    `SELECT result_checkpoint FROM content.hosted_publication_staging_step
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3 AND step_id=$4`,
    [routeOf(book.catalogueId), book.catalogueId, stageId, wholeStepId],
  );
  expect(savedWholeCheckpoint.rows[0]?.result_checkpoint).toEqual(wholeStep.value.stage);
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const freshStepReplay = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: wholeStepId },
    { key: crypto.randomUUID() },
  );
  expect([freshStepReplay.value, await preparationEventCount(book.catalogueId)]).toEqual([wholeStep.value, events]);
  const sourceMiddle = await f.native.call('POST', `${stagePath}:advance`, { stepId: book.newId() });
  expect(sourceMiddle.value.stage).toMatchObject({ state: 'building', sourceFrontier: '39', candidateCount: '40' });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const lastSourceStepId = book.newId();
  const sourceRemainder = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: lastSourceStepId },
    { key: crypto.randomUUID() },
  );
  expect(sourceRemainder.value.stage).toMatchObject({ state: 'ready', sourceExhausted: true, candidateCount: '41' });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const afterLastSource = await retainedCounts(stageId);
  const lastSourceReplay = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: lastSourceStepId },
    { key: crypto.randomUUID() },
  );
  expect(lastSourceReplay.value).toEqual(sourceRemainder.value);
  expect(await retainedCounts(stageId)).toEqual(afterLastSource);
  expect(await preparationEventCount(book.catalogueId)).toBe(events);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
  const wrongMaterialization = await f.native.call('POST', `${stagePath}:advance`, { stepId: wrongRouteStepId });
  expect(wrongMaterialization.status).toBe(412);

  const candidateBeginStepId = book.newId();
  const stageSeal = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: candidateBeginStepId },
    { key: crypto.randomUUID() },
  );
  expect(stageSeal.status).toBe(200);
  expect(stageSeal.value.stage.state).toBe('sealed');
  expect(stageSeal.value.candidate).toMatchObject({ coverageComplete: false, sealed: false });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const wrongPage = await f.native.call('POST', `${stagePath}:advance`, { stepId: wrongRouteStepId });
  expect(wrongPage.status).toBe(412);
  const beforeCandidatePage = await f.native.call('POST', `${stagePath}:progress`, {});
  expect(beforeCandidatePage.value.candidate).toMatchObject({ placementCount: '0', coverageComplete: false });
  const firstCandidatePageStepId = book.newId();
  const firstCandidatePage = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: firstCandidatePageStepId },
    { key: crypto.randomUUID() },
  );
  expect(firstCandidatePage.status).toBe(200);
  expect(firstCandidatePage.value.candidate).toMatchObject({ placementCount: '20', coverageComplete: false });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const secondCandidatePage = await f.native.call('POST', `${stagePath}:advance`, { stepId: book.newId() });
  expect(secondCandidatePage.status).toBe(200);
  expect(secondCandidatePage.value.candidate).toMatchObject({ placementCount: '40', coverageComplete: false });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);

  const beforeCandidateReplays = await retainedCounts(stageId);
  const beforeCandidateReplayEvents = await preparationEventCount(book.catalogueId);
  const previousRelease = await selectedRelease(book.catalogueId);
  const candidateBeginReplay = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: candidateBeginStepId },
    { key: crypto.randomUUID() },
  );
  const firstCandidatePageReplay = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: firstCandidatePageStepId },
    { key: crypto.randomUUID() },
  );
  expect(candidateBeginReplay.value).toEqual(stageSeal.value);
  expect(firstCandidatePageReplay.value).toEqual(firstCandidatePage.value);
  expect(await retainedCounts(stageId)).toEqual(beforeCandidateReplays);
  expect(await preparationEventCount(book.catalogueId)).toBe(beforeCandidateReplayEvents);
  expect(previousRelease).toBe(book.published.revisionId);
  expect(await selectedRelease(book.catalogueId)).toBe(previousRelease);

  const thirdCandidatePage = await f.native.call('POST', `${stagePath}:advance`, { stepId: book.newId() });
  expect(thirdCandidatePage.status).toBe(200);
  expect(thirdCandidatePage.value.candidate).toMatchObject({ placementCount: '41', coverageComplete: true });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const exhaustedStepId = book.newId();
  const exhaustedAdvance = await f.native.call('POST', `${stagePath}:advance`, { stepId: exhaustedStepId });
  expect(exhaustedAdvance.value.candidate).toMatchObject({ placementCount: '41', coverageComplete: true });
  expect(await preparationEventCount(book.catalogueId)).toBe(events);
  const afterExhaustedAdvance = await retainedCounts(stageId);
  const exhaustedReplay = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: exhaustedStepId },
    { key: crypto.randomUUID() },
  );
  expect(exhaustedReplay.value).toEqual(exhaustedAdvance.value);
  expect(await retainedCounts(stageId)).toEqual(afterExhaustedAdvance);
  expect(await preparationEventCount(book.catalogueId)).toBe(events);
  const sealedCandidate = await f.native.call('POST', `${stagePath}:seal`, {});
  expect(sealedCandidate.status).toBe(200);
  expect(sealedCandidate.value).toMatchObject({
    stage: { state: 'sealed' },
    candidate: { placementCount: '41', rootCount: '39', chapterCount: '39', coverageComplete: true, sealed: true },
    candidateReady: true,
  });
  expect(await preparationEventCount(book.catalogueId)).toBe(++events);
  const freshSealReplay = await f.native.call('POST', `${stagePath}:seal`, {}, { key: crypto.randomUUID() });
  expect([freshSealReplay.value, await preparationEventCount(book.catalogueId)]).toEqual([
    sealedCandidate.value,
    events,
  ]);

  // Both command receipts replay their original result even after native progress moved on.
  const replayedStart = await f.native.call('POST', `${book.path}:prepareRelease`, startBody, { key: startKey });
  expect(replayedStart.status).toBe(202);
  expect(replayedStart.value).toEqual(started.value);
  const replayedStep = await f.native.call(
    'POST',
    `${stagePath}:advance`,
    { stepId: wholeStepId },
    { key: wholeStepKey },
  );
  expect(replayedStep.status).toBe(200);
  expect(replayedStep.value).toEqual(wholeStep.value);
  expect(await retainedCounts(stageId)).toMatchObject({ stageTargetCount: '1', targetRows: '1' });

  const secondStageStartBody = {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  } as const;
  const secondStageStart = await f.native.call('POST', `${book.path}:prepareRelease`, secondStageStartBody);
  expect(secondStageStart.status).toBe(202);
  const secondStagePath = prepPath(book.path, secondStageStartBody.stageId);
  const foreignStageStep = await f.native.call(
    'POST',
    `${secondStagePath}:advance`,
    { stepId: wholeStepId },
    { key: crypto.randomUUID() },
  );
  expect(foreignStageStep.status).toBe(200);
  expect(foreignStageStep.value).toMatchObject({
    stageId: secondStageStartBody.stageId,
    stage: { state: 'building', candidateCount: '20' },
  });

  const selectedStartBody = {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'selection',
  } as const;
  const selectedStart = await f.native.call('POST', `${book.path}:prepareRelease`, selectedStartBody);
  expect(selectedStart.status).toBe(202);
  const selectedStage = prepPath(book.path, selectedStart.value.stageId as string);
  const firstBatchBody = { batchId: book.newId(), occurrenceIds: [book.rootPart, book.childPart] };
  const firstBatchKey = crypto.randomUUID();
  const eventsBeforeBatch = await preparationEventCount(book.catalogueId);
  const firstBatch = await f.native.call('POST', `${selectedStage}:appendSelectionBatch`, firstBatchBody, {
    key: firstBatchKey,
  });
  expect(firstBatch.status).toBe(200);
  expect(firstBatch.value.batch).toMatchObject({ itemCount: 2, firstInputPosition: '0' });
  const eventsAfterBatch = await preparationEventCount(book.catalogueId);
  expect(eventsAfterBatch).toBe(eventsBeforeBatch + 1);

  const replayedBatchWithFreshReceipt = await f.native.call(
    'POST',
    `${selectedStage}:appendSelectionBatch`,
    firstBatchBody,
    { key: crypto.randomUUID() },
  );
  expect(replayedBatchWithFreshReceipt.status).toBe(200);
  expect(replayedBatchWithFreshReceipt.value.batch.replayed).toBe(true);
  expect(replayedBatchWithFreshReceipt.value.stage.inputCount).toBe(firstBatch.value.stage.inputCount);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsAfterBatch);

  const mismatchedBatchReplay = await f.native.call(
    'POST',
    `${selectedStage}:appendSelectionBatch`,
    { ...firstBatchBody, occurrenceIds: [book.rootPart] },
    { key: crypto.randomUUID() },
  );
  expect(mismatchedBatchReplay.status).toBe(412);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsAfterBatch);

  const secondBatch = await f.native.call('POST', `${selectedStage}:appendSelectionBatch`, {
    batchId: book.newId(),
    occurrenceIds: [book.nestedChapter],
  });
  expect(secondBatch.status).toBe(200);
  const freezeKey = crypto.randomUUID();
  const frozen = await f.native.call(
    'POST',
    `${selectedStage}:freezeSelection`,
    { expectedInputCount: '3' },
    { key: freezeKey },
  );
  expect(frozen.status).toBe(200);
  expect(frozen.value.stage).toMatchObject({ state: 'building', inputCount: '3' });

  const selectionStepId = book.newId();
  const selectionStepKey = crypto.randomUUID();
  const settled = await f.native.call(
    'POST',
    `${selectedStage}:advance`,
    { stepId: selectionStepId },
    { key: selectionStepKey },
  );
  expect(settled.status).toBe(200);
  expect(settled.value.stage.state).toBe('closing');
  const closed = await f.native.call('POST', `${selectedStage}:advance`, { stepId: book.newId() });
  expect(closed.status).toBe(200);
  expect(closed.value.stage.state).toBe('ready');
  const selectedSeal = await f.native.call('POST', `${selectedStage}:seal`, {});
  expect(selectedSeal.status).toBe(200);
  expect(selectedSeal.value.stage.state).toBe('sealed');
  const selectedPage = await f.native.call('POST', `${selectedStage}:advance`, { stepId: book.newId() });
  expect(selectedPage.status).toBe(200);
  expect(selectedPage.value.candidate).toMatchObject({ placementCount: '3', coverageComplete: true });
  const selectedCandidate = await f.native.call('POST', `${selectedStage}:seal`, {});
  expect(selectedCandidate.status).toBe(200);
  expect(selectedCandidate.value).toMatchObject({
    candidate: { placementCount: '3', sealed: true },
    candidateReady: true,
  });
  const selectedCounts = await retainedCounts(selectedStartBody.stageId);
  expect(selectedCounts).toMatchObject({ stageTargetCount: '1', targetRows: '1' });
  const replayedSelectionStep = await f.native.call(
    'POST',
    `${selectedStage}:advance`,
    { stepId: selectionStepId },
    { key: selectionStepKey },
  );
  expect(replayedSelectionStep.status).toBe(200);
  expect(replayedSelectionStep.value).toEqual(settled.value);
  expect(await retainedCounts(selectedStartBody.stageId)).toEqual(selectedCounts);

  const revisedDraft = await f.native.call('POST', `${book.path}:appendRootChapter`, {
    expectedRevisionId: book.created.revisionId,
    occurrenceId: book.newId(),
    title: 'A later draft edit',
    target: book.target,
  });
  expect(revisedDraft.status).toBe(200);
  const frozenNoOp = await f.native.call(
    'POST',
    `${selectedStage}:freezeSelection`,
    { expectedInputCount: '3' },
    { key: crypto.randomUUID() },
  );
  expect(frozenNoOp.status).toBe(200);
  expect(frozenNoOp.value.stage.state).toBe('sealed');

  const eventsBeforeExpiryReplay = await preparationEventCount(book.catalogueId);
  const expiryReplay = await withStageObservation(f.native.pool, selectedStartBody.stageId, 'expired', () =>
    f.native.call('POST', `${selectedStage}:appendSelectionBatch`, firstBatchBody, { key: crypto.randomUUID() }),
  );
  expect(expiryReplay.status).toBe(200);
  expect(expiryReplay.value.stage.state).toBe('expired');
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeExpiryReplay + 1);

  const retainedExpiryReplay = await f.native.call('POST', `${selectedStage}:appendSelectionBatch`, firstBatchBody, {
    key: crypto.randomUUID(),
  });
  expect(retainedExpiryReplay.value.stage.state).toBe('expired');
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeExpiryReplay + 1);

  const replayedBatch = await f.native.call('POST', `${selectedStage}:appendSelectionBatch`, firstBatchBody, {
    key: firstBatchKey,
  });
  expect(replayedBatch.status).toBe(200);
  expect(replayedBatch.value).toEqual(firstBatch.value);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeExpiryReplay + 1);
  const eventsBeforeFreezeReplay = await preparationEventCount(book.catalogueId);
  const replayedFreeze = await f.native.call(
    'POST',
    `${selectedStage}:freezeSelection`,
    { expectedInputCount: '3' },
    { key: freezeKey },
  );
  expect(replayedFreeze.status).toBe(200);
  expect(replayedFreeze.value).toEqual(frozen.value);
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeFreezeReplay);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
});

test('Advance emits when its locked observation persists stage expiry', async () => {
  const book = await newBook();
  const start = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(start.status).toBe(202);
  const before = await preparationEventCount(book.catalogueId);
  const expired = await withStageObservation(f.native.pool, start.value.stageId, 'expired', () =>
    f.native.call('POST', `${prepPath(book.path, start.value.stageId)}:advance`, { stepId: book.newId() }),
  );
  expect(expired.status).toBe(200);
  expect(expired.value.stage.state).toBe('expired');
  expect(await preparationEventCount(book.catalogueId)).toBe(before + 1);
});

test('selection progress exposes only its pinned binding and rejects new batches after either pointer changes', async () => {
  const draftBook = await newBook();
  const draftStart = await f.native.call('POST', `${draftBook.path}:prepareRelease`, {
    stageId: draftBook.newId(),
    expectedRevisionId: draftBook.created.revisionId,
    expectedPublicationId: draftBook.published.revisionId,
    mode: 'selection',
  });
  expect(draftStart.status).toBe(202);
  expect(draftStart.value.stage).toMatchObject({
    sourceRevisionId: draftBook.created.revisionId,
    expectedHeadRevisionId: draftBook.created.revisionId,
    expectedPublicationId: draftBook.published.revisionId,
  });
  const draftStageId = draftStart.value.stageId as string;
  const draftStage = prepPath(draftBook.path, draftStageId);
  const firstBody = { batchId: draftBook.newId(), occurrenceIds: [draftBook.rootPart] };
  const firstKey = crypto.randomUUID();
  const firstBatch = await f.native.call('POST', `${draftStage}:appendSelectionBatch`, firstBody, { key: firstKey });
  expect(firstBatch.status).toBe(200);
  const draftBatchEvents = await preparationEventCount(draftBook.catalogueId);

  const revised = await f.native.call('POST', `${draftBook.path}:appendRootChapter`, {
    expectedRevisionId: draftBook.created.revisionId,
    occurrenceId: draftBook.newId(),
    title: 'A later draft edit',
    target: draftBook.target,
  });
  expect(revised.status).toBe(200);
  const replayed = await f.native.call('POST', `${draftStage}:appendSelectionBatch`, firstBody, { key: firstKey });
  expect(replayed.status).toBe(200);
  expect(replayed.value).toEqual(firstBatch.value);
  const freshReceiptReplay = await f.native.call('POST', `${draftStage}:appendSelectionBatch`, firstBody, {
    key: crypto.randomUUID(),
  });
  expect(freshReceiptReplay.status).toBe(200);
  expect(freshReceiptReplay.value.batch.replayed).toBe(true);
  expect(freshReceiptReplay.value.stage.inputCount).toBe('1');
  expect(await preparationEventCount(draftBook.catalogueId)).toBe(draftBatchEvents);

  const blockedDraftBatch = await f.native.call('POST', `${draftStage}:appendSelectionBatch`, {
    batchId: draftBook.newId(),
    occurrenceIds: [draftBook.childPart],
  });
  expect(blockedDraftBatch.status).toBe(412);
  const blockedDraftFreeze = await f.native.call('POST', `${draftStage}:freezeSelection`, { expectedInputCount: '1' });
  expect(blockedDraftFreeze.status).toBe(412);
  const draftProgress = await f.native.call('POST', `${draftStage}:progress`, {});
  expect(draftProgress.value.stage).toMatchObject({
    state: 'collecting',
    inputVersion: '1',
    inputCount: '1',
    sourceRevisionId: draftBook.created.revisionId,
    expectedHeadRevisionId: draftBook.created.revisionId,
    expectedPublicationId: draftBook.published.revisionId,
  });

  const releaseBook = await newBook();
  const releaseStart = await f.native.call('POST', `${releaseBook.path}:prepareRelease`, {
    stageId: releaseBook.newId(),
    expectedRevisionId: releaseBook.created.revisionId,
    expectedPublicationId: releaseBook.published.revisionId,
    mode: 'selection',
  });
  expect(releaseStart.status).toBe(202);
  const releaseStage = prepPath(releaseBook.path, releaseStart.value.stageId as string);
  const releaseBatchBody = { batchId: releaseBook.newId(), occurrenceIds: [releaseBook.rootPart] };
  const releaseBatch = await f.native.call('POST', `${releaseStage}:appendSelectionBatch`, releaseBatchBody, {
    key: crypto.randomUUID(),
  });
  expect(releaseBatch.status).toBe(200);
  const releaseBatchEvents = await preparationEventCount(releaseBook.catalogueId);
  const changedRelease = await f.native.call('POST', `${releaseBook.path}:publish`, {
    expectedRevisionId: releaseBook.created.revisionId,
    expectedPublicationId: releaseBook.published.revisionId,
    occurrenceIds: [releaseBook.rootPart, releaseBook.childPart, releaseBook.nestedChapter],
  });
  expect(changedRelease.status).toBe(200);
  const replayedReleaseBatch = await f.native.call('POST', `${releaseStage}:appendSelectionBatch`, releaseBatchBody, {
    key: crypto.randomUUID(),
  });
  expect(replayedReleaseBatch.status).toBe(200);
  expect(replayedReleaseBatch.value.batch.replayed).toBe(true);
  expect(replayedReleaseBatch.value.stage.inputCount).toBe('1');
  expect(await preparationEventCount(releaseBook.catalogueId)).toBe(releaseBatchEvents);
  const blockedReleaseBatch = await f.native.call('POST', `${releaseStage}:appendSelectionBatch`, {
    batchId: releaseBook.newId(),
    occurrenceIds: [releaseBook.rootPart],
  });
  expect(blockedReleaseBatch.status).toBe(412);
  const blockedReleaseFreeze = await f.native.call('POST', `${releaseStage}:freezeSelection`, {
    expectedInputCount: '1',
  });
  expect(blockedReleaseFreeze.status).toBe(412);
  const releaseProgress = await f.native.call('POST', `${releaseStage}:progress`, {});
  expect(releaseProgress.value.stage).toMatchObject({
    state: 'collecting',
    inputVersion: '1',
    inputCount: '1',
    sourceRevisionId: releaseBook.created.revisionId,
    expectedHeadRevisionId: releaseBook.created.revisionId,
    expectedPublicationId: releaseBook.published.revisionId,
  });
  expect(await selectedRelease(releaseBook.catalogueId)).toBe(changedRelease.value.revisionId);
});

// Given an unpublished Book has more than one draft choice and already bound language bodies.
// When an author prepares a first release for a selected root.
// Then the prepared result carries only the requested placements and exact body alternatives.
test('first publication prepares only the selected private root and its exact language bodies', async () => {
  const opening = await f.native.thread('draft');
  const english = fromPlainText('The lantern stayed lit until the ferry docked.');
  const french = fromPlainText('La lanterne est restée allumée jusqu’à l’arrivée du bac.');
  const englishPost = await f.native.thread('draft', english);
  const target = f.target(englishPost);
  const alternative = f.target(await f.native.thread('draft', french));
  const excluded = f.target(await f.native.thread('draft'));
  const catalogueId = opening.firstPost.id;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const id = () => f.newOccurrenceIdFor(catalogueId);
  const root = id();
  const part = id();
  const child = id();
  let { revisionId } = await f.native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: opening.id,
    placements: [],
  });
  for (const [occurrenceId, parentId, title, placement] of [
    [root, null, 'Selected chapter', { kind: 'chapter', target }],
    [part, null, 'Excluded part', { kind: 'part' }],
    [child, part, 'Excluded chapter', { kind: 'chapter', target: excluded }],
  ] as const) {
    ({ revisionId } = await f.native.command(
      `${path}:insertDraftPoint`,
      { expectedRevisionId: revisionId, occurrenceId, parentId, beforeOccurrenceId: null, title, placement },
      200,
    ));
  }
  for (const [language, bodyTarget, title] of [
    ['en', target, 'Selected chapter'],
    ['fr', alternative, 'Chapitre choisi'],
  ] as const) {
    ({ revisionId } = await f.native.command(
      `${path}/occurrences/${root}:bindLanguage`,
      {
        expectedRevisionId: revisionId,
        language,
        title,
        target: bodyTarget,
        ...(language === 'en' && { makeDefault: true }),
      },
      200,
    ));
  }

  const freezeSelection = async (occurrenceId: string) => {
    const stageId = id();
    const stagePath = prepPath(path, stageId);
    await f.native.command(
      `${path}:prepareRelease`,
      { stageId, expectedRevisionId: revisionId, expectedPublicationId: null, mode: 'selection' },
      202,
    );
    const batch = await f.native.command(
      `${stagePath}:appendSelectionBatch`,
      { batchId: id(), occurrenceIds: [occurrenceId] },
      200,
    );
    expect(batch.stage.inputCount).toBe('1');
    const frozen = await f.native.command(`${stagePath}:freezeSelection`, { expectedInputCount: '1' }, 200);
    expect(frozen.stage).toMatchObject({ state: 'building', inputVersion: '1' });
    return stagePath;
  };
  const stage = await freezeSelection(root);
  expect((await f.native.call('POST', `${stage}:advance`, { stepId: id() }, { other: true })).status).toBe(403);
  expect((await f.native.call('POST', `${stage}:startActivation`, {})).status).toBe(412);

  let progress = await f.native.command(`${stage}:advance`, { stepId: id() }, 200);
  expect(progress.stage).toMatchObject({ state: 'closing', settledInputCount: '1', candidateCount: '1' });

  const missingParent = await freezeSelection(child);
  await f.native.command(`${missingParent}:advance`, { stepId: id() }, 200);
  const rejected = await f.native.command(`${missingParent}:advance`, { stepId: id() }, 200);
  expect(rejected.stage).toMatchObject({ state: 'failed', failure: 'missing_ancestor' });
  expect((await f.native.call('POST', `${missingParent}:seal`, {})).status).toBe(412);

  for (let page = 0; !progress.candidate?.coverageComplete; page++) {
    expect(page).toBeLessThan(8);
    progress = await f.native.command(`${stage}:advance`, { stepId: id() }, 200);
  }
  expect(progress.candidate).toMatchObject({ placementCount: '1', rootCount: '1', chapterCount: '1' });
  expect(await selectedRelease(catalogueId)).toBeNull();
  const sealed = await f.native.command(`${stage}:seal`, {}, 200);
  expect(sealed.candidateReady).toBe(true);
  expect(await selectedRelease(catalogueId)).toBeNull();
  expect((await f.native.call('GET', path, undefined, { anonymous: true })).status).toBe(404);

  const wholeStageId = id();
  const wholeStage = prepPath(path, wholeStageId);
  await f.native.command(
    `${path}:prepareRelease`,
    { stageId: wholeStageId, expectedRevisionId: revisionId, expectedPublicationId: null, mode: 'whole' },
    202,
  );
  const wholePage = await f.native.command(`${wholeStage}:advance`, { stepId: id() }, 200);
  expect(wholePage.stage).toMatchObject({ state: 'ready', candidateCount: '3' });

  const openingTarget = f.target(opening);
  const consent = (source: typeof target) =>
    f.native.command(`/v1/posts/${source.postId}:issueRevisionDisclosure`, { catalogueId, target: source }, 200);
  await consent(openingTarget);
  await consent(target);
  const frenchConsent = await consent(alternative);
  const started = await f.native.command(`${stage}:startActivation`, {}, 200);
  expect(started).toMatchObject({ state: 'checking', checkedTargetCount: '0', publicationId: null });
  const foreign = await f.native.call('POST', `${stage}:advanceActivation`, {}, { other: true });
  expect(foreign.status).toBe(403);
  expect(foreign.value).not.toHaveProperty('reason');

  const privateCatalogue = await f.native.call('POST', `${stage}:advanceActivation`, {});
  expect(privateCatalogue.status).toBe(412);
  expect(privateCatalogue.value).toMatchObject({ reason: 'catalogue_not_public', effect_status: 'not_applied' });
  expect(await selectedRelease(catalogueId)).toBeNull();

  const publishedOpening = await f.native.revise(opening.firstPost, {
    body: fromPlainText('Opening'),
    visibility: 'published',
  });
  expect(publishedOpening.status).toBe(200);
  const anonymous = { anonymous: true };
  expect((await f.native.call('GET', `/v1/posts/${catalogueId}`, undefined, anonymous)).status).toBe(200);
  expect((await f.native.call('GET', path, undefined, anonymous)).status).toBe(404);
  await f.native.command(
    `/v1/posts/${alternative.postId}:revokeRevisionDisclosure`,
    { disclosureId: frenchConsent.disclosureId, catalogueId, target: alternative },
    200,
  );
  const missingFrenchConsent = await f.native.call('POST', `${stage}:advanceActivation`, {});
  expect(missingFrenchConsent.status).toBe(412);
  expect(missingFrenchConsent.value).toMatchObject({ reason: 'chapter_not_eligible', effect_status: 'not_applied' });
  expect(await selectedRelease(catalogueId)).toBeNull();

  await consent(alternative);
  let activation = started;
  for (let page = 0; activation.state !== 'activated'; page++) {
    expect(page).toBeLessThan(6);
    const operation = activation.state === 'ready' ? 'activate' : 'advanceActivation';
    activation = await f.native.command(`${stage}:${operation}`, {}, 200);
    expect(activation.candidateGenerationId).toBe(started.candidateGenerationId);
    if (activation.state !== 'activated') expect(await selectedRelease(catalogueId)).toBeNull();
  }
  const activated = activation;
  expect(await selectedRelease(catalogueId)).toBe(activated.publicationId);
  expect((await f.native.call('POST', `${wholeStage}:advance`, { stepId: id() })).status).toBe(412);
  await f.native.command(`${wholeStage}:cancel`, {}, 200);

  const publication = `kind=publication&revisionId=${activated.publicationId}`;
  const catalogue = await f.native.call('GET', `${path}?${publication}&includeTitle=1`, undefined, anonymous);
  expect(catalogue.status).toBe(200);
  expect(catalogue.value).toMatchObject({ title: 'Publication', sourceRevisionId: revisionId });
  const later = await f.native.revise(englishPost.firstPost, { body: fromPlainText('Later private chapter.') });
  expect(later.status).toBe(200);
  expect(later.value.post.revisionId).not.toBe(target.revisionId);
  for (const [language, bodyTarget, title, body] of [
    ['en', target, 'Selected chapter', english],
    ['fr', alternative, 'Chapitre choisi', french],
  ] as const) {
    const exact = new URLSearchParams({
      language,
      targetPostId: bodyTarget.postId,
      targetRevisionId: bodyTarget.revisionId,
      targetSha256: bodyTarget.sha256,
    });
    const read = await f.native.call(
      'GET',
      `${path}/occurrences/${root}/body?${publication}&${exact}`,
      undefined,
      anonymous,
    );
    expect(read.status, JSON.stringify(read.value)).toBe(200);
    expect(read.value).toMatchObject({
      selectedLanguage: language,
      occurrence: { title, target: bodyTarget },
      document: { canonicalBytes: Buffer.from(serializeDocument(body)).toString('base64'), sha256: bodyTarget.sha256 },
    });
    expect((await f.native.call('GET', `/v1/posts/${bodyTarget.postId}`, undefined, anonymous)).status).toBe(404);
    expect((await f.native.call('GET', `/v1/threads/${bodyTarget.threadId}`, undefined, anonymous)).status).toBe(404);
  }
  const languages = await f.native.call(
    'GET',
    `${path}/occurrences/${root}/languages?${publication}&limit=20`,
    undefined,
    anonymous,
  );
  expect(languages.status).toBe(200);
  expect(languages.value.items.map((item: { language: string }) => item.language)).toEqual(['en', 'fr']);
  for (const occurrenceId of [part, child])
    expect(
      (await f.native.call('GET', `${path}/occurrences/${occurrenceId}?${publication}`, undefined, anonymous)).status,
    ).toBe(404);

  const otherOccurrence = f.newOccurrenceId();
  const otherPath = `/v1/hostedCatalogues/${f.catalogueId}`;
  const other = await f.native.command('/v1/hostedCatalogues', {
    postId: f.catalogueId,
    threadId: f.threadId,
    placements: [
      { occurrenceId: otherOccurrence, parentId: null, position: 0, title: 'Private source', kind: 'chapter', target },
    ],
  });
  const otherRelease = await f.native.command(
    `${otherPath}:publish`,
    {
      expectedRevisionId: other.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [otherOccurrence],
    },
    200,
  );
  const otherChapter = await f.native.call(
    'GET',
    `${otherPath}/occurrences/${otherOccurrence}/body?kind=publication&revisionId=${otherRelease.revisionId}`,
    undefined,
    anonymous,
  );
  expect(otherChapter.status).toBe(200);
  expect(otherChapter.value).toMatchObject({ occurrence: { availability: 'unavailable' }, document: null });
  expect(otherChapter.value.occurrence).not.toHaveProperty('title');
  expect(otherChapter.value.occurrence).not.toHaveProperty('target');
});

test('sealed comparison reviews an exact language removal, replacement and addition before activation', async () => {
  const book = await newBook(20);
  const { catalogueId, path, target, publicChapter, newId } = book;
  const frenchBody = fromPlainText('Le texte français reste dans la première édition.');
  const french = f.target(await f.native.thread('draft', frenchBody));
  await f.native.command(`/v1/posts/${french.postId}:issueRevisionDisclosure`, { catalogueId, target: french }, 200);
  const bind = (
    expectedRevisionId: string,
    language: string,
    title: string,
    body: typeof target | null,
    makeDefault?: boolean,
  ) =>
    f.native.command(
      `${path}/occurrences/${publicChapter}:bindLanguage`,
      {
        expectedRevisionId,
        language,
        title,
        target: body,
        ...(makeDefault ? { makeDefault } : {}),
      },
      200,
    );
  const english = await bind(book.created.revisionId, 'en', 'Existing release A', target, true);
  const both = await bind(english.revisionId, 'fr', 'Première édition', french);
  const occurrenceIds = book.placements
    .filter(({ parentId, kind }) => parentId === null && kind === 'chapter')
    .map(({ occurrenceId }) => occurrenceId);
  const previous = await f.native.command(
    `${path}:publish`,
    {
      expectedRevisionId: both.revisionId,
      expectedPublicationId: book.published.revisionId,
      occurrenceIds,
    },
    200,
  );
  const cleared = await bind(both.revisionId, 'fr', 'Première édition', null);
  const updated = await f.native.command(
    `${path}:updateDraftPoint`,
    {
      expectedRevisionId: cleared.revisionId,
      occurrenceId: publicChapter,
      title: 'Second edition',
      target,
    },
    200,
  );
  const added = newId();
  const draft = await f.native.command(
    `${path}:appendRootChapter`,
    {
      expectedRevisionId: updated.revisionId,
      occurrenceId: added,
      title: 'New chapter',
      target,
    },
    200,
  );
  const stageId = newId();
  const stage = prepPath(path, stageId);
  const expectedPublicationId = previous.revisionId;
  let preparation = await f.native.command(
    `${path}:prepareRelease`,
    {
      stageId,
      expectedRevisionId: draft.revisionId,
      expectedPublicationId,
      mode: 'selection',
    },
    202,
  );
  await f.native.command(
    `${stage}:appendSelectionBatch`,
    { batchId: newId(), occurrenceIds: [...occurrenceIds, added] },
    200,
  );
  await f.native.command(`${stage}:freezeSelection`, { expectedInputCount: String(occurrenceIds.length + 1) }, 200);
  for (let page = 0; !preparation.candidate?.coverageComplete; page++) {
    expect(page).toBeLessThan(10);
    preparation = await f.native.command(`${stage}:advance`, { stepId: newId() }, 200);
  }
  const sealed = await f.native.command(`${stage}:seal`, {}, 200);
  const candidateGenerationId = sealed.candidate.generationId;
  const query = new URLSearchParams({ candidateGenerationId, expectedPublicationId });
  const compare = () => `${stage}/comparison?${query}`;
  expect((await f.native.call('GET', compare(), undefined, { anonymous: true })).status).toBe(401);
  expect((await f.native.call('GET', compare(), undefined, { other: true })).status).toBe(404);
  const changes = [];
  let firstCursor: string | null = null;
  for (let page = 0; ; page++) {
    expect(page).toBeLessThan(6);
    const response = await f.native.call('GET', compare());
    expect(response.status, JSON.stringify(response.value)).toBe(200);
    expect(response.value).toMatchObject({
      catalogueId,
      stageId,
      candidateGenerationId,
      expectedPublicationId,
      sourceRevisionId: draft.revisionId,
    });
    expect(response.value.items.length).toBeLessThanOrEqual(20);
    changes.push(...response.value.items);
    if (page === 0) firstCursor = response.value.nextCursor;
    if (!response.value.nextCursor) break;
    query.set('cursor', response.value.nextCursor);
  }
  expect(firstCursor).toEqual(expect.any(String));
  expect(changes).toEqual([
    {
      occurrenceId: publicChapter,
      language: 'en',
      change: 'replaced',
      before: { title: 'Existing release A', target, isDefault: true },
      after: { title: 'Second edition', target, isDefault: true },
    },
    {
      occurrenceId: added,
      language: null,
      change: 'added',
      before: null,
      after: { title: 'New chapter', target, isDefault: true },
    },
    {
      occurrenceId: publicChapter,
      language: 'fr',
      change: 'removed',
      before: { title: 'Première édition', target: french, isDefault: false },
      after: null,
    },
  ]);
  expect(await selectedRelease(catalogueId)).toBe(expectedPublicationId);
  let activation = await f.native.command(`${stage}:startActivation`, {}, 200);
  for (let page = 0; activation.state !== 'ready'; page++) {
    expect(page).toBeLessThan(4);
    activation = await f.native.command(`${stage}:advanceActivation`, {}, 200);
  }
  const active = await f.native.command(`${stage}:activate`, {}, 200);
  query.set('cursor', firstCursor!);
  expect((await f.native.call('GET', compare())).status).toBe(412);
  const read = (publicationId: string, suffix: string) =>
    f.native.call(
      'GET',
      `${path}/occurrences/${publicChapter}/${suffix}&kind=publication&revisionId=${publicationId}`,
      undefined,
      { anonymous: true },
    );
  const languages = await read(active.publicationId, 'languages?limit=20');
  expect(languages.status).toBe(200);
  expect(languages.value.items.map((item: { language: string }) => item.language)).toEqual(['en']);
  const exactFrench = `body?language=fr&targetPostId=${french.postId}&targetRevisionId=${french.revisionId}&targetSha256=${french.sha256}`;
  expect((await read(active.publicationId, exactFrench)).value.document).toBeNull();
  expect((await read(expectedPublicationId, exactFrench)).value).toMatchObject({
    selectedLanguage: 'fr',
    document: { canonicalBytes: Buffer.from(serializeDocument(frenchBody)).toString('base64'), sha256: french.sha256 },
  });
});

test('selection advance replays acknowledged steps and fences stale settlement and closure', async () => {
  const startSelection = async (book: Awaited<ReturnType<typeof newBook>>, occurrenceIds: string[]) => {
    const started = await f.native.call('POST', `${book.path}:prepareRelease`, {
      stageId: book.newId(),
      expectedRevisionId: book.created.revisionId,
      expectedPublicationId: book.published.revisionId,
      mode: 'selection',
    });
    expect(started.status).toBe(202);
    const stageId = started.value.stageId as string;
    const stagePath = prepPath(book.path, stageId);
    expect(
      (
        await f.native.call('POST', `${stagePath}:appendSelectionBatch`, {
          batchId: book.newId(),
          occurrenceIds,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await f.native.call('POST', `${stagePath}:freezeSelection`, {
          expectedInputCount: String(occurrenceIds.length),
        })
      ).status,
    ).toBe(200);
    return { stageId, stagePath };
  };
  const stepTotals = async (book: Awaited<ReturnType<typeof newBook>>, stageId: string) =>
    (
      await f.native.pool.query<{ candidates: string; steps: string }>(
        `SELECT
           (SELECT count(*)::text FROM content.hosted_publication_staging_candidate
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS candidates,
           (SELECT count(*)::text FROM content.hosted_publication_staging_step
            WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3) AS steps`,
        [routeOf(book.catalogueId), book.catalogueId, stageId],
      )
    ).rows[0];

  const settlementBook = await newBook(20);
  const settlement = await startSelection(
    settlementBook,
    settlementBook.placements.map(({ occurrenceId }) => occurrenceId),
  );
  const settledStepId = settlementBook.newId();
  const settled = await f.native.call(
    'POST',
    `${settlement.stagePath}:advance`,
    { stepId: settledStepId },
    { key: crypto.randomUUID() },
  );
  expect(settled.status).toBe(200);
  expect(settled.value.stage).toMatchObject({ state: 'building', settledInputCount: '20', candidateCount: '20' });
  const revised = await f.native.call('POST', `${settlementBook.path}:appendRootChapter`, {
    expectedRevisionId: settlementBook.created.revisionId,
    occurrenceId: settlementBook.newId(),
    title: 'A later draft edit',
    target: settlementBook.target,
  });
  expect(revised.status).toBe(200);
  const settledReplay = await f.native.call(
    'POST',
    `${settlement.stagePath}:advance`,
    { stepId: settledStepId },
    { key: crypto.randomUUID() },
  );
  expect(settledReplay.status).toBe(200);
  expect(settledReplay.value).toEqual(settled.value);
  expect(
    (await f.native.call('POST', `${settlement.stagePath}:advance`, { stepId: settlementBook.newId() })).status,
  ).toBe(412);
  expect((await f.native.call('POST', `${settlement.stagePath}:progress`, {})).value.stage).toMatchObject({
    state: 'building',
    settledInputCount: '20',
    candidateCount: '20',
  });
  expect(await stepTotals(settlementBook, settlement.stageId)).toEqual({ candidates: '20', steps: '1' });
  expect(await selectedRelease(settlementBook.catalogueId)).toBe(settlementBook.published.revisionId);

  const closureBook = await newBook();
  const closure = await startSelection(closureBook, [closureBook.nestedChapter]);
  const closingStepId = closureBook.newId();
  const closing = await f.native.call(
    'POST',
    `${closure.stagePath}:advance`,
    { stepId: closingStepId },
    { key: crypto.randomUUID() },
  );
  expect(closing.status).toBe(200);
  expect(closing.value.stage).toMatchObject({ state: 'closing', candidateCount: '1', closureCheckedCount: '0' });
  const changedRelease = await f.native.call('POST', `${closureBook.path}:publish`, {
    expectedRevisionId: closureBook.created.revisionId,
    expectedPublicationId: closureBook.published.revisionId,
    occurrenceIds: [closureBook.rootPart, closureBook.childPart, closureBook.nestedChapter],
  });
  expect(changedRelease.status).toBe(200);
  const closingReplay = await f.native.call(
    'POST',
    `${closure.stagePath}:advance`,
    { stepId: closingStepId },
    { key: crypto.randomUUID() },
  );
  expect(closingReplay.status).toBe(200);
  expect(closingReplay.value).toEqual(closing.value);
  expect((await f.native.call('POST', `${closure.stagePath}:advance`, { stepId: closureBook.newId() })).status).toBe(
    412,
  );
  expect((await f.native.call('POST', `${closure.stagePath}:progress`, {})).value.stage).toMatchObject({
    state: 'closing',
    candidateCount: '1',
    closureFrontier: '-1',
    closureCheckedCount: '0',
  });
  expect(await stepTotals(closureBook, closure.stageId)).toEqual({ candidates: '1', steps: '1' });
  expect(await selectedRelease(closureBook.catalogueId)).toBe(changedRelease.value.revisionId);
});

test('whole-source advance replays retained steps and rejects stale draft or publication pointers', async () => {
  const book = await newBook(22);
  const candidateCount = async (stageId: string) =>
    Number(
      (
        await f.native.pool.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM content.hosted_publication_staging_candidate WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3',
          [routeOf(book.catalogueId), book.catalogueId, stageId],
        )
      ).rows[0]?.count ?? '0',
    );

  const firstStageId = book.newId();
  const firstStagePath = prepPath(book.path, firstStageId);
  const firstStart = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: firstStageId,
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(firstStart.status).toBe(202);
  const firstStepId = book.newId();
  const firstStep = await f.native.call(
    'POST',
    `${firstStagePath}:advance`,
    { stepId: firstStepId },
    { key: crypto.randomUUID() },
  );
  expect(firstStep.status).toBe(200);
  expect(firstStep.value.stage).toMatchObject({ state: 'building', sourceFrontier: '19', candidateCount: '20' });

  const revised = await f.native.call('POST', `${book.path}:appendRootChapter`, {
    expectedRevisionId: book.created.revisionId,
    occurrenceId: book.newId(),
    title: 'A later draft edit',
    target: book.target,
  });
  expect(revised.status).toBe(200);
  const firstReplay = await f.native.call(
    'POST',
    `${firstStagePath}:advance`,
    { stepId: firstStepId },
    { key: crypto.randomUUID() },
  );
  expect(firstReplay.status).toBe(200);
  expect(firstReplay.value).toEqual(firstStep.value);
  expect((await f.native.call('POST', `${firstStagePath}:advance`, { stepId: book.newId() })).status).toBe(412);
  expect((await f.native.call('POST', `${firstStagePath}:progress`, {})).value.stage).toMatchObject({
    state: 'building',
    sourceFrontier: '19',
    candidateCount: '20',
  });
  expect(await candidateCount(firstStageId)).toBe(20);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const secondStageId = book.newId();
  const secondStagePath = prepPath(book.path, secondStageId);
  const secondStart = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: secondStageId,
    expectedRevisionId: revised.value.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(secondStart.status).toBe(202);
  const secondStep = await f.native.call('POST', `${secondStagePath}:advance`, { stepId: book.newId() });
  expect(secondStep.status).toBe(200);
  expect(secondStep.value.stage).toMatchObject({ state: 'building', sourceFrontier: '19', candidateCount: '20' });
  const movedRelease = await f.native.call('POST', `${book.path}:publish`, {
    expectedRevisionId: revised.value.revisionId,
    expectedPublicationId: book.published.revisionId,
    occurrenceIds: [book.rootPart, book.childPart, book.nestedChapter],
  });
  expect(movedRelease.status).toBe(200);
  expect((await f.native.call('POST', `${secondStagePath}:advance`, { stepId: book.newId() })).status).toBe(412);
  expect((await f.native.call('POST', `${secondStagePath}:progress`, {})).value.stage).toMatchObject({
    state: 'building',
    sourceFrontier: '19',
    candidateCount: '20',
  });
  expect(await candidateCount(secondStageId)).toBe(20);
  expect(await selectedRelease(book.catalogueId)).toBe(movedRelease.value.revisionId);
});

test('mounted boundary rejects malformed batches and non-authors; cancel and stale intents keep A selected', async () => {
  const book = await newBook();
  const start = (mode: 'whole' | 'selection' = 'whole') =>
    f.native.call('POST', `${book.path}:prepareRelease`, {
      stageId: book.newId(),
      expectedRevisionId: book.created.revisionId,
      expectedPublicationId: book.published.revisionId,
      mode,
    });

  const cancelledStart = await start();
  expect(cancelledStart.status).toBe(202);
  const cancelledPath = prepPath(book.path, cancelledStart.value.stageId as string);
  const denied = await f.native.call('POST', `${cancelledPath}:progress`, {}, { other: true });
  expect(denied.status).toBe(403);
  const malformed = await f.native.call('POST', `${cancelledPath}:appendSelectionBatch`, {
    batchId: book.newId(),
    occurrenceIds: Array.from({ length: HOSTED_PUBLICATION_STAGING_BATCH_LIMIT + 1 }, () => book.newId()),
  });
  expect(malformed.status).toBe(400);
  const cancelled = await f.native.call('POST', `${cancelledPath}:cancel`, {});
  expect(cancelled.status).toBe(200);
  expect(cancelled.value.stage.state).toBe('cancelled');
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const staleHead = await f.native.call('POST', `${book.path}:appendRootChapter`, {
    expectedRevisionId: book.created.revisionId,
    occurrenceId: book.newId(),
    title: 'A later draft edit',
    target: book.target,
  });
  expect(staleHead.status).toBe(200);
  const staleStart = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(staleStart.status).toBe(412);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const duplicateStart = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: book.newId(),
    expectedRevisionId: staleHead.value.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'selection',
  });
  expect(duplicateStart.status).toBe(202);
  const duplicatePath = prepPath(book.path, duplicateStart.value.stageId as string);
  const unknown = book.newId();
  const duplicateBatch = await f.native.call('POST', `${duplicatePath}:appendSelectionBatch`, {
    batchId: book.newId(),
    occurrenceIds: [book.rootPart, book.rootPart, unknown],
  });
  expect(duplicateBatch.status).toBe(200);
  expect((await f.native.call('POST', `${duplicatePath}:freezeSelection`, { expectedInputCount: '3' })).status).toBe(
    200,
  );
  const failed = await f.native.call('POST', `${duplicatePath}:advance`, { stepId: book.newId() });
  expect(failed.status).toBe(200);
  expect(failed.value.stage).toMatchObject({ state: 'failed', failure: 'selection_invalid' });

  const epochBoundStartBody = {
    stageId: book.newId(),
    expectedRevisionId: staleHead.value.revisionId as string,
    expectedPublicationId: book.published.revisionId as string,
    mode: 'whole',
  } as const;
  const epochBoundKey = crypto.randomUUID();
  const epochBoundStart = await f.native.call('POST', `${book.path}:prepareRelease`, epochBoundStartBody, {
    key: epochBoundKey,
  });
  expect(epochBoundStart.status).toBe(202);
  await expect(
    f.native.pool.query(
      `UPDATE content.hosted_publication_staging SET owner_epoch=owner_epoch+1
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [routeOf(book.catalogueId), book.catalogueId, epochBoundStartBody.stageId],
    ),
  ).rejects.toThrow('Hosted publication staging binding is immutable');
  const epochBoundPath = prepPath(book.path, epochBoundStartBody.stageId);
  const eventsBeforeWrongEpochAdvance = await preparationEventCount(book.catalogueId);
  await withStageObservation(f.native.pool, epochBoundStartBody.stageId, 'other-epoch', async () => {
    const wrongEpochReplay = await f.native.call('POST', `${book.path}:prepareRelease`, epochBoundStartBody, {
      key: epochBoundKey,
    });
    expect(wrongEpochReplay.status).toBe(404);
    const wrongEpochAdvance = await f.native.call('POST', `${epochBoundPath}:advance`, { stepId: book.newId() });
    expect(wrongEpochAdvance.status).toBe(404);
  });
  const unchanged = await f.native.pool.query<{ candidate_count: string; status: string }>(
    `SELECT candidate_count::text AS candidate_count,status FROM content.hosted_publication_staging
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [routeOf(book.catalogueId), book.catalogueId, epochBoundStartBody.stageId],
  );
  expect(unchanged.rows[0]).toEqual({ candidate_count: '0', status: 'building' });
  expect(await preparationEventCount(book.catalogueId)).toBe(eventsBeforeWrongEpochAdvance);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
});

test('Cancel emits only for a persisted transition and preserves the selected edition', async () => {
  const book = await newBook();
  const start = (stageId: string) =>
    f.native.call('POST', `${book.path}:prepareRelease`, {
      stageId,
      expectedRevisionId: book.created.revisionId,
      expectedPublicationId: book.published.revisionId,
      mode: 'whole',
    });

  const cancelledStart = await start(book.newId());
  expect(cancelledStart.status).toBe(202);
  const cancelledPath = prepPath(book.path, cancelledStart.value.stageId as string);
  const beforeCancel = await preparationEventCount(book.catalogueId);
  const cancelKey = crypto.randomUUID();
  const cancelled = await f.native.call('POST', `${cancelledPath}:cancel`, {}, { key: cancelKey });
  expect(cancelled.value.stage.state).toBe('cancelled');
  expect(await preparationEventCount(book.catalogueId)).toBe(beforeCancel + 1);
  const cancelReplay = await f.native.call('POST', `${cancelledPath}:cancel`, {}, { key: cancelKey });
  expect(cancelReplay.value).toEqual(cancelled.value);
  const repeatedCancel = await f.native.call('POST', `${cancelledPath}:cancel`, {}, { key: crypto.randomUUID() });
  expect(repeatedCancel.value.stage.state).toBe('cancelled');
  expect(await preparationEventCount(book.catalogueId)).toBe(beforeCancel + 1);

  const expiryStart = await start(book.newId());
  expect(expiryStart.status).toBe(202);
  const expiryStageId = expiryStart.value.stageId as string;
  const expiryPath = prepPath(book.path, expiryStageId);
  const beforeExpiry = await preparationEventCount(book.catalogueId);
  const expiryKey = crypto.randomUUID();
  const expired = await withStageObservation(f.native.pool, expiryStageId, 'expired', () =>
    f.native.call('POST', `${expiryPath}:cancel`, {}, { key: expiryKey }),
  );
  expect(expired.value.stage.state).toBe('expired');
  expect(await preparationEventCount(book.catalogueId)).toBe(beforeExpiry + 1);
  const expiryReplay = await f.native.call('POST', `${expiryPath}:cancel`, {}, { key: expiryKey });
  expect(expiryReplay.value).toEqual(expired.value);
  expect(await preparationEventCount(book.catalogueId)).toBe(beforeExpiry + 1);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
});

test('comparison tracks part names, moved namesakes and one omitted chapter across sparse windows', async () => {
  const { path, placements, published, created, newId } = await newBook(100, 'Night ferry');
  const previous = await f.native.command(
    `${path}:publish`,
    {
      expectedRevisionId: created.revisionId,
      expectedPublicationId: published.revisionId,
      occurrenceIds: placements.map((item) => item.occurrenceId),
    },
    200,
  );
  const selected = placements.slice(0, -1);
  const first = selected[100]!;
  const second = selected[101]!;
  selected[100] = { ...second, position: first.position };
  selected[101] = { ...first, position: second.position };
  selected[0] = { ...selected[0]!, title: 'Winter crossings' };
  const draft = await f.native.command(
    `${path}:revise`,
    { expectedRevisionId: created.revisionId, placements: selected },
    200,
  );
  const stageId = newId();
  const stage = prepPath(path, stageId);
  let progress = await f.native.command(
    `${path}:prepareRelease`,
    { stageId, expectedRevisionId: draft.revisionId, expectedPublicationId: previous.revisionId, mode: 'whole' },
    202,
  );
  for (let step = 0; !progress.candidate?.coverageComplete; step++) {
    expect(step).toBeLessThan(40);
    progress = await f.native.command(`${stage}:advance`, { stepId: newId() }, 200);
  }
  const sealed = await f.native.command(`${stage}:seal`, {}, 200);
  const query = new URLSearchParams({
    candidateGenerationId: sealed.candidate.generationId,
    expectedPublicationId: previous.revisionId,
  });
  const compare = () => f.native.call('GET', `${stage}/comparison?${query}`);
  for (let page = 0; page < 2; page++) {
    const response = await compare();
    expect(response.status).toBe(200);
    expect(response.value.items).toEqual([]);
    expect(response.value.outline).toMatchObject(
      page === 0
        ? [
            {
              occurrenceId: selected[0]!.occurrenceId,
              before: { title: 'Part one' },
              after: { title: 'Winter crossings' },
            },
          ]
        : [
            { occurrenceId: second.occurrenceId, before: { ordinal: 101 }, after: { ordinal: 100 } },
            { occurrenceId: first.occurrenceId, before: { ordinal: 100 }, after: { ordinal: 101 } },
          ],
    );
    expect(response.value.nextCursor).toEqual(expect.any(String));
    query.set('cursor', response.value.nextCursor);
  }
  const tail = await compare();
  expect(tail.value.outline).toMatchObject([
    { occurrenceId: placements.at(-1)!.occurrenceId, before: { ordinal: 103 }, after: null },
  ]);
  expect(tail.value.items).toMatchObject([{ occurrenceId: placements.at(-1)!.occurrenceId, change: 'removed' }]);
  expect(tail.value.nextCursor).toBeNull();
  await f.native.command(`${path}:revise`, { expectedRevisionId: draft.revisionId, placements: [] }, 200);
  expect((await compare()).status).toBe(412);
});
