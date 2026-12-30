import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import {
  observeHostedPublicationActivationTarget,
  prepareHostedPointDisclosureEligibility,
} from '../../src/content/hosted-publication-point-eligibility.ts';
import { prepareHostedChapterReleases } from '../../src/content/hosted-chapter-release-eligibility.ts';
import { ContentNotFoundError } from '../../src/content/reads.ts';
import { listHostedChapterReleases } from '../../src/content/hosted-chapter-releases.ts';
import { observeSql } from './support/sql-observer.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import type { HostedDocumentTarget, HostedPlacement } from '../../src/content/hosted-chapters-model.ts';
import { routeOf } from '../../src/route/route.ts';

setDefaultTimeout(240_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;

beforeAll(async () => {
  f = await hostedChaptersFixture();
});

afterAll(async () => {
  await f?.close();
});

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

async function sealedCandidate(
  book: Pick<Awaited<ReturnType<typeof newBook>>, 'newId' | 'path' | 'created' | 'published'>,
) {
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
  const pending = () =>
    f.native.pool.query(
      `SELECT 1 FROM content.hosted_publication_retention_pending
       WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
      [routeOf(book.catalogueId), book.catalogueId, sealed.stageId],
    );

  const startKey = crypto.randomUUID();
  const started = await f.native.call('POST', `${sealed.path}:startActivation`, {}, { key: startKey });
  expect(started.status, JSON.stringify(started.value)).toBe(200);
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
  const replayedStart = await f.native.call('POST', `${sealed.path}:startActivation`, {}, { key: startKey });
  expect(replayedStart.status).toBe(200);
  expect(replayedStart.value).toEqual(started.value);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const advanceKey = crypto.randomUUID();
  const firstPage = await f.native.call('POST', `${sealed.path}:advanceActivation`, {}, { key: advanceKey });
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
  const replayedAdvance = await f.native.call('POST', `${sealed.path}:advanceActivation`, {}, { key: advanceKey });
  expect(replayedAdvance.status).toBe(200);
  expect(replayedAdvance.value).toEqual(firstPage.value);

  await bumpObservedAuthority(book.catalogueId, sealed.stageId);
  const stale = await f.native.call('POST', `${sealed.path}:activate`, {});
  expect(stale.status).toBe(200);
  expect(stale.value).toMatchObject({
    state: 'restart',
    restartRequired: true,
    publicationId: null,
    candidateGenerationId: sealed.candidate.generationId,
    passId: started.value.passId,
  });
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  expect((await pending()).rowCount).toBe(1);
  const resumeKey = crypto.randomUUID();
  const resumed = await f.native.call('POST', `${sealed.path}:advanceActivation`, {}, { key: resumeKey });
  expect(resumed.status).toBe(200);
  expect(resumed.value).toMatchObject({
    state: 'ready',
    candidateGenerationId: sealed.candidate.generationId,
    checkedTargetCount: '1',
    totalTargetCount: '1',
  });
  expect(resumed.value.passId).toEqual(expect.any(String));
  expect(resumed.value.passId).not.toBe(started.value.passId);
  const replayedResume = await f.native.call('POST', `${sealed.path}:advanceActivation`, {}, { key: resumeKey });
  expect(replayedResume.status).toBe(200);
  expect(replayedResume.value).toEqual(resumed.value);
  const activateKey = crypto.randomUUID();
  const activated = await f.native.call('POST', `${sealed.path}:activate`, {}, { key: activateKey });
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
  expect((await pending()).rowCount).toBe(0);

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
  const replayedActivate = await f.native.call('POST', `${sealed.path}:activate`, {}, { key: activateKey });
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
  const started = await f.native.call('POST', `${sealed.path}:startActivation`, {});
  expect(started.status, JSON.stringify(started.value)).toBe(200);
  const ready = await f.native.call('POST', `${sealed.path}:advanceActivation`, {});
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

  const refused = await f.native.call('POST', `${sealed.path}:activate`, {});
  expect(refused.status).toBe(412);
  expect(refused.value).toMatchObject({
    type: 'https://rezics.com/problems/precondition_failed',
    effect_status: 'not_applied',
  });
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
  const retained = await f.native.call('POST', `${sealed.path}:startActivation`, {});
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
  const unsealed = await f.native.call('POST', `${collectingPath}:startActivation`, {});
  expect(unsealed.status, JSON.stringify(unsealed.value)).toBe(412);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);

  const sealed = await sealedCandidate(book);
  const denied = await f.native.call('POST', `${sealed.path}:startActivation`, {}, { other: true });
  expect(denied.status).toBe(403);
  const extra = await f.native.call('POST', `${sealed.path}:startActivation`, { passId: book.newId() });
  expect(extra.status).toBe(400);
  const missing = await f.native.call('POST', `${stagePath(book.path, book.newId())}:startActivation`, {});
  expect(missing.status).toBe(404);
  const beforeReady = await f.native.call('POST', `${sealed.path}:activate`, {});
  expect(beforeReady.status).toBe(404);

  const started = await f.native.call('POST', `${sealed.path}:startActivation`, {});
  expect(started.status, JSON.stringify(started.value)).toBe(200);
  expect(started.value.state).toBe('checking');
  const incomplete = await f.native.call('POST', `${sealed.path}:activate`, {});
  expect(incomplete.status).toBe(412);
  expect(await selectedRelease(book.catalogueId)).toBe(book.published.revisionId);
});

function manuscript(title: string) {
  return { title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] };
}

async function original(subjectIds: string[] = []) {
  const opening = (await f.native.command('/v1/manuscripts', {
    ...manuscript('Opening'),
    subjectIds,
  })) as HostedDocumentTarget;
  const { catalogueId } = opening;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const author = `/v1/manuscripts/${catalogueId}`;
  const structure = await f.native.call('GET', `${path}?kind=structure`);
  expect(structure.status).toBe(200);
  const newId = () => f.newOccurrenceIdFor(catalogueId);
  const create = async (title: string) =>
    (await f.native.command(`${author}/documents`, manuscript(title))) as HostedDocumentTarget;
  const visibility = async (value: 'draft' | 'published', head = opening.revisionId) =>
    (await f.native.command(`${author}/visibility`, { visibility: value }, 200, 'PUT', head)) as HostedDocumentTarget;
  return { catalogueId, author, path, head: structure.value.revisionId as string, newId, create, visibility };
}

test('direct and point publication require a published original opening and preserve the pinned draft revision', async () => {
  const { subject } = await f.native.command('/v1/subjects', { type: 'schema:Book', labels: { en: 'Original' } });
  const book = await original([subject.id]);
  const { catalogueId, path } = book;
  const target = await book.create('First draft');
  const occurrenceId = book.newId();
  const placement = { occurrenceId, parentId: null, position: 0, kind: 'chapter', title: 'First', target };
  const draft = await f.native.command(
    `${path}:revise`,
    { expectedRevisionId: book.head, placements: [placement] },
    200,
  );
  const selection = {
    expectedRevisionId: draft.revisionId,
    expectedPublicationId: null,
    occurrenceIds: [occurrenceId],
  };
  expect((await f.native.call('POST', `${path}:publish`, selection)).status).toBe(404);
  expect(await selectedRelease(catalogueId)).toBeNull();
  const opening = await book.visibility('published');
  const next = await f.native.command(
    `${book.author}/documents/${target.documentId}`,
    manuscript('Second draft'),
    200,
    'PUT',
    target.revisionId,
  );
  const metadata = async (revisionId: string) =>
    (
      await f.native.call(
        'GET',
        `${path}/occurrences/${occurrenceId}/metadata?kind=publication&revisionId=${revisionId}`,
        undefined,
        { anonymous: true },
      )
    ).value.occurrence;
  const releases = async () =>
    (
      await listHostedChapterReleases(
        f.readDependencies(),
        {
          source: 'books',
          order: 'latestChapters',
          works: [{ workId: subject.id, catalogueId, language: null, editionId: null }],
        },
        { actor: { kind: 'anonymous' }, deadline: Date.now() + 60_000 },
      )
    ).value.items;
  const observer = observeSql(f.native.pool);
  try {
    const direct = await f.native.command(`${path}:publish`, selection, 200);
    expect(await metadata(direct.revisionId)).toMatchObject({ availability: 'available', title: 'First', target });
    const rows = await releases();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      occurrenceId,
      targetDocumentId: target.documentId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
      releaseRevisionId: direct.revisionId,
    });
    expect(rows[0]).not.toHaveProperty('targetPostId');
    const repin = await f.native.command(
      `${path}:revise`,
      {
        expectedRevisionId: draft.revisionId,
        placements: [{ ...placement, target: next }],
      },
      200,
    );
    expect((await metadata(direct.revisionId)).target).toEqual(target);
    const point = {
      expectedRevisionId: repin.revisionId,
      expectedPublicationId: direct.revisionId,
      occurrenceId,
      target: next,
    };
    const key = crypto.randomUUID();
    const corrected = await f.native.call('POST', `${path}:replacePublishedChapter`, point, { key });
    expect(corrected.status, JSON.stringify(corrected.value)).toBe(200);
    expect((await metadata(corrected.value.revisionId)).target).toEqual(next);
    expect((await releases())[0]).toMatchObject({
      targetDocumentId: target.documentId,
      targetRevisionId: next.revisionId,
      releasedAt: rows[0]!.releasedAt,
    });
    expect((await metadata(direct.revisionId)).target).toEqual(target);
    expect((await f.native.call('POST', `${path}:replacePublishedChapter`, point, { key })).value).toEqual(
      corrected.value,
    );
    expect(
      observer.records.filter(({ statement }) =>
        /\b(?:FROM|JOIN|UPDATE|INTO)\s+content\.(?:thread|post|publication_policy|revision_disclosure)\b/i.test(
          statement,
        ),
      ),
    ).toHaveLength(0);
    await book.visibility('draft', opening.revisionId);
    expect(await releases()).toEqual([]);
    const refused = await f.native.call('POST', `${path}:replacePublishedChapter`, {
      ...point,
      expectedPublicationId: corrected.value.revisionId,
    });
    expect(refused.status).toBe(404);
    expect(await selectedRelease(catalogueId)).toBe(corrected.value.revisionId);
  } finally {
    await observer.close();
  }
});

test('original evidence rejects a missing revision, wrong Book, stale licence and a revoked live head', async () => {
  const book = await original();
  const { catalogueId } = book;
  const chapter = await book.create('Original');
  const opening = await book.visibility('published');
  const other = await original();
  const foreign = await other.create('Other Book');
  const deps = f.readDependencies();
  const observe = (target: HostedDocumentTarget, expectedLicence = 'MIT') =>
    observeHostedPublicationActivationTarget(
      deps,
      {
        catalogueId,
        activationRevisionId: book.newId(),
        target,
        occurrenceId: book.newId(),
        expectedAuthorId: f.native.author.actor.accountId,
        expectedLicence,
      },
      { actor: { kind: 'anonymous' }, deadline: Date.now() + 60_000 },
    );
  expect(await observe(chapter)).not.toBeNull();
  expect(await observe(opening)).toBeNull();
  expect(await observe(foreign)).toBeNull();
  expect(await observe({ ...foreign, catalogueId })).toBeNull();
  expect(await observe({ ...chapter, revisionId: book.newId() })).toBeNull();
  expect(await observe({ ...chapter, sha256: '0'.repeat(64) })).toBeNull();
  expect(await observe(chapter, 'ISC')).toBeNull();
  await f.native.command(
    `${book.author}/documents/${chapter.documentId}`,
    manuscript('New head'),
    200,
    'PUT',
    chapter.revisionId,
  );
  expect(await observe(chapter)).not.toBeNull();
  const placement = {
    occurrenceId: book.newId(),
    parentId: null,
    kind: 'chapter' as const,
    title: 'First',
    position: 0,
    target: chapter,
  };
  const created = await f.native.command(
    `${book.path}:revise`,
    { expectedRevisionId: book.head, placements: [placement] },
    200,
  );
  const sealed = await sealedCandidate({ ...book, created, published: { revisionId: null } });
  await f.native.command(`${sealed.path}:startActivation`, {}, 200);
  expect((await f.native.command(`${sealed.path}:advanceActivation`, {}, 200)).state).toBe('ready');
  const deadline = Date.now() + 60_000;
  const point = await prepareHostedPointDisclosureEligibility(deps, opening, catalogueId, [chapter], {
    actor: f.native.author.actor,
    deadline,
  });
  expect(point).not.toBeNull();
  const direct = await prepareHostedChapterReleases(
    deps,
    catalogueId,
    null,
    book.newId(),
    [{ ...placement, ordinal: 0 }],
    null,
    deadline,
  );
  const changed = await f.native.pool.query(
    `UPDATE content.manuscript SET visibility='taken_down',security_revision=security_revision+1
     WHERE route=$1 AND catalogue_id=$2 AND document_id=$3`,
    [routeOf(catalogueId), catalogueId, chapter.documentId],
  );
  expect(changed.rowCount).toBe(1);
  const client = await f.native.pool.connect();
  try {
    expect(await point!.final(client)).toBe(false);
    await expect(direct(client)).rejects.toBeInstanceOf(ContentNotFoundError);
  } finally {
    client.release();
  }
  expect(await observe(chapter)).toBeNull();
  expect((await f.native.command(`${sealed.path}:activate`, {}, 200)).state).toBe('restart');
  const refused = await f.native.call('POST', `${sealed.path}:advanceActivation`, {});
  expect(refused.status).toBe(412);
  expect(refused.value.reason).toBe('chapter_not_eligible');
  expect(await selectedRelease(catalogueId)).toBeNull();
});

test('mixed authority pages resume after a manuscript and restart if exact Post consent is revoked', async () => {
  const book = await original();
  const { catalogueId, path } = book;
  await book.visibility('published');
  const placements: HostedPlacement[] = [];
  for (let position = 0; position < 19; position++) {
    const title = `Chapter ${position + 1}`;
    placements.push({
      occurrenceId: book.newId(),
      parentId: null,
      position,
      kind: 'chapter',
      title,
      target: await book.create(title),
    });
  }
  const source = await f.native.thread('draft');
  const target = f.target(source);
  const grant = { catalogueId, target };
  const consent = await f.native.command(`/v1/posts/${target.postId}:issueRevisionDisclosure`, grant, 200);
  placements.push({
    occurrenceId: book.newId(),
    parentId: null,
    position: placements.length,
    kind: 'chapter',
    title: 'Reused',
    target,
  });
  const created = await f.native.command(`${path}:revise`, { expectedRevisionId: book.head, placements }, 200);
  const published = await f.native.command(
    `${path}:publish`,
    {
      expectedRevisionId: created.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [placements[0]!.occurrenceId],
    },
    200,
  );
  const sealed = await sealedCandidate({ ...book, created, published });
  const step = (operation: string) => f.native.command(`${sealed.path}:${operation}`, {}, 200);
  await step('startActivation');
  expect(await step('advanceActivation')).toMatchObject({
    state: 'checking',
    checkedTargetCount: '20',
    totalTargetCount: '21',
  });
  const frontier = await f.native.pool.query(
    `SELECT target_after_source_key,opening_source_key FROM content.hosted_publication_activation
     WHERE route=$1 AND catalogue_id=$2 AND stage_id=$3`,
    [routeOf(catalogueId), catalogueId, sealed.stageId],
  );
  expect(frontier.rows[0]).toEqual({
    target_after_source_key: `book/${catalogueId}`,
    opening_source_key: `book/${catalogueId}`,
  });
  expect(await step('advanceActivation')).toMatchObject({ state: 'ready', checkedTargetCount: '21' });
  await f.native.command(
    `/v1/posts/${target.postId}:revokeRevisionDisclosure`,
    { ...grant, disclosureId: consent.disclosureId },
    200,
  );
  expect((await step('activate')).state).toBe('restart');
  expect((await step('advanceActivation')).state).toBe('checking');
  const refused = await f.native.call('POST', `${sealed.path}:advanceActivation`, {});
  expect(refused.status).toBe(412);
  expect(refused.value.reason).toBe('chapter_not_eligible');
  expect(await selectedRelease(catalogueId)).toBe(published.revisionId);
  await f.native.command(`/v1/posts/${target.postId}:issueRevisionDisclosure`, grant, 200);
  expect((await step('advanceActivation')).state).toBe('ready');
  // Consent renewal invalidated the pass vector. The next complete pass can publish.
  expect((await step('activate')).state).toBe('restart');
  expect((await step('advanceActivation')).state).toBe('checking');
  expect((await step('advanceActivation')).state).toBe('ready');
  const activated = await step('activate');
  expect(activated.state).toBe('activated');
  expect(await selectedRelease(catalogueId)).toBe(activated.publicationId);
});
