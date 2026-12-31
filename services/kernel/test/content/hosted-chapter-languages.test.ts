import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { observeSql } from './support/sql-observer.ts';
import readChain from '../../src/content/read-chain.sql';
import { readHostedLanguageNamespaceBinding } from '../../src/content/hosted-chapter-language-namespace.ts';
import { advanceHostedPublicationStagingCleanup } from '../../src/content/hosted-publication-staging-cleanup.ts';
import { routeOf } from '../../src/route/route.ts';

setDefaultTimeout(240_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
beforeAll(async () => {
  f = await hostedChaptersFixture();
});
afterAll(async () => {
  await f?.close();
});

async function cleanupStage(catalogueId: string, stageId: string) {
  for (let page = 0; page < 32; page++) {
    const client = await f.native.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await advanceHostedPublicationStagingCleanup(
        client,
        f.native.author.actor,
        { catalogueId, stageId },
        f.newOccurrenceIdFor(catalogueId),
      );
      await client.query('COMMIT');
      expect(result.deletedRows).toBeLessThanOrEqual(100);
      if (result.progress.completed) return;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  throw new Error('The bounded language staging fixture did not finish cleanup');
}

// Given an author binds an alternate language to a draft chapter and obtains its exact source disclosure.
// When the author publishes, changes the draft, and later revokes the source disclosure.
// Then an anonymous reader receives the selected authorized language, retains exact old bytes until revocation, and can fall back without exposing revoked bytes.
test('chapter languages freeze authored bodies, select preferred keys, preserve old exact links and obey source revocation', async () => {
  const book = await f.native.thread('published');
  const english = await f.native.thread('published', fromPlainText('The original English chapter.'));
  const chinese = await f.native.thread('draft', fromPlainText('中文章节正文。'));
  const target = f.target(english);
  const alternative = f.target(chinese);
  const catalogueId = book.firstPost.id;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const occurrenceId = f.newOccurrenceIdFor(catalogueId);
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: book.id,
    placements: [{ occurrenceId, parentId: null, position: 0, title: 'English chapter', kind: 'chapter', target }],
  });
  expect(
    (await f.native.call('POST', `${path}:convertDraft`, { step: 'capture', expectedRevisionId: created.revisionId }))
      .status,
  ).toBe(404);
  expect((await f.native.call('POST', `${path}:advanceLegacyPublicBaseline`, {})).status).toBe(404);
  const bindPath = `${path}/occurrences/${occurrenceId}:bindLanguage`;
  const defaultLanguage = await f.native.command(
    bindPath,
    {
      expectedRevisionId: created.revisionId,
      language: 'en',
      title: 'English chapter',
      target,
      makeDefault: true,
    },
    200,
  );
  const input = {
    expectedRevisionId: defaultLanguage.revisionId,
    language: 'zh-Hans',
    title: '中文章节',
    target: alternative,
  };
  const key = crypto.randomUUID();
  const bound = await f.native.call('POST', bindPath, input, { key });
  expect(bound.status, JSON.stringify(bound.value)).toBe(200);
  expect((await f.native.call('POST', bindPath, input, { key })).value).toEqual(bound.value);
  expect((await f.native.call('POST', bindPath, input, { other: true })).status).toBe(403);
  expect((await f.native.call('POST', bindPath, { ...input, language: 'zh-hans' })).status).toBe(400);
  const consent = await f.native.command(
    `/v1/posts/${alternative.postId}:issueRevisionDisclosure`,
    { catalogueId, target: alternative },
    200,
  );
  const publication = await f.native.command(
    `${path}:publish`,
    {
      expectedRevisionId: bound.value.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [occurrenceId],
    },
    200,
  );
  const base = `${path}/occurrences/${occurrenceId}`;
  const publicationQuery = `kind=publication&revisionId=${publication.revisionId}`;
  const read = (suffix: string) => f.native.call('GET', `${base}${suffix}`, undefined, { anonymous: true });
  expect((await f.native.call('GET', `/v1/posts/${alternative.postId}`, undefined, { anonymous: true })).status).toBe(
    404,
  );
  for (const invalid of [
    `targetRevisionId=${alternative.revisionId}`,
    'language=zh-hans',
    'preferredLanguages=en,en',
    'preferredLanguages=en,%20zh-Hans',
  ])
    expect((await read(`/body?${publicationQuery}&${invalid}`)).status).toBe(400);
  const observer = observeSql(f.native.pool);
  let languages: Awaited<ReturnType<typeof read>>;
  try {
    languages = await read(`/languages?${publicationQuery}`);
    const metadataOnly = await read(`/metadata?${publicationQuery}&preferredLanguages=zh-Hans`);
    expect(metadataOnly.value.occurrence.target).toEqual(alternative);
    expect(
      observer.records.filter(
        (row) => row.statement === readChain.sql && row.parameters[readChain.params.indexOf('include_body')] === true,
      ),
    ).toHaveLength(0);
  } finally {
    await observer.close();
  }
  expect(languages.status, JSON.stringify(languages.value)).toBe(200);
  expect(languages.value.items).toEqual([
    { language: 'en', title: 'English chapter', target, isDefault: true },
    { language: 'zh-Hans', title: '中文章节', target: alternative, isDefault: false },
  ]);
  const choices = observeSql(f.native.pool);
  try {
    for (const route of ['metadata', 'body']) {
      const visit = async (suffix: string) => {
        const from = choices.records.length;
        const response = await read(`/${route}?${publicationQuery}${suffix}`);
        expect(response.status).toBe(200);
        expect(response.value.occurrence.target).toEqual(target);
        return choices.records
          .slice(from)
          .filter(({ statement, parameters }) => statement === readChain.sql && parameters.includes(target.revisionId))
          .map(({ parameters }) => parameters[readChain.params.indexOf('include_body')]);
      };
      const canonical = await visit('');
      expect(canonical.length).toBeGreaterThan(0);
      expect(canonical.filter(Boolean)).toHaveLength(route === 'body' ? 1 : 0);
      expect(await visit('&language=en')).toEqual(canonical);
      expect(await visit('&preferredLanguages=fr,en')).toEqual(canonical);
    }
  } finally {
    await choices.close();
  }
  const selected = await read(`/body?${publicationQuery}&preferredLanguages=fr,zh-Hans,en`);
  expect(selected.value.selectedLanguage).toBe('zh-Hans');
  expect(selected.value.occurrence.target).toEqual(alternative);
  expect(selected.value.document.sha256).toBe(alternative.sha256);
  expect(selected.value.document).toMatchObject({ authorId: f.native.author.actor.accountId, licence: 'MIT' });
  expect((await read(`/body?${publicationQuery}&language=fr`)).value.selectedLanguage).toBe('en');
  const exact = `${publicationQuery}&language=zh-Hans&targetPostId=${alternative.postId}&targetRevisionId=${alternative.revisionId}&targetSha256=${alternative.sha256}`;
  const original = await read(`/body?${exact}`);
  const metadata = await read(`/metadata?${exact}`);
  expect(metadata.value.occurrence).toEqual(original.value.occurrence);
  expect(metadata.value).not.toHaveProperty('document');
  const future = await f.native.revise(chinese.firstPost, { body: fromPlainText('A later private Chinese revision.') });
  const newTarget = { ...alternative, revisionId: future.value.post.revisionId, sha256: future.value.post.sha256 };
  const futureBinding = await f.native.command(
    bindPath,
    { ...input, expectedRevisionId: bound.value.revisionId, target: newTarget },
    200,
  );
  const partId = f.newOccurrenceIdFor(catalogueId);
  const moved = await f.native.command(
    `${path}:revise`,
    {
      expectedRevisionId: futureBinding.revisionId,
      placements: [
        { occurrenceId: partId, parentId: null, position: 0, title: 'A private new part', kind: 'part' },
        { occurrenceId, parentId: partId, position: 0, title: 'Moved English chapter', kind: 'chapter', target },
      ],
    },
    200,
  );
  expect(
    (await f.native.call('GET', `${base}/metadata?kind=structure&language=zh-Hans`)).value.occurrence.target,
  ).toEqual(newTarget);
  const preparedHead = moved.revisionId;
  const preparedChoice = await f.native.call('GET', `${base}/metadata?kind=structure&language=zh-Hans`);
  expect(preparedChoice.value.occurrence.target).toEqual(newTarget);
  await f.native.command(
    bindPath,
    { ...input, expectedRevisionId: preparedHead, target: newTarget, title: 'Another private title' },
    200,
  );
  expect((await read(`/body?${exact}`)).value.document).toEqual(original.value.document);
  expect((await read(`/body?${exact}&preferredLanguages=en`)).value.document).toEqual(original.value.document);
  expect(
    (
      await read(
        `/body?${publicationQuery}&language=zh-Hans&targetPostId=${target.postId}&targetRevisionId=${target.revisionId}&targetSha256=${target.sha256}`,
      )
    ).value.document,
  ).toBeNull();
  const children = await f.native.call(
    'GET',
    `${path}/children?${publicationQuery}&preferredLanguages=zh-Hans,en`,
    undefined,
    { anonymous: true },
  );
  expect(children.value.items[0].selectedLanguage).toBe('zh-Hans');
  expect(children.value.items[0].target).toEqual(alternative);
  await f.native.command(
    `/v1/posts/${alternative.postId}:revokeRevisionDisclosure`,
    { disclosureId: consent.disclosureId, catalogueId, target: alternative },
    200,
  );
  expect(
    (await read(`/languages?${publicationQuery}`)).value.items.map((item: { language: string }) => item.language),
  ).toEqual(['en']);
  expect((await read(`/body?${exact}`)).value.document).toBeNull();
  expect((await read(`/body?${publicationQuery}&language=zh-Hans`)).value.selectedLanguage).toBe('en');
});

test('prepared release ingests more than one page of language alternatives and activates one complete selection', async () => {
  const book = await f.native.thread('published');
  const source = await f.native.thread('published', fromPlainText('A separately authored language body.'));
  const translation = await f.native.thread('published', fromPlainText('A distinct translation body.'));
  const catalogueId = book.firstPost.id;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const occurrenceId = f.newOccurrenceIdFor(catalogueId);
  const target = f.target(source);
  const translationTarget = f.target(translation);
  const partId = f.newOccurrenceIdFor(catalogueId);
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: book.id,
    placements: [
      { occurrenceId: partId, parentId: null, position: 0, title: 'Part', kind: 'part' },
      { occurrenceId, parentId: partId, position: 0, title: 'Chapter', kind: 'chapter', target },
    ],
  });
  let head = created.revisionId;
  const languageKeys = Array.from({ length: 25 }, (_, index) => `en-x-l${index}`);
  const translationLanguage = languageKeys.at(-1)!;
  for (const language of languageKeys) {
    const bound = await f.native.command(
      `${path}/occurrences/${occurrenceId}:bindLanguage`,
      {
        expectedRevisionId: head,
        language,
        title: `Authored ${language}`,
        target: language === translationLanguage ? translationTarget : target,
      },
      200,
    );
    head = bound.revisionId;
  }
  const abortedStageId = f.newOccurrenceIdFor(catalogueId);
  const abortedStage = `${path}/publicationPreparations/${abortedStageId}`;
  await f.native.command(
    `${path}:prepareRelease`,
    {
      stageId: abortedStageId,
      expectedRevisionId: head,
      expectedPublicationId: null,
      mode: 'whole',
    },
    202,
  );
  for (let page = 0; page < 2; page++)
    await f.native.command(`${abortedStage}:advance`, { stepId: f.newOccurrenceIdFor(catalogueId) }, 200);
  expect(
    (
      await f.native.pool.query(
        `SELECT 1 FROM content.hosted_chapter_language_namespace
    WHERE route=$1 AND catalogue_id=$2 AND namespace_id=$3`,
        [routeOf(catalogueId), catalogueId, abortedStageId],
      )
    ).rowCount,
  ).toBe(1);
  expect(
    await readHostedLanguageNamespaceBinding(
      f.native.pool,
      catalogueId,
      abortedStageId,
      occurrenceId,
      languageKeys[0]!,
    ),
  ).toBeNull();
  expect((await f.native.call('GET', `${path}`, undefined, { anonymous: true })).status).toBe(404);
  await f.native.command(`${abortedStage}:cancel`, {}, 200);
  await cleanupStage(catalogueId, abortedStageId);
  expect(
    (
      await f.native.pool.query(
        `SELECT 1 FROM content.hosted_chapter_language_namespace
    WHERE route=$1 AND catalogue_id=$2 AND namespace_id=$3`,
        [routeOf(catalogueId), catalogueId, abortedStageId],
      )
    ).rowCount,
  ).toBe(0);
  const stageId = f.newOccurrenceIdFor(catalogueId);
  let result = await f.native.call('POST', `${path}:prepareRelease`, {
    stageId,
    expectedRevisionId: head,
    expectedPublicationId: null,
    mode: 'whole',
  });
  expect(result.status, JSON.stringify(result.value)).toBe(202);
  const stage = `${path}/publicationPreparations/${stageId}`;
  let steps = 0;
  while (!result.value.candidate?.coverageComplete) {
    expect(++steps).toBeLessThan(24);
    result = await f.native.call('POST', `${stage}:advance`, { stepId: f.newOccurrenceIdFor(catalogueId) });
    expect(result.status, JSON.stringify(result.value)).toBe(200);
    expect((await f.native.call('GET', `${path}`, undefined, { anonymous: true })).status).toBe(404);
  }
  expect(steps).toBeGreaterThanOrEqual(4);
  expect((await f.native.call('POST', `${stage}:seal`, {})).status).toBe(200);
  const stagedTargets = await f.native.pool.query<{ observed: string; retained: string }>(
    `SELECT stage.target_observation_count::text AS observed,
       (SELECT count(*)::text FROM content.hosted_publication_staging_target target
        WHERE (target.route,target.catalogue_id,target.stage_id)=(stage.route,stage.catalogue_id,stage.stage_id))
        AS retained
     FROM content.hosted_publication_staging stage
     WHERE stage.route=$1 AND stage.catalogue_id=$2 AND stage.stage_id=$3 AND stage.status='sealed'`,
    [routeOf(catalogueId), catalogueId, stageId],
  );
  expect(stagedTargets.rows).toEqual([{ observed: '2', retained: '2' }]);
  result = await f.native.call('POST', `${stage}:startActivation`, {});
  expect(result.status, JSON.stringify(result.value)).toBe(200);
  expect(result.value).toMatchObject({ checkedTargetCount: '0', totalTargetCount: '3' });
  for (let step = 0; result.value.state !== 'ready'; step++) {
    expect(step).toBeLessThan(8);
    result = await f.native.call('POST', `${stage}:advanceActivation`, {});
    expect(result.status, JSON.stringify(result.value)).toBe(200);
  }
  expect(result.value).toMatchObject({ checkedTargetCount: '3', totalTargetCount: '3' });
  const activated = await f.native.call('POST', `${stage}:activate`, {});
  expect(activated.status, JSON.stringify(activated.value)).toBe(200);
  const query = `kind=publication&revisionId=${activated.value.publicationId}`;
  const base = `${path}/occurrences/${occurrenceId}`;
  const first = await f.native.call('GET', `${base}/languages?${query}&limit=20`, undefined, { anonymous: true });
  expect(first.status, JSON.stringify(first.value)).toBe(200);
  expect(first.value.items).toHaveLength(20);
  expect(first.value.nextCursor).toEqual(expect.any(String));
  const next = await f.native.call(
    'GET',
    `${base}/languages?${query}&limit=20&cursor=${encodeURIComponent(first.value.nextCursor)}`,
    undefined,
    { anonymous: true },
  );
  expect(next.value.items).toHaveLength(5);
  expect(next.value.nextCursor).toBeNull();
  expect([...first.value.items, ...next.value.items].map((item: { language: string }) => item.language)).toEqual(
    languageKeys,
  );
  const exactPath = `${base}/body?${query}&language=${translationLanguage}&targetPostId=${translationTarget.postId}&targetRevisionId=${translationTarget.revisionId}&targetSha256=${translationTarget.sha256}`;
  const exact = await f.native.call('GET', exactPath, undefined, { anonymous: true });
  expect(exact.status).toBe(200);
  expect(exact.value.selectedLanguage).toBe(translationLanguage);
  expect(exact.value.document.sha256).toBe(translationTarget.sha256);
  await f.native.command(`${stage}:cancel`, {}, 200);
  await expect(cleanupStage(catalogueId, stageId)).rejects.toThrow('Sealed hosted publication staging is retained');
  const retained = await f.native.call('GET', exactPath, undefined, { anonymous: true });
  expect(retained.status).toBe(200);
  expect(retained.value.document).toEqual(exact.value.document);
  expect(
    (await readHostedLanguageNamespaceBinding(f.native.pool, catalogueId, stageId, occurrenceId, translationLanguage))
      ?.title,
  ).toBe(`Authored ${translationLanguage}`);
});

test('a manuscript translation belongs to one Book and only a release changes its public pin', async () => {
  const input = (title: string) => ({ title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] });
  const opening = await f.native.command('/v1/manuscripts', input('The night train'));
  const other = await f.native.command('/v1/manuscripts', input('Another Book by the same author'));
  const catalogueId = opening.catalogueId;
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const documents = `/v1/manuscripts/${catalogueId}/documents`;
  const target = await f.native.command(documents, input('The train arrives.'));
  const translation = await f.native.command(documents, input('French translation of the arrival.'));
  const foreign = await f.native.command(
    `/v1/manuscripts/${other.catalogueId}/documents`,
    input('Private translation'),
  );
  expect(routeOf(foreign.catalogueId)).toBe(routeOf(catalogueId));
  const occurrenceId = f.newOccurrenceIdFor(catalogueId);
  const base = `${path}/occurrences/${occurrenceId}`;
  const chapter = { occurrenceId, parentId: null, position: 0, kind: 'chapter', title: 'Arrival', target };
  const draft = await f.native.command(
    `${path}:revise`,
    {
      expectedRevisionId: (await f.native.call('GET', `${path}?kind=structure`)).value.revisionId,
      placements: [chapter],
    },
    200,
  );
  const bind = `${base}:bindLanguage`;
  const choice = {
    expectedRevisionId: draft.revisionId,
    language: 'fr',
    title: 'Arrival in French',
    target: translation,
  };
  for (const invalid of [opening, foreign, { ...translation, postId: translation.documentId }])
    expect((await f.native.call('POST', bind, { ...choice, target: invalid })).status).toBe(400);
  expect((await f.native.call('POST', bind, { ...choice, target: { ...foreign, catalogueId } })).status).toBe(404);
  const swapped = { ...target, documentId: translation.documentId };
  expect((await f.native.call('POST', bind, { ...choice, makeDefault: true, target: swapped })).status).toBe(400);
  const bound = await f.native.command(bind, choice, 200);
  const reused = f.target(await f.native.thread('published', fromPlainText('German translation of the arrival.')));
  const mixed = await f.native.command(
    bind,
    { expectedRevisionId: bound.revisionId, language: 'de', title: 'Arrival in German', target: reused },
    200,
  );
  const published = await f.native.command(
    `/v1/manuscripts/${catalogueId}/visibility`,
    { visibility: 'published' },
    200,
    'PUT',
    opening.revisionId,
  );
  const release = await f.native.command(
    `${path}:publish`,
    { expectedRevisionId: mixed.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
    200,
  );
  const read = (suffix: string) => f.native.call('GET', `${base}${suffix}`, undefined, { anonymous: true });
  const historical = `kind=publication&revisionId=${release.revisionId}`;
  const pin = `language=fr&targetDocumentId=${translation.documentId}&targetRevisionId=${translation.revisionId}&targetSha256=${translation.sha256}`;
  const exact = `/body?${historical}&${pin}`;
  expect((await read(`/languages?${historical}`)).value.items).toEqual([
    { language: 'fr', title: choice.title, target: translation, isDefault: false },
    { language: 'de', title: 'Arrival in German', target: reused, isDefault: false },
  ]);
  const first = await read(exact);
  expect(first.value.document.sha256).toBe(translation.sha256);
  expect((await read(`/metadata?${historical}&${pin}`)).value.occurrence.target).toEqual(translation);
  expect((await read(`${exact}&targetPostId=${translation.documentId}`)).status).toBe(400);
  expect((await read(`/body?${historical}&targetDocumentId=${translation.documentId}`)).status).toBe(400);
  for (const wrong of [
    pin.replace('targetDocumentId', 'targetPostId'),
    pin.replace(translation.documentId, target.documentId),
    pin.replace(translation.revisionId, target.revisionId),
    pin.replace(translation.sha256, target.sha256),
  ]) {
    const result = await read(`/body?${historical}&${wrong}&preferredLanguages=de`);
    expect(result.value.document).toBeNull();
    expect(result.value.occurrence).not.toHaveProperty('title');
    expect(result.value.selectedLanguage).toBeNull();
  }

  const revised = await f.native.command(
    `${documents}/${translation.documentId}`,
    input('Corrected French translation of the arrival.'),
    200,
    'PUT',
    translation.revisionId,
  );
  const rebound = await f.native.command(
    bind,
    { ...choice, expectedRevisionId: mixed.revisionId, target: revised },
    200,
  );
  const moved = await f.native.command(
    `${path}:revise`,
    { expectedRevisionId: rebound.revisionId, placements: [{ ...chapter, title: 'At the station' }] },
    200,
  );
  expect((await f.native.call('GET', `${base}/metadata?kind=structure&language=fr`)).value.occurrence.target).toEqual(
    revised,
  );
  expect((await read('/body?kind=publication&language=fr')).value.document).toEqual(first.value.document);
  await f.native.command(
    `${path}:replacePublishedChapter`,
    { expectedRevisionId: moved.revisionId, expectedPublicationId: release.revisionId, occurrenceId, target },
    200,
  );
  expect((await read('/body?kind=publication&preferredLanguages=fr,de')).value.occurrence.target).toEqual(revised);
  expect((await read(`/body?kind=publication&${pin}`)).value.document).toBeNull();
  expect((await read(exact)).value.document).toEqual(first.value.document);
  await f.native.command(
    `/v1/manuscripts/${catalogueId}/visibility`,
    { visibility: 'draft' },
    200,
    'PUT',
    published.revisionId,
  );
  expect((await read(exact)).status).toBe(404);
  expect((await read(`/languages?${historical}`)).status).toBe(404);
});

test('restoring a removed occurrence starts fresh translations and retains the earlier release', async () => {
  const book = await f.native.thread('published');
  const catalogueId = book.firstPost.id;
  const occurrenceId = f.newOccurrenceIdFor(catalogueId);
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const chapter = `${path}/occurrences/${occurrenceId}`;
  const target = f.target(await f.native.thread('published'));
  const french = f.target(await f.native.thread('published', fromPlainText('Bonjour')));
  const german = f.target(await f.native.thread('published', fromPlainText('Guten Tag')));
  const placements = [{ occurrenceId, parentId: null, position: 0, title: 'Opening', kind: 'chapter', target }];
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: book.id,
    placements,
  });
  const bind = (expectedRevisionId: string, language: string, body: typeof target) =>
    f.native.command(`${chapter}:bindLanguage`, { expectedRevisionId, language, title: language, target: body }, 200);
  const publish = (expectedRevisionId: string, expectedPublicationId: string | null) =>
    f.native.command(
      `${path}:publish`,
      { expectedRevisionId, expectedPublicationId, occurrenceIds: [occurrenceId] },
      200,
    );
  const old = await bind(created.revisionId, 'fr', french);
  const release = await publish(old.revisionId, null);
  const removed = await f.native.command(
    `${path}:removeDraftPoint`,
    { expectedRevisionId: old.revisionId, occurrenceId },
    200,
  );
  const restored = await f.native.command(
    `${path}:revise`,
    { expectedRevisionId: removed.revisionId, placements },
    200,
  );
  const draft = await bind(restored.revisionId, 'de', german);
  const languages = async (kind: 'structure' | 'publication', revisionId: string) => {
    const result = await f.native.call('GET', `${chapter}/languages?kind=${kind}&revisionId=${revisionId}`, undefined, {
      anonymous: kind === 'publication',
    });
    expect(result.status).toBe(200);
    return result.value.items.map((item: { language: string }) => item.language);
  };
  expect(await languages('structure', draft.revisionId)).toEqual(['de']);
  expect(
    (await f.native.call('GET', `${chapter}/metadata?kind=structure&language=fr`)).value.occurrence.target,
  ).toEqual(target);
  const current = await publish(draft.revisionId, release.revisionId);
  expect(await languages('publication', current.revisionId)).toEqual(['de']);
  expect(await languages('publication', release.revisionId)).toEqual(['fr']);
  expect(await languages('structure', old.revisionId)).toEqual(['fr']);
  const rebound = await bind(draft.revisionId, 'fr', french);
  expect(await languages('structure', rebound.revisionId)).toEqual(['de', 'fr']);
  const named = await f.native.command(
    `${chapter}:bindLanguage`,
    { expectedRevisionId: rebound.revisionId, language: 'en', title: 'English', target, makeDefault: true },
    200,
  );
  const cleared = await f.native.command(
    `${chapter}:bindLanguage`,
    { expectedRevisionId: named.revisionId, language: 'fr', title: 'French', target: null },
    200,
  );
  expect(await languages('structure', cleared.revisionId)).toEqual(['de', 'en']);
  expect(await languages('publication', release.revisionId)).toEqual(['fr']);
});

test('a second-page chapter can be reacquired after the viewer or language changes', async () => {
  const book = await f.native.thread('published');
  const catalogueId = book.firstPost.id;
  const target = f.target(await f.native.thread('published'));
  const placements = Array.from({ length: 21 }, (_, position) => ({
    occurrenceId: f.newOccurrenceIdFor(catalogueId),
    parentId: null,
    position,
    kind: 'chapter',
    title: `Chapter ${position + 1}`,
    target,
  }));
  const draft = await f.native.command('/v1/hostedCatalogues', { postId: catalogueId, threadId: book.id, placements });
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const publication = await f.native.command(
    `${path}:publish`,
    {
      expectedRevisionId: draft.revisionId,
      expectedPublicationId: null,
      occurrenceIds: placements.map(({ occurrenceId }) => occurrenceId),
    },
    200,
  );
  const children = (language: string, anonymous: boolean, operands: Record<string, string> = {}) => {
    const query = new URLSearchParams({
      kind: 'publication',
      revisionId: publication.revisionId,
      language,
      limit: '20',
      ...operands,
    });
    return f.native.call('GET', `${path}/children?${query}`, undefined, { anonymous });
  };
  const cursor = (await children('en', true)).value.nextCursor;
  const around = placements.at(-1)!.occurrenceId;
  expect((await children('en', true, { cursor })).value.items[0].occurrenceId).toBe(around);
  for (const [language, anonymous] of [
    ['fr', true],
    ['en', false],
  ] as const) {
    expect((await children(language, anonymous, { cursor })).status).toBe(400);
    const centered = await children(language, anonymous, { around, outlineWindow: '1' });
    expect(centered.value.previousCursor).toBeNull();
    const fresh = (await children(language, anonymous)).value.nextCursor;
    const returned = await children(language, anonymous, { cursor: fresh });
    expect(returned.value.items[0]).toMatchObject({ occurrenceId: around, target });
  }
});
