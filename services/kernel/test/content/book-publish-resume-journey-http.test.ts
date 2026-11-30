import { expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { nativeOperator } from './support/native-system.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';

// Given a creator, a separate signed-in reader, and a guest.
// When the creator registers a Book, inserts a draft chapter, publishes a disclosed translation,
// and the reader saves the exact release, the same reader can resume it independently of the editor.
// Then later source edits never replace the saved bytes, and revocation preserves the address without the body.
test('Book author publishes a translated chapter and a different reader resumes the exact release over HTTP', async () => {
  const f = await hostedChaptersFixture();
  try {
    const { native } = f;
    const exposure = await native.system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(native.system).bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(exposure.status, await exposure.text()).toBe(200);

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
    const translated = fromPlainText('河流汇入大海。');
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

    const chapter = await native.call(
      'GET',
      `${occurrencePath}/body?kind=publication&revisionId=${publication.revisionId}&language=zh-Hans`,
      undefined,
      guest,
    );
    expect(chapter.status, JSON.stringify(chapter.value)).toBe(200);
    const canonicalBytes = Buffer.from(serializeDocument(translated), 'utf8').toString('base64');
    expect(chapter.value).toMatchObject({
      selectedLanguage: 'zh-Hans',
      occurrence: { target: chinese },
      document: { sha256: chinese.sha256, canonicalBytes },
    });
    expect((await native.call('GET', `/v1/posts/${chinese.postId}`, undefined, guest)).status).toBe(404);

    const address = {
      subjectId,
      catalogueId,
      publicationRevisionId: publication.revisionId,
      occurrenceId,
      bodyLanguage: chapter.value.selectedLanguage,
      targetPostId: chapter.value.occurrence.target.postId,
      targetRevisionId: chapter.value.occurrence.target.revisionId,
      targetSha256: chapter.value.document.sha256,
      documentPosition: { blockId: 'translated-opening', offset: 3 },
    };
    const saveKey = crypto.randomUUID();
    const save = () =>
      native.call(
        'PUT',
        '/v1/libraryHostedReading',
        { ...address, expectedRevision: null },
        { ...reader, key: saveKey },
      );
    const saved = await save();
    expect(saved.status, JSON.stringify(saved.value)).toBe(200);
    const { subjectId: _subject, ...storedAddress } = address;
    expect(saved.value.address).toEqual(storedAddress);
    expect((await save()).value).toEqual(saved.value);
    const checkpoint = `/v1/libraryHostedReading?subjectId=${subjectId}`;
    const authorRead = await native.call('GET', checkpoint);
    expect(authorRead.status).toBe(200);
    expect(authorRead.value).toEqual({ state: 'none', subjectId });

    const edit = await native.revise(source.firstPost, { body: fromPlainText('后来写下的段落。') });
    expect(edit.status, JSON.stringify(edit.value)).toBe(200);
    expect(edit.value.post.revisionId).not.toBe(chinese.revisionId);
    const reopened = await native.call('GET', checkpoint, undefined, reader);
    expect(reopened.status, JSON.stringify(reopened.value)).toBe(200);
    expect(reopened.value).toMatchObject({
      state: 'saved',
      address: storedAddress,
      resume: {
        availability: 'available',
        bodyLanguage: 'zh-Hans',
        target: chinese,
        document: { sha256: chinese.sha256, canonicalBytes },
      },
    });
    await native.command(
      `/v1/posts/${chinese.postId}:revokeRevisionDisclosure`,
      { disclosureId: consent.disclosureId, catalogueId, target: chinese },
      200,
    );
    const revoked = await native.call('GET', checkpoint, undefined, reader);
    expect(revoked.status, JSON.stringify(revoked.value)).toBe(200);
    expect(revoked.value).toMatchObject({
      state: 'saved',
      address: storedAddress,
      resume: { availability: 'unavailable', occurrenceId },
    });
    expect(revoked.value.resume).not.toHaveProperty('document');
  } finally {
    await f.close();
  }
}, 180_000);
