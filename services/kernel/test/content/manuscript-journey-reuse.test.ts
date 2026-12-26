import { expect, test } from 'bun:test';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  documentEvidence,
  guest,
  manuscript,
  withManuscriptJourney,
  type ManuscriptJourney,
} from './support/manuscript-journey.ts';

async function privateLetter(f: ManuscriptJourney) {
  // The writer deliberately starts a separate discussion here. No catalogue or chapter is a Post.
  const { realm } = await f.post<{ realm: { realmId: string } }>(
    '/v1/realms',
    {
      title: 'Maritime workshop',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    },
    { status: 201 },
  );
  const letter = manuscript('I saw the ferry leave at first light.', 'Private workshop note');
  const { thread } = await f.post<{ thread: { id: string; firstPost: { id: string; revisionId: string } } }>(
    '/v1/threads',
    { ...letter, placeId: realm.realmId, visibility: 'draft' },
    { status: 201 },
  );
  const target = {
    threadId: thread.id,
    postId: thread.firstPost.id,
    revisionId: thread.firstPost.revisionId,
    sha256: documentEvidence(letter, f.authorId).sha256,
  };
  const postPath = `/v1/posts/${target.postId}`;
  return { letter, target, postPath };
}

test('Preparing an original Book cannot publish a private opening', async () => {
  await withManuscriptJourney(async (f) => {
    const manuscriptOpening = manuscript('Embargoed opening.', 'Inlet journal');
    const book = await f.createBook(manuscriptOpening);
    const target = await book.chapter(manuscript('This chapter is ready, but its opening is private.'));
    const occurrenceId = f.id();
    const draft = await book.append(book.structure.revisionId, occurrenceId, target);
    const stage = await book.prepare(draft.revisionId);
    const refusal = await f.post(`${stage}:advanceActivation`, {}, { status: 412 });
    expect(refusal).toMatchObject({ reason: 'catalogue_not_public' });
    await f.get(book.occurrence(occurrenceId), { ...guest, status: 404 });
    await book.head(book.opening, manuscriptOpening);
  });
}, 180_000);

test('The current original counts each released manuscript once across placements, translations and retries', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const [first, repeat, second] = [f.id(), f.id(), f.id()] as const;
    const shared = await book.chapter(manuscript('A B'));
    const inserted = await book.append(book.structure.revisionId, first, shared);
    const reused = await book.append(inserted.revisionId, repeat, shared);
    const chapter = await book.chapter(manuscript('春风'));
    const draft = await book.append(reused.revisionId, second, chapter);
    const translated = await f.post(`${book.occurrence(second)}:bindLanguage`, {
      expectedRevisionId: draft.revisionId,
      language: 'en',
      title: 'Spring',
      target: await book.chapter(manuscript('The spring wind.')),
    });
    await book.visibility(book.opening, 'published');
    const release = await f.post(`${book.path}:publish`, {
      expectedRevisionId: translated.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [first, repeat],
    });
    const description = `${book.path}?kind=publication&includeTitle=1`;
    const current = `${description}&includeEstimates=1`;
    const estimates = async () => (await f.get(current, guest)).estimates;
    expect(await estimates()).toEqual({ chapterCount: 1, characterCount: 2, wordCount: 2 });
    expect(await f.get(description, guest)).not.toHaveProperty('estimates');
    expect(await f.get(`${book.path}?kind=structure&includeEstimates=1`)).not.toHaveProperty('estimates');

    const published = await f.post(`${book.path}:publishChapter`, {
      expectedRevisionId: translated.revisionId,
      expectedPublicationId: release.revisionId,
      occurrenceId: second,
      target: chapter,
      parentId: null,
      beforeOccurrenceId: null,
      selectedAncestors: [],
    });
    expect(await estimates()).toEqual({ chapterCount: 2, characterCount: 4 });
    const { value: correction } = await f.request<HostedDocumentTarget>(
      'PUT',
      book.documentPath(chapter.documentId),
      manuscript('We’re 2'),
      { ifMatch: JSON.stringify(chapter.revisionId) },
    );
    const pinned = await book.pin(translated.revisionId, second, correction);
    expect(await estimates()).toEqual({ chapterCount: 2, characterCount: 4 });
    const input = {
      expectedRevisionId: pinned.revisionId,
      expectedPublicationId: published.revisionId,
      occurrenceId: second,
      target: correction,
    };
    const key = crypto.randomUUID();
    const replace = () => f.post(`${book.path}:replacePublishedChapter`, input, { key });
    const updated = await replace();
    expect(await replace()).toEqual(updated);
    expect(await estimates()).toEqual({ chapterCount: 2, characterCount: 8, wordCount: 4 });
    expect(await f.get(`${current}&revisionId=${release.revisionId}`, guest)).not.toHaveProperty('estimates');

    // A repeated occurrence can pin a different eligible revision of the same source.
    const { value: variant } = await f.request<HostedDocumentTarget>(
      'PUT',
      book.documentPath(shared.documentId),
      manuscript('山河依旧'),
      { ifMatch: JSON.stringify(shared.revisionId) },
    );
    const changed = await book.pin(pinned.revisionId, repeat, variant);
    const varied = await f.post(`${book.path}:replacePublishedChapter`, {
      expectedRevisionId: changed.revisionId,
      expectedPublicationId: updated.revisionId,
      occurrenceId: repeat,
      target: variant,
    });
    expect(await estimates()).toEqual(
      shared.revisionId < variant.revisionId
        ? { chapterCount: 2, characterCount: 8, wordCount: 4 }
        : { chapterCount: 2, characterCount: 10 },
    );

    const shorter = await f.post(`${book.path}:publish`, {
      expectedRevisionId: changed.revisionId,
      expectedPublicationId: varied.revisionId,
      occurrenceIds: [second],
    });
    expect(await replace()).toEqual(updated);
    expect(await estimates()).toEqual({ chapterCount: 1, characterCount: 6, wordCount: 2 });
    await f.post(`${book.path}:publish`, {
      expectedRevisionId: changed.revisionId,
      expectedPublicationId: shorter.revisionId,
      occurrenceIds: [],
    });
    expect(await estimates()).toBeUndefined();
  });
}, 240_000);

test('A private Post reused twice in an original Book requires exact revocable consent for that Book', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const original = manuscript('Only one boat remained at the dock.');
    const chapter = await book.chapter(original);
    const [first, second, third] = [f.id(), f.id(), f.id()] as const;
    // Complete a manuscript-only page before the mixed final page.
    const prefix = await f.post(`${book.path}:revise`, {
      expectedRevisionId: book.structure.revisionId,
      placements: Array.from({ length: 19 }, (_, position) => ({
        kind: 'chapter',
        occurrenceId: f.id(),
        parentId: null,
        position,
        title: 'An earlier crossing',
        target: chapter,
      })),
    });
    const own = await book.append(prefix.revisionId, first, chapter);

    const { letter, target, postPath } = await privateLetter(f);
    const attached = await book.append(own.revisionId, second, target);
    const both = await book.append(attached.revisionId, third, target);
    await book.visibility(book.opening, 'published');
    const grant = { catalogueId: book.catalogueId, target };
    await f.post(`${postPath}:issueRevisionDisclosure`, { ...grant, target: chapter }, { status: 400 });
    const { disclosureId } = await f.post<{ disclosureId: string }>(`${postPath}:issueRevisionDisclosure`, grant);
    expect(disclosureId).toEqual(expect.any(String));
    const publication = await book.activate(await book.prepare(both.revisionId));
    await book.read(first, chapter, original, publication);
    for (const placement of [second, third]) await book.read(placement, target, letter, publication);
    await f.get(postPath, { ...guest, status: 404 });

    // A canonical Post excludes the whole estimate on both publication paths.
    const description = `${book.path}?kind=publication&includeTitle=1&includeEstimates=1`;
    expect(await f.get(description, guest)).not.toHaveProperty('estimates');
    await f.post(`${book.path}:publish`, {
      expectedRevisionId: both.revisionId,
      expectedPublicationId: publication,
      occurrenceIds: [first, second],
    });
    const mixed = await f.get(description, guest);
    expect(mixed).not.toHaveProperty('estimates');

    // The same writer and exact Post revision cannot transfer consent to another Book.
    const other = await f.createBook(manuscript('Notes on the harbour.', 'Harbour letters'));
    const copyId = f.id();
    const copied = await other.append(other.structure.revisionId, copyId, target);
    await other.visibility(other.opening, 'published');
    const stage = await other.prepare(copied.revisionId);
    const refused = await f.post(`${stage}:advanceActivation`, {}, { status: 412 });
    expect(refused).toMatchObject({ reason: 'chapter_not_eligible' });
    await f.get(other.occurrence(copyId), { ...guest, status: 404 });

    // Revocation removes the Post's title, target and bytes from both old links while the original remains available.
    await f.post(`${postPath}:revokeRevisionDisclosure`, { ...grant, disclosureId });
    await book.withheld(second, 20, publication);
    await book.withheld(third, 21, publication);
    await book.read(first, chapter, original, publication);
    await f.get(postPath, { ...guest, status: 404 });
  });
}, 240_000);

test('Publishing or replacing one chapter requires consent for each reused translation', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const first = f.id();
    const original = manuscript('The morning ferry.');
    const openingChapter = await book.chapter(original);
    const initial = await book.append(book.structure.revisionId, first, openingChapter);
    await book.visibility(book.opening, 'published');
    const baseline = await f.post(`${book.path}:publish`, {
      expectedRevisionId: initial.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [first],
    });

    const occurrenceId = f.id();
    const chapter = manuscript('A light came on.');
    const target = await book.chapter(chapter);
    const added = await book.append(initial.revisionId, occurrenceId, target);
    const { letter, target: translation, postPath } = await privateLetter(f);
    const path = book.occurrence(occurrenceId);
    const bound = await f.post(`${path}:bindLanguage`, {
      expectedRevisionId: added.revisionId,
      language: 'en',
      title: 'A letter from the harbour',
      target: translation,
    });
    const selected = { expectedRevisionId: bound.revisionId, occurrenceId, target };
    const insert = () => ({
      ...selected,
      expectedPublicationId: baseline.revisionId,
      parentId: null,
      beforeOccurrenceId: null,
      selectedAncestors: [],
    });
    const issue = (catalogueId: string) =>
      f.post<{ disclosureId: string }>(`${postPath}:issueRevisionDisclosure`, { catalogueId, target: translation });
    const revoke = (disclosureId: string) =>
      f.post(`${postPath}:revokeRevisionDisclosure`, {
        catalogueId: book.catalogueId,
        target: translation,
        disclosureId,
      });
    const publish = `${book.path}:publishChapter`;
    const replace = `${book.path}:replacePublishedChapter`;
    await f.post(publish, insert(), { status: 404 });
    await issue((await f.createBook()).catalogueId);
    await f.post(publish, insert(), { status: 404 });
    expect(await f.get(book.path, guest)).toMatchObject({ revisionId: baseline.revisionId });

    const consent = await issue(book.catalogueId);
    const current = await f.post(publish, insert());
    const estimates = async () => (await f.get(`${book.path}?includeEstimates=1`, guest)).estimates;
    expect(await estimates()).toEqual({ chapterCount: 2, characterCount: 29, wordCount: 7 });
    const address = (revisionId: string) =>
      `${path}/body?kind=publication&revisionId=${revisionId}&language=en&targetPostId=${translation.postId}&targetRevisionId=${translation.revisionId}&targetSha256=${translation.sha256}`;
    expect((await f.get(address(current.revisionId), guest)).document).toEqual(documentEvidence(letter, f.authorId));
    await revoke(consent.disclosureId);
    const correction = { ...selected, expectedPublicationId: current.revisionId };
    await f.post(replace, correction, { status: 404 });
    expect(await f.get(book.path, guest)).toMatchObject({ revisionId: current.revisionId });
    expect((await f.get(address(current.revisionId), guest)).document).toBeNull();
    await book.read(occurrenceId, target, chapter, current.revisionId);

    const renewed = await issue(book.catalogueId);
    const corrected = await f.post(replace, correction);
    expect((await f.get(address(corrected.revisionId), guest)).document).toEqual(documentEvidence(letter, f.authorId));
    await revoke(renewed.disclosureId);
    expect((await f.get(address(corrected.revisionId), guest)).document).toBeNull();
    expect(await estimates()).toEqual({ chapterCount: 2, characterCount: 29, wordCount: 7 });
    await book.read(first, openingChapter, original, baseline.revisionId);
  });
}, 240_000);
