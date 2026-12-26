import { expect, test } from 'bun:test';
import { documentParagraphs } from '@rezics/document';
import type { Pool } from 'pg';
import { createHostedCatalogueSubjectEffect } from '../../src/content/hosted-catalogue-subject-index.ts';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { BATCH_ENVELOPES, readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';
import { documentEvidence, guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';
import { nativeOperator } from './support/native-system.ts';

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

test('A reader discovers the current Book across partitions and resumes the saved paragraph of an older release', async () => {
  await withManuscriptJourney(async (f) => {
    const home = partitionOf(routeOf(f.authorId)!);
    const key = Array.from({ length: 16 }, () => crypto.randomUUID()).find(
      (candidate) =>
        partitionOf(anchorRoute(f.system.routeKey, `${f.authorId}\nsubject.create\n${candidate}`)) !== home,
    );
    if (!key) throw new Error('No cross-partition Subject route');
    const { subject } = await f.post<{ subject: { id: string } }>(
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: 'The ferry log' },
      },
      { status: 201, key },
    );
    const subjectId = subject.id;
    expect(partitionOf(routeOf(subjectId)!)).not.toBe(home);
    const opening = manuscript('The captain kept a daily log.', 'The ferry log', [subjectId]);
    const book = await f.createBook(opening);
    const { path, catalogueId } = book;
    const discovery = `/v1/subjects/${subjectId}/hostedCatalogues?includeTitle=1`;
    const listings = async () => (await f.get(discovery, guest)).items;
    const b = manuscript('The water was calm.\nA lantern swung from the mast.');
    const target = await book.chapter(b);
    const occurrenceId = f.id();
    const draft = await book.append(book.structure.revisionId, occurrenceId, target);
    const published = await book.visibility(book.opening, 'published');
    await projectOpening(f.system.database.pool, published);
    expect(await listings()).toEqual([]);

    // Discovery requires a nonempty release. It never invents a Thread to advertise an original Book.
    const first = await f.post(`${path}:publish`, {
      expectedRevisionId: draft.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [occurrenceId],
    });
    const listing = { catalogueId, kind: 'publication', threadId: null, title: opening.title };
    expect(await listings()).toEqual([expect.objectContaining({ ...listing, revisionId: first.revisionId })]);
    await book.read(occurrenceId, target, b, first.revisionId);

    // Use an already admitted, separate fixture account. The platform stays closed to ungranted readers.
    const reader = { as: nativeOperator(f.system) };
    const library = '/v1/libraryHostedReading';
    const checkpoint = `${library}?subjectId=${subjectId}`;
    const address = {
      catalogueId,
      publicationRevisionId: first.revisionId,
      occurrenceId,
      targetDocumentId: target.documentId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
      documentPosition: { blockId: documentParagraphs(b.body)[1]!.id, offset: 4 },
    };
    const save = { subjectId, expectedRevision: null, ...address };
    await f.request('PUT', library, { ...save, targetSha256: '0'.repeat(64) }, { ...reader, status: 404 });
    const saved = await f.request('PUT', library, save, reader);
    expect(saved.value.address).toEqual(address);

    // A point correction changes the Subject's current link. The old checkpoint must still deliver exactly B.
    const c = manuscript('A green lantern swung from the mast.');
    const { value: next } = await f.request<HostedDocumentTarget>('PUT', book.documentPath(target.documentId), c, {
      ifMatch: await book.head(target, b),
    });
    const pinned = await book.pin(draft.revisionId, occurrenceId, next);
    const current = await f.post(`${path}:replacePublishedChapter`, {
      expectedRevisionId: pinned.revisionId,
      expectedPublicationId: first.revisionId,
      occurrenceId,
      target: next,
    });
    expect(current.revisionId).not.toBe(first.revisionId);
    expect(await listings()).toEqual([expect.objectContaining({ ...listing, revisionId: current.revisionId })]);
    await book.read(occurrenceId, next, c);
    const resumed = await f.get(checkpoint, reader);
    expect(resumed).toMatchObject({
      state: 'saved',
      subjectId,
      address,
      resume: { availability: 'available', occurrenceId, target, document: documentEvidence(b, f.authorId) },
    });

    // Before a withdrawal event reaches discovery, the stale index must already fail current source admission.
    const withdrawn = await book.visibility(published, 'draft');
    expect(await listings()).toEqual([]);
    const withheld = await f.get(checkpoint, reader);
    expect(withheld.address).toEqual(address);
    expect(withheld.resume).toEqual({ availability: 'unavailable', occurrenceId, kind: 'unknown' });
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
    expect(await f.get(description, guest)).not.toHaveProperty('estimates');
    await f.post(`${book.path}:publish`, {
      expectedRevisionId: draft.revisionId,
      expectedPublicationId: publication,
      occurrenceIds: [first, second],
    });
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
