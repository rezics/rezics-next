import { expect, test } from 'bun:test';
import { documentParagraphs, fromPlainText, serializeDocument } from '@rezics/document';
import { hostedReadingFixture } from '../library/support/hosted-reading-fixture.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';

test('Book readers keep their checkpoint when consent for a translated Post is revoked', async () => {
  const f = await hostedReadingFixture();
  try {
    const { native } = f;
    const createdBook = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'The River and the Beacon', 'zh-Hans': '河与灯塔' },
    });
    const subjectId = createdBook.subject.id as string;
    const catalogue = await f.threadOutsidePartition(partitionOf(routeOf(subjectId)!));
    const catalogueId = catalogue.firstPost.id;
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    const association = await native.revise(catalogue.firstPost, { subjectIds: [subjectId] });
    expect(association.status, JSON.stringify(association.value)).toBe(200);
    // Process actual committed association events in this fixture, which has no continuously running worker.
    await f.projectSubjectThread(catalogue.id);

    const english = f.target(await native.thread('published', fromPlainText('The river met the sea.')));
    const translated = fromPlainText('渡轮靠岸了。\n河流汇入大海。');
    const source = await native.thread('draft', translated);
    const chinese = f.target(source);
    const occurrenceId = f.newOccurrenceIdFor(catalogueId);
    const structure = await native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: catalogue.id,
      placements: [],
    });
    const inserted = await native.command(
      `${path}:insertDraftPoint`,
      {
        expectedRevisionId: structure.revisionId,
        occurrenceId,
        parentId: null,
        beforeOccurrenceId: null,
        title: 'The ferry',
        placement: { kind: 'chapter', target: english },
      },
      200,
    );
    const occurrencePath = `${path}/occurrences/${occurrenceId}`;
    const defaultBody = await native.command(
      `${occurrencePath}:bindLanguage`,
      {
        expectedRevisionId: inserted.revisionId,
        language: 'en',
        title: 'The ferry',
        target: english,
        makeDefault: true,
      },
      200,
    );
    const alternateBody = await native.command(
      `${occurrencePath}:bindLanguage`,
      { expectedRevisionId: defaultBody.revisionId, language: 'zh-Hans', title: '渡轮', target: chinese },
      200,
    );
    const guest = { anonymous: true };
    const reader = { other: true };
    const publicCatalogue = `/v1/subjects/${subjectId}/hostedCatalogues`;
    const before = await native.call('GET', publicCatalogue, undefined, guest);
    expect(before.status, JSON.stringify(before.value)).toBe(200);
    expect(before.value.items).toEqual([]);

    // The author allows this private revision in this Book only.
    const consent = await native.command(
      `/v1/posts/${chinese.postId}:issueRevisionDisclosure`,
      { catalogueId, target: chinese },
      200,
    );
    const publication = await native.command(
      `${path}:publish`,
      { expectedRevisionId: alternateBody.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    const discovery = await native.call('GET', publicCatalogue, undefined, guest);
    expect(discovery.status, JSON.stringify(discovery.value)).toBe(200);
    expect(discovery.value.items).toContainEqual(
      expect.objectContaining({ catalogueId, revisionId: publication.revisionId, kind: 'publication' }),
    );

    const exact = new URLSearchParams({
      kind: 'publication',
      revisionId: publication.revisionId,
      language: 'zh-Hans',
      targetPostId: chinese.postId,
      targetRevisionId: chinese.revisionId,
      targetSha256: chinese.sha256,
    });
    const open = () => native.call('GET', `${occurrencePath}/body?${exact}`, undefined, guest);
    const chapter = await open();
    expect(chapter.status, JSON.stringify(chapter.value)).toBe(200);
    const canonicalBytes = Buffer.from(serializeDocument(translated), 'utf8').toString('base64');
    expect(chapter.value).toMatchObject({
      selectedLanguage: 'zh-Hans',
      occurrence: { occurrenceId, title: '渡轮', target: chinese },
      document: { sha256: chinese.sha256, canonicalBytes },
    });
    expect((await native.call('GET', `/v1/posts/${chinese.postId}`, undefined, guest)).status).toBe(404);

    // The signed-in reader saves a real paragraph of the disclosed translation.
    const address = {
      catalogueId,
      publicationRevisionId: publication.revisionId,
      occurrenceId,
      bodyLanguage: chapter.value.selectedLanguage,
      targetPostId: chapter.value.occurrence.target.postId,
      targetRevisionId: chapter.value.occurrence.target.revisionId,
      targetSha256: chapter.value.document.sha256,
      documentPosition: { blockId: documentParagraphs(translated)[1]!.id, offset: 3 },
    };
    const saveKey = crypto.randomUUID();
    const save = () =>
      native.call(
        'PUT',
        '/v1/libraryHostedReading',
        { subjectId, ...address, expectedRevision: '0' },
        { ...reader, key: saveKey },
      );
    const saved = await save();
    expect(saved.status, JSON.stringify(saved.value)).toBe(200);
    expect(saved.value).toMatchObject({ subjectId, address, revision: expect.any(String) });
    expect(await save()).toEqual(saved);
    const checkpoint = `/v1/libraryHostedReading?subjectId=${subjectId}`;
    const authorRead = await native.call('GET', checkpoint);
    expect(authorRead.status).toBe(200);
    expect(authorRead.value).toEqual({ state: 'none', subjectId, revision: '0' });

    const edit = await native.revise(source.firstPost, { body: fromPlainText('后来写下的段落。') });
    expect(edit.status, JSON.stringify(edit.value)).toBe(200);
    expect(edit.value.post.revisionId).not.toBe(chinese.revisionId);
    const reopened = await native.call('GET', checkpoint, undefined, reader);
    expect(reopened.status, JSON.stringify(reopened.value)).toBe(200);
    expect(reopened.value).toMatchObject({
      state: 'saved',
      ...saved.value,
      resume: {
        availability: 'available',
        bodyLanguage: 'zh-Hans',
        target: chinese,
        document: { sha256: chinese.sha256, canonicalBytes },
      },
    });
    // Revocation closes both exact reads while the English chapter remains readable.
    await native.command(
      `/v1/posts/${chinese.postId}:revokeRevisionDisclosure`,
      { disclosureId: consent.disclosureId, catalogueId, target: chinese },
      200,
    );
    expect(await open()).toMatchObject({
      status: 200,
      value: { selectedLanguage: null, occurrence: { availability: 'unavailable' }, document: null },
    });
    const fallback = await native.call('GET', `${occurrencePath}/body?kind=publication`, undefined, guest);
    expect(fallback.value).toMatchObject({ selectedLanguage: 'en', occurrence: { target: english } });
    const revoked = await native.call('GET', checkpoint, undefined, reader);
    expect(revoked.status, JSON.stringify(revoked.value)).toBe(200);
    expect(revoked.value).toEqual({
      state: 'saved',
      ...saved.value,
      resume: { availability: 'unavailable', occurrenceId, kind: 'chapter' },
    });
  } finally {
    await f.close();
  }
}, 180_000);
