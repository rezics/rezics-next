import { expect, setDefaultTimeout, test } from 'bun:test';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import {
  readHostedRevisionSnapshot,
  type HostedVersionPointValue,
} from '../../src/content/hosted-version-draft-write.ts';
import { InvalidHostedVersionIdentityError } from '../../src/content/hosted-version-model.ts';
import {
  commitHostedVersionWrite,
  createHostedVersionWrite,
  hostedVersionSequence,
  readHostedVersionOccurrence,
  stageHostedVersionOccurrence,
} from '../../src/content/hosted-version-store.ts';
import redact from '../../src/content/manuscript-redact-page.sql';
import { createManuscriptErasureEffect } from '../../src/content/manuscript-protection-erasure.ts';
import { BATCH_ENVELOPES, readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { routeOf } from '../../src/route/route.ts';
import { observeSql } from './support/sql-observer.ts';
import { guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';

setDefaultTimeout(180_000);

test('a physically erased chapter stays withheld while the author appends and point-publishes another chapter', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const { path, catalogueId, documentPath } = book;
    const pool = f.system.database.pool;
    const first = f.id();
    const second = f.id();
    const original = await book.chapter(manuscript('First version'));
    const inserted = await book.append(book.structure.revisionId, first, original);
    const { value: revised } = await f.request<HostedDocumentTarget>(
      'PUT',
      documentPath(original.documentId),
      manuscript('Revised version'),
      { ifMatch: JSON.stringify(original.revisionId) },
    );
    const pinned = await book.pin(inserted.revisionId, first, revised);
    await book.visibility(book.opening, 'published');
    // A single revision can outlive a redaction page across a private
    // candidate and enough retained full releases to require continuation.
    await book.prepare(pinned.revisionId);
    const publish = (expectedPublicationId: string | null) =>
      f.post(`${path}:publish`, {
        expectedRevisionId: pinned.revisionId,
        expectedPublicationId,
        occurrenceIds: [first],
      });
    let release = await publish(null);
    for (let i = 1; i < 25; i++) release = await publish(release.revisionId);
    const before = await pool.query(
      `SELECT count(*)::integer AS pins FROM content.hosted_manuscript_pin
       WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND revision_id=$4`,
      [routeOf(catalogueId), catalogueId, revised.documentId, revised.revisionId],
    );
    expect(before.rows).toEqual([{ pins: 26 }]);
    const estimates = async () =>
      (await f.get(`${path}?kind=publication&includeTitle=1&includeEstimates=1`, guest)).estimates;
    expect(await estimates()).toEqual({ chapterCount: 1, characterCount: 14, wordCount: 2 });
    await f.post(`${documentPath(revised.documentId)}:erase`, {}, { ifMatch: JSON.stringify(revised.revisionId) });
    expect(await estimates()).toBeUndefined();

    // Deliver the committed event to finish physical cleanup before exercising the ordered writer.
    const type = 'com.rezics.content.manuscript.erasure-requested.v1';
    const { rows } = await pool.query<{ partition_no: number; epoch: number; position: string }>(
      'SELECT partition_no,epoch,position::text FROM core.outbox WHERE type=$1 AND subject=$2',
      [type, revised.documentId],
    );
    expect(rows).toHaveLength(1);
    const { partition_no, epoch, position } = rows[0]!;
    const envelope = await readCommittedProjectionEnvelope(
      pool,
      { partition: partition_no, epoch, position: BigInt(position) },
      BATCH_ENVELOPES,
    );
    const event = envelope?.events.find((item) => item.type === type && item.subject === revised.documentId);
    if (!event) throw new Error('Missing committed chapter erasure');
    const observer = observeSql(pool);
    try {
      await createManuscriptErasureEffect(pool).run(event);
      expect(observer.records.filter(({ statement }) => statement === redact.sql)).toHaveLength(2);
    } finally {
      await observer.close();
    }
    const candidates = await pool.query(
      'SELECT FROM content.hosted_manuscript_candidate WHERE route=$1 AND catalogue_id=$2',
      [routeOf(catalogueId), catalogueId],
    );
    expect(candidates.rows).toHaveLength(0);
    const erased = await pool.query(
      `SELECT availability,body_sha256,character_count_v1,word_count_v1,
          EXISTS (SELECT FROM content.hosted_manuscript_pin WHERE route=$1 AND catalogue_id=$2 AND document_id=$3) AS pinned
       FROM content.manuscript_revision
       WHERE route=$1 AND catalogue_id=$2 AND document_id=$3`,
      [routeOf(catalogueId), catalogueId, revised.documentId],
    );
    expect(erased.rows).toEqual(
      Array(2).fill({
        availability: 'erased',
        body_sha256: null,
        character_count_v1: null,
        word_count_v1: null,
        pinned: false,
      }),
    );

    // Neither the current author nor a lower-level overlay can select an erased pin.
    await book.append(pinned.revisionId, f.id(), revised, { status: 404 });
    await book.pin(pinned.revisionId, first, original, { status: 404 });
    const snapshot = await readHostedRevisionSnapshot(pool, catalogueId, pinned.revisionId);
    if (!snapshot) throw new Error('Missing selected draft');
    const prior = await readHostedVersionOccurrence<HostedVersionPointValue>(pool, snapshot, first);
    if (!prior) throw new Error('Missing selected chapter');
    for (const target of [original, { ...revised, sha256: original.sha256 }]) {
      const edited = createHostedVersionWrite<HostedVersionPointValue>(pool, snapshot);
      stageHostedVersionOccurrence(edited, first, { ...prior, value: { ...prior.value, target } });
      await expect(commitHostedVersionWrite(pool, edited)).rejects.toBeInstanceOf(InvalidHostedVersionIdentityError);

      const rotated = createHostedVersionWrite<HostedVersionPointValue>(pool, snapshot);
      const index = hostedVersionSequence(rotated, 'sibling');
      const node = await index.readNode(first);
      if (!node) throw new Error('Missing selected sibling');
      index.writeNode({ ...node, value: { ...node.value, target } });
      await expect(commitHostedVersionWrite(pool, rotated)).rejects.toBeInstanceOf(InvalidHostedVersionIdentityError);
    }

    const text = manuscript('  \n ');
    const next = await book.chapter(text);
    const appended = await book.append(pinned.revisionId, second, next);
    const published = await f.post(`${path}:publishChapter`, {
      expectedRevisionId: appended.revisionId,
      expectedPublicationId: release.revisionId,
      occurrenceId: second,
      target: next,
      parentId: null,
      beforeOccurrenceId: null,
      selectedAncestors: [],
    });
    for (const publicationId of [release.revisionId, published.revisionId]) {
      await book.withheld(first, 0, publicationId);
      const page = await f.get<{ items: unknown[] }>(
        `${path}/children?kind=publication&revisionId=${publicationId}`,
        guest,
      );
      expect(page.items[0]).toEqual({
        occurrenceId: first,
        parentId: null,
        position: 0,
        kind: 'chapter',
        availability: 'unavailable',
      });
      if (publicationId === release.revisionId) expect(page.items).toHaveLength(1);
      else expect(page.items[1]).toMatchObject({ occurrenceId: second, position: 1, target: next });
    }
    await book.read(second, next, text, published.revisionId);
    expect(await estimates()).toEqual({ chapterCount: 1, characterCount: 0, wordCount: 0 });

    // An earlier matching state cannot authorize resurrection through a newer tombstone.
    const removed = await f.post(`${path}:removeDraftPoint`, {
      expectedRevisionId: appended.revisionId,
      occurrenceId: first,
    });
    const current = await readHostedRevisionSnapshot(pool, catalogueId, removed.revisionId);
    if (!current) throw new Error('Missing selected draft after removal');
    const restore = createHostedVersionWrite<HostedVersionPointValue>(pool, current);
    stageHostedVersionOccurrence(restore, first, prior);
    await expect(commitHostedVersionWrite(pool, restore)).rejects.toBeInstanceOf(InvalidHostedVersionIdentityError);
  });
});
