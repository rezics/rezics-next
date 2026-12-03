import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import type { HostedPlacement } from '../../src/content/hosted-chapters-model.ts';
import { createKernel, type Kernel } from '../../src/http/kernel.ts';
import { routeOf } from '../../src/route/route.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';

setDefaultTimeout(240_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
let candidate: Kernel;

beforeAll(async () => {
  f = await hostedChaptersFixture();
  candidate = createKernel({
    receiptKeys: testReceiptKeys(),
    requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
    pool: f.native.pool,
    routeKey: f.native.system.routeKey,
    tokens: f.native.system.tokenKeys,
    access: () => f.native.system.access,
  });
});

afterAll(async () => {
  await f?.close();
});

async function activationCall(
  method: string,
  path: string,
  body?: unknown,
  options: { other?: boolean; anonymous?: boolean; key?: string } = {},
) {
  const response = await candidate.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        ...(options.anonymous
          ? {}
          : {
              authorization: `Bearer ${(options.other ? f.native.system.actors.other : f.native.author).bearer}`,
            }),
        ...(method === 'GET'
          ? {}
          : {
              'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()),
            }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return {
    status: response.status,
    value: (await response.json()) as Record<string, any>,
  };
}

async function newBook() {
  const thread = await f.native.thread();
  const book = {
    catalogueId: thread.firstPost.id,
    threadId: thread.id,
    newId: () => f.newOccurrenceIdFor(thread.firstPost.id),
  };
  const target = f.target(thread);
  const rootPart = book.newId();
  const nestedChapter = book.newId();
  const publicChapter = book.newId();
  const placements: HostedPlacement[] = [
    { occurrenceId: rootPart, parentId: null, position: 0, title: 'Part one', kind: 'part' },
    {
      occurrenceId: nestedChapter,
      parentId: rootPart,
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
  return { ...book, path, target, placements, publicChapter, created, published };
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

function stagePath(path: string, stageId: string): string {
  return `${path}/publicationPreparations/${stageId}`;
}

async function sealedCandidate(book: Awaited<ReturnType<typeof newBook>>) {
  const stageId = book.newId();
  const started = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId,
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(started.status).toBe(202);
  let progress = started.value;
  let pages = 0;
  while (!progress.candidate?.coverageComplete) {
    if (++pages > 16) throw new Error('The bounded candidate fixture did not complete');
    const advanced = await f.native.call('POST', `${stagePath(book.path, stageId)}:advance`, {
      stepId: book.newId(),
    });
    expect(advanced.status).toBe(200);
    progress = advanced.value;
  }
  const sealed = await f.native.call('POST', `${stagePath(book.path, stageId)}:seal`, {});
  expect(sealed.status).toBe(200);
  expect(sealed.value.candidateReady).toBe(true);
  return { stageId, path: stagePath(book.path, stageId), candidate: sealed.value.candidate };
}

async function bumpObservedAuthority(catalogueId: string, stageId: string) {
  const result = await f.native.pool.query(
    `UPDATE core.publication_authority_epoch e
     SET epoch = e.epoch + 1
     FROM content.hosted_publication_activation_dependency d
     WHERE e.home_no = d.home_no AND d.route=$1 AND d.catalogue_id=$2 AND d.stage_id=$3`,
    [routeOf(catalogueId), catalogueId, stageId],
  );
  expect(result.rowCount ?? 0).toBeGreaterThan(0);
}

test('ordinary Kernel activation selects, replays and keeps A after stale authority', async () => {
  const book = await newBook();
  const sealed = await sealedCandidate(book);

  const startKey = crypto.randomUUID();
  const started = await activationCall('POST', `${sealed.path}:startActivation`, {}, { key: startKey });
  expect(started.status).toBe(200);
  expect(started.value).toMatchObject({
    catalogueId: book.catalogueId,
    stageId: sealed.stageId,
    state: 'checking',
    publicationId: null,
    restartRequired: false,
    candidateGenerationId: sealed.candidate.generationId,
    checkedTargetCount: '0',
    totalTargetCount: '2',
  });
  expect(started.value.passId).toEqual(expect.any(String));
  const replayedStart = await activationCall('POST', `${sealed.path}:startActivation`, {}, { key: startKey });
  expect(replayedStart.status).toBe(200);
  expect(replayedStart.value).toEqual(started.value);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const advanceKey = crypto.randomUUID();
  const firstPage = await activationCall('POST', `${sealed.path}:advanceActivation`, {}, { key: advanceKey });
  expect(firstPage.status).toBe(200);
  // Both selected chapter occurrences pin the catalogue opening.
  expect(firstPage.value).toMatchObject({
    state: 'ready',
    publicationId: null,
    restartRequired: false,
    candidateGenerationId: sealed.candidate.generationId,
    passId: started.value.passId,
    checkedTargetCount: '1',
    totalTargetCount: '1',
  });
  const replayedAdvance = await activationCall('POST', `${sealed.path}:advanceActivation`, {}, { key: advanceKey });
  expect(replayedAdvance.status).toBe(200);
  expect(replayedAdvance.value).toEqual(firstPage.value);

  await bumpObservedAuthority(book.catalogueId, sealed.stageId);
  const stale = await activationCall('POST', `${sealed.path}:activate`, {});
  expect(stale.status).toBe(200);
  expect(stale.value).toMatchObject({
    state: 'restart',
    restartRequired: true,
    publicationId: null,
    candidateGenerationId: sealed.candidate.generationId,
    passId: started.value.passId,
  });
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const resumeKey = crypto.randomUUID();
  const resumed = await activationCall('POST', `${sealed.path}:advanceActivation`, {}, { key: resumeKey });
  expect(resumed.status).toBe(200);
  expect(resumed.value).toMatchObject({
    state: 'ready',
    candidateGenerationId: sealed.candidate.generationId,
    checkedTargetCount: '1',
    totalTargetCount: '1',
  });
  expect(resumed.value.passId).toEqual(expect.any(String));
  expect(resumed.value.passId).not.toBe(started.value.passId);
  const replayedResume = await activationCall('POST', `${sealed.path}:advanceActivation`, {}, { key: resumeKey });
  expect(replayedResume.status).toBe(200);
  expect(replayedResume.value).toEqual(resumed.value);
  const activateKey = crypto.randomUUID();
  const activated = await activationCall('POST', `${sealed.path}:activate`, {}, { key: activateKey });
  expect(activated.status).toBe(200);
  expect(activated.value).toMatchObject({
    catalogueId: book.catalogueId,
    stageId: sealed.stageId,
    state: 'activated',
    restartRequired: false,
    candidateGenerationId: sealed.candidate.generationId,
  });
  expect(activated.value.publicationId).toEqual(expect.any(String));
  expect(activated.value.publicationId).not.toBe(book.published.revisionId);
  expect(await selectedRelease(book.catalogueId)).toBe(activated.value.publicationId);

  await f.native.command(
    `${book.path}:revise`,
    {
      expectedRevisionId: book.created.revisionId,
      placements: [
        {
          occurrenceId: book.publicChapter,
          parentId: null,
          position: 0,
          title: 'Later draft',
          kind: 'chapter',
          target: book.target,
        },
      ],
    },
    200,
  );
  const replayedActivate = await activationCall('POST', `${sealed.path}:activate`, {}, { key: activateKey });
  expect(replayedActivate.status).toBe(200);
  expect(replayedActivate.value).toEqual(activated.value);
  expect(await selectedRelease(book.catalogueId)).toBe(activated.value.publicationId);

  const published = await f.native.call(
    'GET',
    `${book.path}/children?kind=publication&revisionId=${activated.value.publicationId}`,
    undefined,
    { anonymous: true },
  );
  expect(published.status).toBe(200);
  expect(published.value.items?.length).toBeGreaterThan(0);
});

test('a changed draft refuses activation even when observed authority also changed', async () => {
  const book = await newBook();
  const sealed = await sealedCandidate(book);
  expect((await activationCall('POST', `${sealed.path}:startActivation`, {})).status).toBe(200);
  const ready = await activationCall('POST', `${sealed.path}:advanceActivation`, {});
  expect(ready.status).toBe(200);
  expect(ready.value.state).toBe('ready');

  const revised = await f.native.command(
    `${book.path}:revise`,
    {
      expectedRevisionId: book.created.revisionId,
      placements: [
        ...book.placements,
        { occurrenceId: book.newId(), kind: 'part', title: 'New draft part', parentId: null, position: 2 },
      ],
    },
    200,
  );
  expect(revised.revisionId).not.toBe(book.created.revisionId);
  await bumpObservedAuthority(book.catalogueId, sealed.stageId);

  const refused = await activationCall('POST', `${sealed.path}:activate`, {});
  expect(refused.status).toBe(412);
  expect(refused.value).toMatchObject({
    type: 'https://rezics.com/problems/precondition_failed',
    effect_status: 'not_applied',
  });
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
  const retained = await activationCall('POST', `${sealed.path}:startActivation`, {});
  expect(retained.status).toBe(200);
  expect(retained.value).toEqual(ready.value);
});

test('activation maps author denial, missing locators, extra fields and unsealed conflict', async () => {
  const book = await newBook();
  const collecting = await f.native.call('POST', `${book.path}:prepareRelease`, {
    stageId: book.newId(),
    expectedRevisionId: book.created.revisionId,
    expectedPublicationId: book.published.revisionId,
    mode: 'whole',
  });
  expect(collecting.status).toBe(202);
  const collectingPath = stagePath(book.path, collecting.value.stageId as string);
  const unsealed = await activationCall('POST', `${collectingPath}:startActivation`, {});
  expect(unsealed.status).toBe(412);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const sealed = await sealedCandidate(book);
  const denied = await activationCall('POST', `${sealed.path}:startActivation`, {}, { other: true });
  expect(denied.status).toBe(403);
  const extra = await activationCall('POST', `${sealed.path}:startActivation`, { passId: book.newId() });
  expect(extra.status).toBe(400);
  const missing = await activationCall('POST', `${stagePath(book.path, book.newId())}:startActivation`, {});
  expect(missing.status).toBe(404);
  const beforeReady = await activationCall('POST', `${sealed.path}:activate`, {});
  expect(beforeReady.status).toBe(404);

  const started = await activationCall('POST', `${sealed.path}:startActivation`, {});
  expect(started.status).toBe(200);
  expect(started.value.state).toBe('checking');
  const incomplete = await activationCall('POST', `${sealed.path}:activate`, {});
  expect(incomplete.status).toBe(412);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
});
