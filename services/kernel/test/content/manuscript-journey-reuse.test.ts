import { expect, test } from 'bun:test';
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

test('A private Post reused twice in an original Book requires exact revocable consent for that Book', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const original = manuscript('Only one boat remained at the dock.');
    const chapter = await book.chapter(original);
    const [first, second, third] = [f.id(), f.id(), f.id()] as const;
    const own = await book.append(book.structure.revisionId, first, chapter);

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
    await book.withheld(second, 1, publication);
    await book.withheld(third, 2, publication);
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
    await book.read(first, openingChapter, original, baseline.revisionId);
  });
}, 240_000);
