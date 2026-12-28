import { expect, test } from 'bun:test';
import { documentParagraphs, parseDocument } from '@rezics/document';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import type { HostedSubjectCataloguePage } from '../../src/content/hosted-catalogue-subject-model.ts';
import { createHostedCatalogueSubjectEffect } from '../../src/content/hosted-catalogue-subject-index.ts';
import type {
  HostedDocumentTarget,
  HostedPageView,
  HostedResolutionView,
} from '../../src/content/hosted-chapters-model.ts';
import { BATCH_ENVELOPES, readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';
import { documentEvidence, guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeGrantor, nativeOperator } from './support/native-system.ts';

// The native fixture has no continuous worker. Deliver only the opening's committed event through the real effect.
async function projectOpening(pool: Pool, opening: HostedDocumentTarget) {
  const type = 'com.rezics.content.manuscript.visibility.v1';
  const { rows } = await pool.query<{ partition_no: number; epoch: number; position: string }>(
    `SELECT partition_no,epoch,position::text FROM core.outbox
     WHERE type=$1 AND subject=$2 AND data->>'revisionId'=$3`,
    [type, opening.catalogueId, opening.revisionId],
  );
  expect(rows).toHaveLength(1);
  const { partition_no, epoch, position } = rows[0]!;
  const envelope = await readCommittedProjectionEnvelope(
    pool,
    { partition: partition_no, epoch, position: BigInt(position) },
    BATCH_ENVELOPES,
  );
  const event = envelope?.events.find((item) => item.type === type && item.subject === opening.catalogueId);
  if (!event) throw new Error('Missing committed manuscript visibility event');
  await createHostedCatalogueSubjectEffect(pool).run(event);
}

test('Book readers resume the selected manuscript translation after a new release', async () => {
  await withManuscriptJourney(async (f) => {
    const home = partitionOf(routeOf(f.authorId)!);
    const subjectKey = Array.from({ length: 16 }, () => crypto.randomUUID()).find(
      (candidate) =>
        partitionOf(anchorRoute(f.system.routeKey, `${f.authorId}\nsubject.create\n${candidate}`)) !== home,
    );
    if (!subjectKey) throw new Error('No cross-partition Subject route');
    const { subject } = await f.post<{ subject: { id: string } }>(
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: 'The ferry log' },
      },
      { status: 201, key: subjectKey },
    );
    const subjectId = subject.id;
    expect(partitionOf(routeOf(subjectId)!)).not.toBe(home);
    const opening = manuscript('The captain kept a daily log.', 'The ferry log', [subjectId]);
    const book = await f.createBook(opening);
    const { path, catalogueId } = book;
    const discovery = `/v1/subjects/${subjectId}/hostedCatalogues?includeTitle=1`;
    const listings = async () => (await f.get<HostedSubjectCataloguePage>(discovery, guest)).items;

    // The author reviews only the second of two identically titled chapters, then saves a later translation.
    const siblingId = f.id();
    const sibling = await book.chapter(manuscript('An unpublished crossing.'));
    const privateDraft = await book.append(book.structure.revisionId, siblingId, sibling);
    const english = manuscript('The water was calm.\nA lantern swung from the mast.');
    const canonical = await book.chapter(english);
    const occurrenceId = f.id();
    const draft = await book.append(privateDraft.revisionId, occurrenceId, canonical);
    const french = manuscript('La mer était calme.\nUne lanterne oscillait au mât.');
    const target = await book.chapter(french);
    const bind = (expectedRevisionId: string, translation: HostedDocumentTarget) =>
      f.post(`${book.occurrence(occurrenceId)}:bindLanguage`, {
        expectedRevisionId,
        language: 'fr',
        title: 'La traversée',
        target: translation,
      });
    const reviewed = await bind(draft.revisionId, target);
    const correction = manuscript('Une lanterne verte oscillait au mât.');
    const { value: next } = await f.request<HostedDocumentTarget>(
      'PUT',
      book.documentPath(target.documentId),
      correction,
      {
        ifMatch: await book.head(target, french),
      },
    );
    const published = await book.visibility(book.opening, 'published');
    await projectOpening(f.system.database.pool, published);
    expect(await listings()).toEqual([]);

    const publicationKey = crypto.randomUUID();
    const publish = () =>
      f.post(
        `${path}:publish`,
        { expectedRevisionId: reviewed.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
        { key: publicationKey },
      );
    const first = await publish();

    // Follow the guest's Subject result and preferred-language contents to the exact reviewed bytes.
    const listing = { catalogueId, kind: 'publication', threadId: null, title: opening.title };
    const found = await listings();
    expect(found).toEqual([{ ...listing, revisionId: first.revisionId, sourceRevisionId: reviewed.revisionId }]);
    const { revisionId } = found[0]!;
    const release = `kind=publication&revisionId=${revisionId}`;
    const contents = await f.get<HostedPageView>(`${path}/children?${release}&preferredLanguages=fr,en`, guest);
    const translated = {
      occurrenceId,
      parentId: null,
      position: 0,
      availability: 'available',
      kind: 'chapter',
      title: 'La traversée',
      target,
    };
    expect(contents.items).toEqual([{ ...translated, selectedLanguage: 'fr' }]);
    expect(contents.nextCursor).toBeNull();
    await f.get(book.occurrence(siblingId, revisionId), { ...guest, status: 404 });
    await book.read(occurrenceId, canonical, english, revisionId);
    const selected = contents.items[0]!;
    if (selected.availability !== 'available' || selected.kind !== 'chapter' || !('documentId' in selected.target))
      throw new Error('Expected a readable manuscript chapter');
    const pin = {
      targetDocumentId: selected.target.documentId,
      targetRevisionId: selected.target.revisionId,
      targetSha256: selected.target.sha256,
    };
    const body = `${book.occurrence(selected.occurrenceId)}/body`;
    const exact = `${body}?${release}&language=${selected.selectedLanguage}&${new URLSearchParams(pin)}&preferredLanguages=en`;
    const chapter = await f.get<HostedResolutionView & { selectedLanguage: string }>(exact, guest);
    const document = documentEvidence(french, f.authorId);
    expect(chapter).toMatchObject({
      catalogueId,
      revisionId,
      selectedLanguage: 'fr',
      occurrence: selected,
      document: { ...document, subjectIds: french.subjectIds },
    });

    // Grant only the reader access to progress. Save the second paragraph of the actual response.
    const reader = { as: f.system.actors.other };
    const accountId = reader.as.actor.accountId;
    await grantAccountActions(f.system.kernel, nativeGrantor(f.system), PLATFORM_RESOURCE, accountId, [
      'gate:reading_progress',
    ]);
    const library = '/v1/libraryHostedReading';
    const checkpoint = `${library}?subjectId=${subjectId}`;
    const bytes = Buffer.from(chapter.document!.canonicalBytes, 'base64');
    const paragraph = documentParagraphs(parseDocument(JSON.parse(bytes.toString('utf8'))))[1]!;
    const address = {
      catalogueId: chapter.catalogueId,
      publicationRevisionId: chapter.revisionId,
      occurrenceId: chapter.occurrence.occurrenceId,
      bodyLanguage: chapter.selectedLanguage,
      ...pin,
      documentPosition: { blockId: paragraph.id, offset: 4 },
    };
    const save = { subjectId, expectedRevision: null, ...address };
    await f.request('PUT', library, { ...save, targetSha256: '0'.repeat(64) }, { ...reader, status: 404 });
    await f.request('PUT', library, { ...save, bodyLanguage: 'en' }, { ...reader, status: 404 });
    const key = crypto.randomUUID();
    const { value: saved } = await f.request('PUT', library, save, { ...reader, key });
    expect(saved).toMatchObject({ subjectId, address, revision: expect.any(String) });
    await f.request('PUT', library, { ...save, documentPosition: null }, { ...reader, key, status: 422 });

    // Replaying the first publication after a correction cannot restore it as the current release.
    const pinned = await bind(reviewed.revisionId, next);
    const current = await f.post(`${path}:replacePublishedChapter`, {
      expectedRevisionId: pinned.revisionId,
      expectedPublicationId: first.revisionId,
      occurrenceId,
      target: canonical,
    });
    expect(current.revisionId).not.toBe(first.revisionId);
    expect(await publish()).toEqual(first);
    expect(await listings()).toEqual([
      { ...listing, revisionId: current.revisionId, sourceRevisionId: pinned.revisionId },
    ]);
    expect(await f.get(`${body}?kind=publication&language=fr`, guest)).toMatchObject({
      revisionId: current.revisionId,
      selectedLanguage: 'fr',
      occurrence: { target: next },
      document: documentEvidence(correction, f.authorId),
    });
    expect(await f.get(exact, guest)).toEqual(chapter);

    // A fresh sign-in and a lost save response must lead to the same private checkpoint.
    const { auth } = f.system;
    const returning = {
      as: await auth.issue({ accountId, clientId: auth.ordinaryClient.id, scopes: auth.ordinaryScopes }),
    };
    expect(returning.as.bearer === reader.as.bearer).toBe(false);
    const metadata = { ...translated, bodyLanguage: 'fr' };
    expect(await f.get(`${library}/metadata?subjectId=${subjectId}`, returning)).toEqual({
      ...saved,
      state: 'saved',
      metadata,
    });
    expect((await f.request('PUT', library, save, { ...returning, key })).value).toEqual(saved);
    expect(await f.get(checkpoint, returning)).toEqual({
      ...saved,
      state: 'saved',
      resume: { ...metadata, document },
    });

    // Withdrawal must close both the public link and private resume before the index catches up.
    const withdrawn = await book.visibility(published, 'draft');
    expect(await listings()).toEqual([]);
    await f.get(exact, { ...guest, status: 404 });
    expect(await f.get(checkpoint, returning)).toEqual({
      ...saved,
      state: 'saved',
      resume: { availability: 'unavailable', occurrenceId, kind: 'unknown' },
    });
    await projectOpening(f.system.database.pool, withdrawn);
    expect(await listings()).toEqual([]);
  });
}, 240_000);

test('A moderator can take down one manuscript chapter and then the entire opening without exposing hidden slots', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const chapter = manuscript('The tide was turning.');
    const sibling = manuscript('The ferry reached the other bank.');
    const target = await book.chapter(chapter);
    const other = await book.chapter(sibling);
    const first = f.id();
    const second = f.id();
    const inserted = await book.append(book.structure.revisionId, first, target);
    const draft = await book.append(inserted.revisionId, second, other);
    await book.visibility(book.opening, 'published');
    const publication = await book.activate(await book.prepare(draft.revisionId));
    await book.read(first, target, chapter, publication);
    const description = `${book.path}?kind=publication&includeTitle=1&includeEstimates=1`;
    expect((await f.get(description, guest)).estimates).toEqual({ chapterCount: 2, characterCount: 46, wordCount: 10 });
    const moderate = (id: string) => `/v1/manuscript-documents/${id}:takeDown`;
    const reason = { reason: 'Confirmed violation of publication rules' };
    const moderator = { as: nativeOperator(f.system) };
    await f.post(moderate(target.documentId), reason, { as: f.system.actors.other, status: 403 });
    await book.read(first, target, chapter, publication);

    // A chapter decision affects already released bytes and private access without hiding its sibling.
    await f.post(moderate(target.documentId), reason, moderator);
    await book.withheld(first, 0, publication);
    await f.get(book.documentPath(target.documentId), { status: 404 });
    await book.read(second, other, sibling, publication);
    expect((await f.get(description, guest)).estimates).toEqual({ chapterCount: 1, characterCount: 28, wordCount: 6 });

    // A Book decision closes the entire catalogue, including previously issued links.
    await f.post(moderate(book.catalogueId), reason, moderator);
    await f.get(description, { ...guest, status: 404 });
    await f.get(book.occurrence(second, publication), { ...guest, status: 404 });
    await f.get(book.documentPath(other.documentId), { status: 404 });
  });
}, 240_000);
