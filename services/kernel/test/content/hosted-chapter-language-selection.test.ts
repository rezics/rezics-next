import { expect, test } from 'bun:test';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';
import { nativeOperator } from './support/native-system.ts';

test('a point repin followed by a default switch freezes the corrected manuscript for prepared release', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const original = await book.chapter(manuscript('First text.'));
    const independent = await book.chapter(manuscript('An independent translation.'));
    const occurrenceId = f.id();
    const base = book.occurrence(occurrenceId);
    const bind = `${base}:bindLanguage`;
    const draft = await book.append(book.structure.revisionId, occurrenceId, original);
    const first = await f.post(bind, {
      expectedRevisionId: draft.revisionId,
      language: 'en',
      title: 'First title',
      target: original,
      makeDefault: true,
    });
    const other = await f.post(bind, {
      expectedRevisionId: first.revisionId,
      language: 'de',
      title: 'Independent',
      target: independent,
    });
    const { value: corrected } = await f.request<HostedDocumentTarget>(
      'PUT',
      book.documentPath(original.documentId),
      manuscript('Corrected text.'),
      { ifMatch: JSON.stringify(original.revisionId) },
    );
    const repin = await f.post(`${book.path}:updateDraftPoint`, {
      expectedRevisionId: other.revisionId,
      occurrenceId,
      title: 'Corrected title',
      target: corrected,
    });
    const switchDefault = {
      expectedRevisionId: repin.revisionId,
      language: 'fr',
      title: 'New default',
      target: corrected,
      makeDefault: true,
    };
    const key = crypto.randomUUID();
    const switched = await f.post(bind, switchDefault, { key });
    expect(await f.post(bind, switchDefault, { key })).toEqual(switched);
    const choices = [
      { language: 'en', title: 'Corrected title', target: corrected, isDefault: false },
      { language: 'de', title: 'Independent', target: independent, isDefault: false },
      { language: 'fr', title: 'New default', target: corrected, isDefault: true },
    ];
    expect((await f.get(`${base}/languages?kind=structure`)).items).toEqual(choices);
    expect(await f.get(`${base}/body?kind=structure&revisionId=${first.revisionId}&language=en`)).toMatchObject({
      occurrence: { title: 'First title', target: original },
      document: { sha256: original.sha256 },
    });
    await book.visibility(book.opening, 'published');
    const release = await book.activate(await book.prepare(switched.revisionId));
    const description = await f.get(`${book.path}?kind=publication&includeEstimates=1`, guest);
    expect(description.estimates).toEqual({ chapterCount: 1, characterCount: 14, wordCount: 2 });
    const selection = `kind=publication&revisionId=${release}`;
    expect((await f.get(`${base}/languages?${selection}`, guest)).items).toEqual(choices);
    expect(await f.get(`${base}/body?${selection}&language=en`, guest)).toMatchObject({
      selectedLanguage: 'en',
      occurrence: { title: 'Corrected title', target: corrected },
      document: { sha256: corrected.sha256 },
    });
  });
}, 240_000);

test('a full outline repin preserves the outgoing Post revision on direct release and leaves history intact', async () => {
  const f = await hostedChaptersFixture();
  try {
    const source = await f.native.thread('published', manuscript('Initial text.').body);
    const target = f.target(source);
    const occurrenceId = f.newOccurrenceId();
    const path = `/v1/hostedCatalogues/${f.catalogueId}`;
    const base = `${path}/occurrences/${occurrenceId}`;
    const chapter = { kind: 'chapter', parentId: null, position: 0, occurrenceId, target, title: 'Original' };
    const draft = await f.native.command('/v1/hostedCatalogues', {
      threadId: f.threadId,
      postId: f.catalogueId,
      placements: [chapter],
    });
    const first = await f.native.command(
      `${base}:bindLanguage`,
      {
        expectedRevisionId: draft.revisionId,
        language: 'en',
        title: chapter.title,
        target,
        makeDefault: true,
      },
      200,
    );
    const publish = (expectedRevisionId: string, expectedPublicationId: string | null) =>
      f.native.command(
        `${path}:publish`,
        { expectedRevisionId, expectedPublicationId, occurrenceIds: [occurrenceId] },
        200,
      );
    const original = await publish(first.revisionId, null);
    const revision = await f.native.revise(source.firstPost, { body: manuscript('Corrected text.').body });
    expect(revision.status).toBe(200);
    const corrected = { ...target, revisionId: revision.value.post.revisionId, sha256: revision.value.post.sha256 };
    const repin = await f.native.command(
      `${path}:revise`,
      {
        expectedRevisionId: first.revisionId,
        placements: [{ ...chapter, target: corrected, title: 'Corrected' }],
      },
      200,
    );
    const switched = await f.native.command(
      `${base}:bindLanguage`,
      {
        expectedRevisionId: repin.revisionId,
        language: 'fr',
        title: 'New default',
        target: corrected,
        makeDefault: true,
      },
      200,
    );
    const release = await publish(switched.revisionId, original.revisionId);
    const choices = async (revisionId: string) => {
      const result = await f.native.call(
        'GET',
        `${base}/languages?kind=publication&revisionId=${revisionId}`,
        undefined,
        { anonymous: true },
      );
      expect(result.status).toBe(200);
      return result.value.items;
    };
    expect(await choices(release.revisionId)).toEqual([
      { language: 'en', title: 'Corrected', target: corrected, isDefault: false },
      { language: 'fr', title: 'New default', target: corrected, isDefault: true },
    ]);
    expect(await choices(original.revisionId)).toEqual([
      { language: 'en', title: chapter.title, target, isDefault: true },
    ]);
  } finally {
    await f.close();
  }
}, 180_000);

test('publication language choices respect public holds even for the author inspecting their own Book', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const canonical = await book.chapter(manuscript('Readable default.'));
    const held = await book.chapter(manuscript('Private inspection only.'));
    const hidden = await book.chapter(manuscript('Unavailable even to the author.'));
    const occurrenceId = f.id();
    const base = book.occurrence(occurrenceId);
    const placement = await book.append(book.structure.revisionId, occurrenceId, canonical);
    const publicChoice = { language: 'fr', title: 'French edition', target: held };
    const hardChoice = { language: 'de', title: 'German edition', target: hidden };
    const first = await f.post(`${base}:bindLanguage`, { expectedRevisionId: placement.revisionId, ...publicChoice });
    const second = await f.post(`${base}:bindLanguage`, { expectedRevisionId: first.revisionId, ...hardChoice });
    await book.visibility(book.opening, 'published');
    const release = await f.post(`${book.path}:publish`, {
      expectedRevisionId: second.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [occurrenceId],
    });
    const selection = `kind=publication&revisionId=${release.revisionId}`;
    const languages = `${base}/languages?${selection}`;
    expect((await f.get(languages, guest)).items).toHaveLength(2);
    for (const [target, mode] of [
      [held, 'public'],
      [hidden, 'hard'],
    ] as const) {
      await f.post(
        `/v1/manuscript-documents/${target.documentId}:restrictRevision`,
        { revisionId: target.revisionId, mode, reason: 'Confirmed restriction' },
        { as: nativeOperator(f.system) },
      );
    }
    const pin = (target: HostedDocumentTarget) =>
      `targetDocumentId=${target.documentId}&targetRevisionId=${target.revisionId}&targetSha256=${target.sha256}`;
    for (const viewer of [{}, guest]) {
      expect((await f.get(languages, viewer)).items).toEqual([]);
      expect(await f.get(`${base}/body?${selection}&preferredLanguages=fr,de`, viewer)).toMatchObject({
        selectedLanguage: null,
        occurrence: { availability: 'available', target: canonical },
        document: { sha256: canonical.sha256 },
      });
      const exact = await f.get(`${base}/body?${selection}&language=fr&${pin(held)}`, viewer);
      expect(exact.document).toBeNull();
      expect(exact.occurrence).not.toHaveProperty('title');
      expect(exact.occurrence).not.toHaveProperty('target');
    }
    expect((await f.get(`${base}/languages?kind=structure`)).items).toEqual([{ ...publicChoice, isDefault: false }]);
    expect(await f.get(`${base}/body?kind=structure&language=fr&${pin(held)}`)).toMatchObject({
      selectedLanguage: 'fr',
      document: { sha256: held.sha256 },
    });
    expect((await f.get(`${base}/body?kind=structure&language=de&${pin(hidden)}`)).document).toBeNull();
  });
}, 180_000);
