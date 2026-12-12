import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { Value } from 'typebox/value';
import type { PoolClient, QueryResultRow } from 'pg';
import type { HostedDependencies, HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { HostedPublicationPreparationBatchSchema } from '../../src/content/hosted-publication-preparation-schemas.ts';
import {
  advanceHostedPublicationStaging,
  appendHostedPublicationSelectionBatch,
  beginHostedPublicationStaging,
  cancelHostedPublicationStaging,
  freezeHostedPublicationSelection,
  readHostedPublicationStagingActivationTargets,
  readHostedPublicationStagingCandidates,
  readHostedPublicationStagingProgress,
  readHostedPublicationStagingTargetObservations,
  prepareHostedPublicationStagingAdvance,
  sealHostedPublicationStaging,
} from '../../src/content/hosted-publication-staging.ts';
import {
  HOSTED_PUBLICATION_STAGING_BATCH_LIMIT,
  HostedPublicationStagingConflictError,
  type HostedPublicationStagingLocator,
} from '../../src/content/hosted-publication-staging-model.ts';
import { sameHostedTarget } from '../../src/content/hosted-target.ts';
import { advanceHostedPublicationStagingCleanup } from '../../src/content/hosted-publication-staging-cleanup.ts';
import { routeOf } from '../../src/route/route.ts';
import readChain from '../../src/content/read-chain.sql';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { hostedRootAppendBase } from './support/hosted-root-append-setup.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(360_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
beforeEach(async () => {
  f = await hostedChaptersFixture();
});
afterEach(async () => {
  await f?.close();
});

async function transaction<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await f.native.pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function dependencies(): HostedDependencies {
  return {
    pool: f.native.pool,
    access: f.native.system.access,
    tokens: f.native.system.tokenKeys,
    clock: () => new Date(),
  };
}

async function begin(
  expectedHeadRevisionId: string,
  expectedPublicationId: string | null,
  mode: 'whole' | 'selection',
  expiresAt: Date | string = new Date(Date.now() + 60 * 60_000),
): Promise<HostedPublicationStagingLocator> {
  const locator = { catalogueId: f.catalogueId, stageId: f.newOccurrenceId() };
  await transaction((client) =>
    beginHostedPublicationStaging(client, f.native.author.actor, {
      ...locator,
      expectedHeadRevisionId,
      expectedPublicationId,
      mode,
      expiresAt,
    }),
  );
  return locator;
}

async function advance(locator: HostedPublicationStagingLocator, stepId = f.newOccurrenceId()) {
  const deadline = Date.now() + 120_000;
  const actor = await f.native.authenticate('author', deadline);
  return transaction((client) =>
    advanceHostedPublicationStaging(dependencies(), client, actor, locator, stepId, deadline),
  );
}

function containsId(value: unknown, id: string): boolean {
  if (value === id) return true;
  if (typeof value === 'string') return value.includes(id);
  if (Array.isArray(value)) return value.some((item) => containsId(item, id));
  return false;
}

test('prepared whole and selection pages reject changed state before storing candidates', async () => {
  const thread = await f.native.thread();
  const target = f.target(thread);
  const occurrenceId = f.newOccurrenceId();
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: f.catalogueId,
    threadId: f.threadId,
    placements: [{ occurrenceId, parentId: null, position: 0, title: 'Prepared target', kind: 'chapter', target }],
  });
  const deadline = Date.now() + 120_000;
  const actor = await f.native.authenticate('author', deadline);
  const expiry = new Date(Date.now() + 60 * 60_000).toISOString();
  const preciseExpiry = `${expiry.slice(0, -1)}001Z`;
  const whole = await begin(created.revisionId as string, null, 'whole', preciseExpiry);
  const retry = (expiresAt: string) =>
    transaction((client) =>
      beginHostedPublicationStaging(client, actor, {
        ...whole,
        expectedHeadRevisionId: created.revisionId,
        expectedPublicationId: null,
        mode: 'whole',
        expiresAt,
      }),
    );
  expect((await retry(preciseExpiry)).replayed).toBe(true);
  await expect(retry(expiry)).rejects.toBeInstanceOf(HostedPublicationStagingConflictError);
  const wholeStepId = f.newOccurrenceId();
  const wholePreparation = await prepareHostedPublicationStagingAdvance(
    dependencies(),
    actor,
    whole,
    wholeStepId,
    deadline,
  );
  expect(wholePreparation).not.toBeNull();
  await f.native.pool.query(
    `UPDATE content.hosted_publication_staging SET source_frontier='0'
     WHERE catalogue_id=$1 AND stage_id=$2`,
    [whole.catalogueId, whole.stageId],
  );
  await expect(
    transaction((client) =>
      advanceHostedPublicationStaging(
        dependencies(),
        client,
        actor,
        whole,
        wholeStepId,
        deadline,
        undefined,
        wholePreparation!,
      ),
    ),
  ).rejects.toThrow('Prepared source page changed');

  const selection = await begin(created.revisionId as string, null, 'selection');
  await transaction((client) =>
    appendHostedPublicationSelectionBatch(client, actor, {
      ...selection,
      batchId: f.newOccurrenceId(),
      occurrenceIds: [occurrenceId],
    }),
  );
  await transaction((client) => freezeHostedPublicationSelection(client, actor, selection));
  const selectionStepId = f.newOccurrenceId();
  const selectionPreparation = await prepareHostedPublicationStagingAdvance(
    dependencies(),
    actor,
    selection,
    selectionStepId,
    deadline,
  );
  expect(selectionPreparation).not.toBeNull();
  await f.native.pool.query(
    `UPDATE content.hosted_publication_staging SET input_frontier='0',settled_input_count='1'
     WHERE catalogue_id=$1 AND stage_id=$2`,
    [selection.catalogueId, selection.stageId],
  );
  await expect(
    transaction((client) =>
      advanceHostedPublicationStaging(
        dependencies(),
        client,
        actor,
        selection,
        selectionStepId,
        deadline,
        undefined,
        selectionPreparation!,
      ),
    ),
  ).rejects.toThrow('Prepared source page changed');
  const candidatesAfterStalePages = await f.native.pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM content.hosted_publication_staging_candidate
     WHERE catalogue_id=$1 AND stage_id=ANY($2::uuid[])`,
    [f.catalogueId, [whole.stageId, selection.stageId]],
  );
  expect(candidatesAfterStalePages.rows[0]?.count).toBe('0');
});

test('selection streams past 512, replays a rolled-back step, and seals source-ordered exact candidates', async () => {
  const { target, placements } = await hostedRootAppendBase(f);
  const created = await f.retained.structure(placements);
  const published = await f.retained.publication(created.revisionId, [placements[511]!.occurrenceId]);
  const appendedId = f.newOccurrenceId();
  const appended = (
    await f.retained.append({
      expectedRevisionId: created.revisionId,
      occurrenceId: appendedId,
      title: 'After the whole base',
      target,
    })
  ).value;
  const locator = await begin(appended.revisionId, published.revisionId, 'selection');
  const selected = [...placements.map((placement) => placement.occurrenceId), appendedId].reverse();
  const observer = observeSql(f.native.pool);
  try {
    const firstBatch = {
      ...locator,
      batchId: f.newOccurrenceId(),
      occurrenceIds: selected.slice(0, 512),
    };
    const stored = await transaction((client) =>
      appendHostedPublicationSelectionBatch(client, f.native.author.actor, firstBatch),
    );
    expect(stored).toMatchObject({ replayed: false, itemCount: 512, firstInputPosition: '0' });
    expect(
      await transaction((client) => appendHostedPublicationSelectionBatch(client, f.native.author.actor, firstBatch)),
    ).toMatchObject({ replayed: true, inputVersion: stored.inputVersion });
    await transaction((client) =>
      appendHostedPublicationSelectionBatch(client, f.native.author.actor, {
        ...locator,
        batchId: f.newOccurrenceId(),
        occurrenceIds: selected.slice(512),
      }),
    );
    expect(
      await transaction((client) => freezeHostedPublicationSelection(client, f.native.author.actor, locator)),
    ).toMatchObject({ state: 'building', inputCount: '513', inputVersion: '2' });

    const crashReplayId = f.newOccurrenceId();
    const deadline = Date.now() + 120_000;
    const actor = await f.native.authenticate('author', deadline);
    await expect(
      transaction(async (client) => {
        await advanceHostedPublicationStaging(dependencies(), client, actor, locator, crashReplayId, deadline);
        throw new Error('simulated worker crash before commit');
      }),
    ).rejects.toThrow('simulated worker crash');
    const recovered = await advance(locator, crashReplayId);
    expect(recovered).toMatchObject({ replayed: false, processed: 20, phase: 'selection' });
    expect(await advance(locator, crashReplayId)).toMatchObject({ replayed: true, processed: 20 });

    let progress = recovered.progress;
    while (progress.state !== 'ready') {
      const step = await advance(locator);
      expect(step.progress.state).not.toBe('failed');
      progress = step.progress;
    }
    expect(await advance(locator, crashReplayId)).toMatchObject({
      replayed: true,
      phase: recovered.phase,
      processed: recovered.processed,
      progress: recovered.progress,
    });
    expect(progress).toMatchObject({ candidateCount: '513', settledInputCount: '513', closureMissingCount: '0' });
    await transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, locator));

    const processed = observer.records;
    const bodyReads = processed.filter((record) => record.statement === readChain.sql);
    expect(bodyReads.length).toBeGreaterThan(0);
    for (const read of bodyReads) expect(read.parameters[readChain.params.indexOf('include_body')]).toBe(false);
    const sourceReads = processed.filter((record) =>
      /FROM content\.hosted_(placement|append)\b/.test(record.statement),
    );
    expect(sourceReads.length).toBeGreaterThan(0);
    for (const read of sourceReads) expect(read.statement).toMatch(/occurrence_id=ANY\(/);

    const output = [];
    let cursor: string | null = null;
    do {
      const page = await transaction((client) =>
        readHostedPublicationStagingCandidates(client, f.native.author.actor, locator, cursor),
      );
      output.push(...page.items);
      cursor = page.next;
    } while (cursor !== null);
    expect(output.map((candidate) => candidate.occurrenceId)).toEqual([
      ...placements.map((placement) => placement.occurrenceId),
      appendedId,
    ]);
    expect(
      output.every(
        (candidate) =>
          candidate.kind === 'part' || (candidate.target !== null && sameHostedTarget(candidate.target, target)),
      ),
    ).toBe(true);
    expect(output.at(-1)).toMatchObject({
      occurrenceId: appendedId,
      sourceOrder: '512',
      sourceSegment: 'append',
      title: 'After the whole base',
      target,
    });
    const observations = await transaction((client) =>
      readHostedPublicationStagingTargetObservations(client, f.native.author.actor, locator, null),
    );
    expect(observations.items).toHaveLength(1);
    expect(observations.items[0]).toMatchObject({
      target,
      authorId: f.native.author.actor.accountId,
      licence: 'MIT',
    });
  } finally {
    await observer.close();
  }
});

test('selection batches accept 1,024 IDs through request and persistence caps and replay exactly', async () => {
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: f.catalogueId,
    threadId: f.threadId,
    placements: [],
  });
  const locator = await begin(created.revisionId as string, null, 'selection');
  const request = {
    batchId: f.newOccurrenceId(),
    occurrenceIds: Array.from({ length: HOSTED_PUBLICATION_STAGING_BATCH_LIMIT }, () => f.newOccurrenceId()),
  };
  expect(Value.Check(HostedPublicationPreparationBatchSchema(), request)).toBe(true);
  const stored = await transaction((client) =>
    appendHostedPublicationSelectionBatch(client, f.native.author.actor, { ...locator, ...request }),
  );
  expect(stored).toMatchObject({ replayed: false, itemCount: HOSTED_PUBLICATION_STAGING_BATCH_LIMIT });
  expect(
    await transaction((client) =>
      appendHostedPublicationSelectionBatch(client, f.native.author.actor, { ...locator, ...request }),
    ),
  ).toMatchObject({ replayed: true, inputVersion: stored.inputVersion });

  const oversized = {
    batchId: f.newOccurrenceId(),
    occurrenceIds: [...request.occurrenceIds, f.newOccurrenceId()],
  };
  expect(Value.Check(HostedPublicationPreparationBatchSchema(), oversized)).toBe(false);
  await expect(
    transaction((client) =>
      appendHostedPublicationSelectionBatch(client, f.native.author.actor, { ...locator, ...oversized }),
    ),
  ).rejects.toThrow('Selection batches must contain 1 to 1024 occurrence IDs');
});

test('whole-source staleness, missing ancestors, incomplete selection, empty selection, and cancellation fail closed', async () => {
  const path = `/v1/hostedCatalogues/${f.catalogueId}`;
  const targetThread = await f.native.thread();
  const target = f.target(targetThread);
  const partId = f.newOccurrenceId();
  const chapterId = f.newOccurrenceId();
  const placements = [
    { occurrenceId: partId, parentId: null, position: 0, title: 'Part', kind: 'part' as const },
    { occurrenceId: chapterId, parentId: partId, position: 0, title: 'Chapter', kind: 'chapter' as const, target },
  ];
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: f.catalogueId,
    threadId: f.threadId,
    placements,
  });
  const stale = await begin(created.revisionId, null, 'whole');
  expect((await advance(stale)).progress).toMatchObject({ state: 'ready', sourceExhausted: true, candidateCount: '2' });
  const revised = await f.native.command(
    `${path}:revise`,
    {
      expectedRevisionId: created.revisionId,
      placements: placements.map((placement) => ({ ...placement, title: `${placement.title} revised` })),
    },
    200,
  );
  await expect(
    transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, stale)),
  ).rejects.toThrow('changed before seal');

  const incomplete = await begin(revised.revisionId, null, 'selection');
  await transaction((client) =>
    appendHostedPublicationSelectionBatch(client, f.native.author.actor, {
      ...incomplete,
      batchId: f.newOccurrenceId(),
      occurrenceIds: [chapterId],
    }),
  );
  await transaction((client) => freezeHostedPublicationSelection(client, f.native.author.actor, incomplete));
  expect((await advance(incomplete)).progress.state).toBe('closing');
  expect((await advance(incomplete)).progress).toMatchObject({ state: 'failed', failure: 'missing_ancestor' });
  await expect(
    transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, incomplete)),
  ).rejects.toThrow('Source coverage and selection closure are not complete');

  const empty = await begin(revised.revisionId, null, 'selection');
  await expect(
    transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, empty)),
  ).rejects.toThrow('not complete');
  await transaction((client) => freezeHostedPublicationSelection(client, f.native.author.actor, empty));
  expect((await advance(empty)).progress).toMatchObject({ state: 'ready', candidateCount: '0' });
  expect(
    await transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, empty)),
  ).toMatchObject({
    replayed: false,
    seal: { candidateCount: '0', mode: 'selection' },
  });
  expect(
    await transaction((client) => readHostedPublicationStagingProgress(client, f.native.author.actor, empty)),
  ).toMatchObject({ state: 'sealed', candidateCount: '0' });

  const cancelled = await begin(revised.revisionId, null, 'whole');
  expect(
    await transaction((client) => cancelHostedPublicationStaging(client, f.native.author.actor, cancelled)),
  ).toMatchObject({ state: 'cancelled' });
  expect(
    await transaction((client) => cancelHostedPublicationStaging(client, f.native.author.actor, cancelled)),
  ).toMatchObject({ state: 'cancelled' });
});

test('ordered staging pages more than 512 placements and keeps sparse candidates pinned across edits and erasure', async () => {
  const book = await hostedRootAppendBase(f);
  const path = book.path;
  const initialRevisionId = book.created.revisionId;
  const partIds = book.placements.slice(0, 16).map((placement) => placement.occurrenceId);
  const nestedChapterId = f.newOccurrenceId();
  const nested = await f.native.command(
    `${path}:insertDraftPoint`,
    {
      expectedRevisionId: initialRevisionId,
      occurrenceId: nestedChapterId,
      parentId: partIds.at(-1),
      beforeOccurrenceId: null,
      title: 'Nested ordered chapter',
      placement: { kind: 'chapter', target: book.target },
    },
    200,
  );
  const finalPartId = f.newOccurrenceId();
  const ordered = await f.native.command(
    `${path}:insertDraftPoint`,
    {
      expectedRevisionId: nested.revisionId,
      occurrenceId: finalPartId,
      parentId: null,
      beforeOccurrenceId: null,
      title: 'Final ordered part',
      placement: { kind: 'part' },
    },
    200,
  );
  const placementCount = await transaction(async (client) => {
    const row = (
      await client.query<QueryResultRow & { placement_count: string }>(
        `SELECT snapshot.placement_count::text
         FROM content.hosted_version_revision revision
         JOIN content.hosted_tree_snapshot_version snapshot
           ON snapshot.route=revision.route AND snapshot.catalogue_id=revision.catalogue_id
          AND snapshot.generation_id=revision.generation_id AND snapshot.sequence=revision.sequence
         WHERE revision.route=$1 AND revision.catalogue_id=$2 AND revision.revision_id=$3`,
        [book.route, f.catalogueId, ordered.revisionId],
      )
    ).rows[0];
    return row?.placement_count;
  });
  expect(placementCount).toBe('514');

  const observer = observeSql(f.native.pool);
  try {
    const whole = await begin(ordered.revisionId, book.published.revisionId, 'whole');
    let wholeProgress = await advance(whole);
    while (wholeProgress.progress.state !== 'ready') {
      expect(wholeProgress.processed).toBeLessThanOrEqual(20);
      wholeProgress = await advance(whole);
    }
    expect(wholeProgress.progress).toMatchObject({
      candidateCount: '514',
      sourceExhausted: true,
      state: 'ready',
    });
    const wholeSeal = await transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, whole));
    expect(wholeSeal.seal.sourceRevisionId).toBe(ordered.revisionId);

    const erasedSource = await f.native.thread();
    const erasedTarget = f.target(erasedSource);
    const erasedPlacement = { occurrenceId: f.newOccurrenceId() };
    const erasedTitle = 'Secret title in the erased slot';
    const updatedErased = await f.native.command(
      `${path}:insertDraftPoint`,
      {
        expectedRevisionId: ordered.revisionId,
        occurrenceId: erasedPlacement.occurrenceId,
        parentId: null,
        beforeOccurrenceId: null,
        title: erasedTitle,
        placement: { kind: 'chapter', target: erasedTarget },
      },
      200,
    );
    await f.native.command(`/v1/posts/${erasedTarget.postId}:erase`, { reason: 'Erase ordered staging slot' }, 200);

    const selectionSourceReadStart = observer.records.length;
    const selection = await begin(updatedErased.revisionId, book.published.revisionId, 'selection');
    const selectedIds = [...partIds, nestedChapterId, book.placements[400]!.occurrenceId, finalPartId];
    await transaction((client) =>
      appendHostedPublicationSelectionBatch(client, f.native.author.actor, {
        ...selection,
        batchId: f.newOccurrenceId(),
        occurrenceIds: selectedIds,
      }),
    );
    await transaction((client) => freezeHostedPublicationSelection(client, f.native.author.actor, selection));
    let selectionProgress = await advance(selection);
    while (selectionProgress.progress.state !== 'ready') selectionProgress = await advance(selection);
    const selectionSeal = await transaction((client) =>
      sealHostedPublicationStaging(client, f.native.author.actor, selection),
    );
    expect(selectionSeal.seal).toMatchObject({ sourceRevisionId: updatedErased.revisionId, candidateCount: '19' });
    const successfulSelectionReads = observer.records.slice(selectionSourceReadStart);
    expect(successfulSelectionReads.some((record) => containsId(record.parameters, erasedPlacement.occurrenceId))).toBe(
      false,
    );

    const erasedSelection = await begin(updatedErased.revisionId, book.published.revisionId, 'selection');
    await transaction((client) =>
      appendHostedPublicationSelectionBatch(client, f.native.author.actor, {
        ...erasedSelection,
        batchId: f.newOccurrenceId(),
        occurrenceIds: [erasedPlacement.occurrenceId],
      }),
    );
    await transaction((client) => freezeHostedPublicationSelection(client, f.native.author.actor, erasedSelection));
    const withheld = await advance(erasedSelection);
    expect(withheld.progress).toMatchObject({ state: 'failed', failure: 'target_unavailable', candidateCount: '0' });
    expect(JSON.stringify(withheld.progress)).not.toContain(erasedTarget.postId);
    expect(JSON.stringify(withheld.progress)).not.toContain(erasedTitle);
    const erasedProgress = await transaction(async (client) => {
      const row = (
        await client.query<QueryResultRow & { candidate_count: string; target_observation_count: string }>(
          `SELECT candidate_count::text,target_observation_count::text
           FROM content.hosted_publication_staging
           WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
          [book.route, f.catalogueId, erasedSelection.stageId],
        )
      ).rows[0];
      return row;
    });
    expect(erasedProgress).toMatchObject({ candidate_count: '0', target_observation_count: '0' });

    const staleEmpty = await begin(updatedErased.revisionId, book.published.revisionId, 'selection');
    const frozenEmpty = await transaction((client) =>
      freezeHostedPublicationSelection(client, f.native.author.actor, staleEmpty),
    );
    expect(frozenEmpty.state).toBe('closing');
    expect((await advance(staleEmpty)).progress).toMatchObject({ state: 'ready', candidateCount: '0' });
    const changedAfterPin = await f.native.command(
      `${path}:updateDraftPoint`,
      {
        expectedRevisionId: updatedErased.revisionId,
        occurrenceId: book.placements[400]!.occurrenceId,
        title: 'Changed after staging was sealed',
        target: book.target,
      },
      200,
    );
    expect(changedAfterPin.revisionId).not.toBe(updatedErased.revisionId);
    await expect(
      transaction((client) => sealHostedPublicationStaging(client, f.native.author.actor, staleEmpty)),
    ).rejects.toThrow('changed before seal');

    const selectionOutput = await transaction((client) =>
      readHostedPublicationStagingCandidates(client, f.native.author.actor, selection, null),
    );
    expect(selectionOutput.items.map((item) => item.sourceOrder)).toEqual([
      ...Array.from({ length: 17 }, (_, index) => String(index)),
      '417',
      '513',
    ]);
    expect(selectionOutput.items.map((item) => item.occurrenceId)).toEqual([
      ...partIds,
      nestedChapterId,
      book.placements[400]!.occurrenceId,
      finalPartId,
    ]);
    expect(selectionOutput.items.find((item) => item.occurrenceId === nestedChapterId)).toMatchObject({
      parentId: partIds.at(-1),
      sourceSegment: 'ordered',
      title: 'Nested ordered chapter',
      target: book.target,
    });
    expect(JSON.stringify(selectionOutput.items)).not.toContain(erasedPlacement.occurrenceId);
    expect(JSON.stringify(selectionOutput.items)).not.toContain(erasedTarget.postId);
    expect(JSON.stringify(selectionOutput.items)).not.toContain(erasedTitle);

    const wholePinnedRead = await transaction((client) =>
      readHostedPublicationStagingCandidates(client, f.native.author.actor, whole, '416', 1),
    );
    expect(wholePinnedRead.items).toMatchObject([
      {
        sourceOrder: '417',
        occurrenceId: book.placements[400]!.occurrenceId,
        sourceSegment: 'ordered',
        title: book.placements[400]!.title,
      },
    ]);

    const bodyReads = observer.records.filter((record) => record.statement === readChain.sql);
    expect(bodyReads.length).toBeGreaterThan(0);
    for (const read of bodyReads) expect(read.parameters[readChain.params.indexOf('include_body')]).toBe(false);
  } finally {
    await observer.close();
  }
});

function manuscript(title: string) {
  return { title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] };
}

async function mixedDraft(count: number) {
  const { catalogueId } = (await f.native.command(
    '/v1/manuscripts',
    manuscript('Private opening'),
  )) as HostedDocumentTarget;
  const documents = `/v1/manuscripts/${catalogueId}/documents`;
  const chapter = (await f.native.command(documents, manuscript('First draft'))) as HostedDocumentTarget;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const structure = await f.native.call('GET', `${path}?kind=structure`);
  expect(structure.status).toBe(200);
  const id = () => f.newOccurrenceIdFor(catalogueId);
  const occurrenceIds = Array.from({ length: count }, id);
  const draft = await f.native.command(
    `${path}:revise`,
    {
      expectedRevisionId: structure.value.revisionId,
      placements: occurrenceIds.map((occurrenceId, position) => ({
        occurrenceId,
        position,
        parentId: null,
        kind: 'chapter',
        title: `Chapter ${position}`,
        target: chapter,
      })),
    },
    200,
  );
  const alternative = f.target(await f.native.thread('draft'));
  const bind = `${path}/occurrences/${occurrenceIds[0]}:bindLanguage`;
  const bound = await f.native.command(
    bind,
    {
      expectedRevisionId: draft.revisionId,
      language: 'fr',
      title: 'French',
      target: alternative,
    },
    200,
  );
  const start = async (mode: 'whole' | 'selection', expectedRevisionId: string) => {
    const locator = { catalogueId, stageId: id() };
    await f.native.command(
      `${path}:prepareRelease`,
      {
        stageId: locator.stageId,
        expectedRevisionId,
        expectedPublicationId: null,
        mode,
      },
      202,
    );
    const stage = `${path}/publicationPreparations/${locator.stageId}`;
    const advance = (stepId = id()) => f.native.command(`${stage}:advance`, { stepId }, 200);
    return { locator, stage, advance };
  };
  return { id, documents, path, chapter, alternative, occurrenceIds, bind, head: bound.revisionId, start };
}

test('selection keeps distinct Book and Post language sources after a private save and rejects foreign cursors', async () => {
  const { id, documents, path, chapter, alternative, occurrenceIds, bind, head, start } = await mixedDraft(2);
  const translation = (await f.native.command(documents, manuscript('Translation'))) as HostedDocumentTarget;
  const bound = await f.native.command(
    bind,
    {
      expectedRevisionId: head,
      language: 'de',
      title: 'German',
      target: translation,
    },
    200,
  );
  const { locator, stage, advance } = await start('selection', bound.revisionId);
  await f.native.command(
    `${stage}:appendSelectionBatch`,
    { batchId: id(), occurrenceIds: [...occurrenceIds].reverse() },
    200,
  );
  await f.native.command(`${stage}:freezeSelection`, {}, 200);
  const later = await f.native.command(
    `${documents}/${chapter.documentId}`,
    manuscript('Private correction'),
    200,
    'PUT',
    chapter.revisionId,
  );
  expect(later.revisionId).not.toBe(chapter.revisionId);
  const stepId = id();
  const deadline = Date.now() + 120_000;
  const actor = await f.native.authenticate('author', deadline);
  const prepared = await prepareHostedPublicationStagingAdvance(
    dependencies(),
    actor,
    locator,
    stepId,
    deadline,
  );
  expect(prepared?.observations.map(({ target }) => target)).toEqual([chapter]);
  // A substituted observation with the same IDs and digest in the other
  // namespace cannot settle this page or consume its step key.
  const collision = {
    threadId: chapter.catalogueId,
    postId: chapter.documentId,
    revisionId: chapter.revisionId,
    sha256: chapter.sha256,
  };
  await expect(
    transaction((tx) =>
      advanceHostedPublicationStaging(dependencies(), tx, actor, locator, stepId, deadline, undefined, {
        ...prepared!,
        observations: [{ ...prepared!.observations[0]!, target: collision }],
      }),
    ),
  ).rejects.toThrow('observations do not match');
  const selected = await advance(stepId);
  expect(selected.stage).toMatchObject({ state: 'closing', candidateCount: '2' });
  expect((await advance()).stage.state).toBe('ready');
  const languageStep = id();
  const languages = await advance(languageStep);
  expect(languages.stage.state).toBe('ready');
  expect((await advance()).stage.state).toBe('sealed');
  expect(await advance(stepId)).toEqual(selected);
  expect(await advance(languageStep)).toEqual(languages);
  const candidates = await transaction((tx) => readHostedPublicationStagingCandidates(tx, actor, locator, null));
  expect(candidates.items.map((item) => item.target)).toEqual([chapter, chapter]);
  expect(candidates.items.map((item) => item.occurrenceId)).toEqual(occurrenceIds);
  const readPage = (cursor: HostedDocumentTarget | null) =>
    transaction((tx) => readHostedPublicationStagingActivationTargets(tx, actor, locator, cursor, 1));
  const originals = [chapter, translation].sort((a, b) => (a.documentId < b.documentId ? -1 : 1));
  const first = await readPage(null);
  expect(first.next).toEqual(originals[0]!);
  const second = await readPage(originals[0]!);
  expect(second.next).toEqual(originals[1]!);
  const last = await readPage(originals[1]!);
  expect(last.next).toBeNull();
  expect(last.items).toMatchObject([{ target: alternative, occurrenceId: occurrenceIds[0] }]);
  const observed = await transaction((tx) => readHostedPublicationStagingTargetObservations(tx, actor, locator, null));
  expect(observed.items.map((row) => row.target)).toEqual([...originals, alternative]);
  await expect(readPage({ ...chapter, catalogueId: id() })).rejects.toThrow('Invalid exact target cursor');
  await expect(readPage({ ...chapter, documentId: chapter.catalogueId })).rejects.toThrow(
    'Invalid exact target cursor',
  );
  expect((await f.native.call('GET', path, undefined, { anonymous: true })).status).toBe(404);
});

test('repinning blocks a fresh seal while cleanup and retry preserve the exact mixed target frontier', async () => {
  // 95 placements plus one namespace, one snapshot, one membership and one
  // language frontier leave one target slot on the first cleanup page.
  const { id, documents, path, chapter, alternative, occurrenceIds, head, start } = await mixedDraft(95);
  const { locator, stage, advance } = await start('whole', head);
  for (let page = 0; page < 5; page++) await advance();
  const stepId = id();
  const languages = await advance(stepId);
  expect(languages.stage).toMatchObject({ state: 'ready', candidateCount: '95' });
  const changed = await f.native.command(
    `${documents}/${chapter.documentId}`,
    manuscript('Repin me'),
    200,
    'PUT',
    chapter.revisionId,
  );
  await f.native.command(
    `${path}:updateDraftPoint`,
    {
      expectedRevisionId: head,
      occurrenceId: occurrenceIds[1],
      title: 'Repinned',
      target: changed,
    },
    200,
  );
  expect((await f.native.call('POST', `${stage}:advance`, { stepId: id() })).status).toBe(412);
  expect(await advance(stepId)).toEqual(languages);
  await f.native.command(`${stage}:cancel`, {}, 200);
  const cleanup = (key: string) =>
    transaction((tx) => advanceHostedPublicationStagingCleanup(tx, f.native.author.actor, locator, key));
  const cleanupId = id();
  const first = await cleanup(cleanupId);
  expect(first).toMatchObject({
    deletedRows: 100,
    progress: { phase: 'target', targetFrontier: chapter, completed: false },
  });
  const last = await cleanup(id());
  expect(last).toMatchObject({
    deletedRows: 1,
    progress: { phase: 'done', targetFrontier: alternative, completed: true },
  });
  expect(await cleanup(cleanupId)).toEqual({ ...first, replayed: true });
  const retained = await f.native.pool.query(
    `SELECT publication_id FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2`,
    [routeOf(locator.catalogueId), locator.catalogueId],
  );
  expect(retained.rows).toEqual([{ publication_id: null }]);
});
