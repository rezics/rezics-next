import { expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { createNativeHostedReadingPort } from '../../src/content/adapters/hosted-reading.ts';
import { prepareChapterPublication } from '../../src/content/chapter-discovery.ts';
import { createHostedCatalogueSubjectEffect } from '../../src/content/hosted-catalogue-subject-index.ts';
import openingSql from '../../src/content/hosted-catalogue-subject-opening.sql';
import associationSql from '../../src/content/hosted-reading-association.sql';
import { hasHostedReadingSubjectAssociation } from '../../src/content/hosted-reading-association.ts';
import { BATCH_ENVELOPES, readCommittedProjectionEnvelope, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);

async function visibilityEvent(pool: Pool, catalogueId: string, revisionId: string): Promise<CloudEvent> {
  const type = 'com.rezics.content.manuscript.visibility.v1';
  const partition = partitionOf(routeOf(catalogueId)!);
  const { rows } = await pool.query<{ epoch: number; position: string }>(
    `SELECT epoch,position::text FROM core.outbox
     WHERE partition_no=$1 AND subject=$2 AND type=$3 AND data->>'revisionId'=$4`,
    [partition, catalogueId, type, revisionId],
  );
  expect(rows).toHaveLength(1);
  const { epoch, position } = rows[0]!;
  const envelope = await readCommittedProjectionEnvelope(
    pool,
    { partition, epoch, position: BigInt(position) },
    BATCH_ENVELOPES,
  );
  const event = envelope?.events.find((entry) => entry.type === type && entry.subject === catalogueId);
  if (!event) throw new Error('Missing committed visibility event');
  return event;
}

test('original Subject discovery and Library resume recheck the released Book across homes and projection lag', async () => {
  const f = await hostedChaptersFixture();
  const { native } = f;
  const observer = observeSql(native.pool);
  try {
    const actor = native.system.actors.other.actor;
    const deps = {
      pool: native.pool,
      access: native.system.access,
      tokens: native.system.tokenKeys,
      clock: () => new Date(),
    };
    const port = createNativeHostedReadingPort(deps);
    const project = createHostedCatalogueSubjectEffect(native.pool);
    const authorHome = partitionOf(routeOf(native.author.actor.accountId)!);
    const subjectId = await f.subjectOutsidePartition(authorHome);
    const otherSubject = await f.subjectOutsidePartition(authorHome);
    const retainedSubject = await f.subjectOutsidePartition(authorHome);
    const opening = await native.command('/v1/manuscripts', {
      title: 'Night Train',
      body: fromPlainText('Book opening'),
      licence: 'MIT',
      subjectIds: [subjectId, retainedSubject],
    });
    const catalogueId: string = opening.catalogueId;
    expect(partitionOf(routeOf(catalogueId)!)).toBe(authorHome);
    const manuscript = `/v1/manuscripts/${catalogueId}`;
    const book = `/v1/hostedCatalogues/${catalogueId}`;
    const deadline = () => Date.now() + 30_000;
    const associated = (id = subjectId) => hasHostedReadingSubjectAssociation(deps, actor, id, catalogueId, deadline());
    const page = async (id = subjectId, query = '?includeTitle=1') => {
      const result = await native.call('GET', `/v1/subjects/${id}/hostedCatalogues${query}`, undefined, {
        anonymous: true,
      });
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value.items;
    };
    const visibility = async (state: 'published' | 'draft', head: string) => {
      const value = await native.command(`${manuscript}/visibility`, { visibility: state }, 200, 'PUT', head);
      return { head: value.revisionId, event: await visibilityEvent(native.pool, catalogueId, value.revisionId) };
    };
    const input = {
      title: 'Private working title',
      body: fromPlainText('The first chapter'),
      licence: 'MIT',
      subjectIds: [otherSubject],
    };
    const target = await native.command(`${manuscript}/documents`, input);
    const draft = await native.call('GET', `${book}?kind=structure`);
    expect(draft.status, JSON.stringify(draft.value)).toBe(200);
    const occurrenceId = f.newOccurrenceIdFor(catalogueId);
    const structure = await native.command(
      `${book}:appendRootChapter`,
      {
        expectedRevisionId: draft.value.revisionId,
        occurrenceId,
        target,
        title: 'Station',
      },
      200,
    );
    expect(await page()).toEqual([]);
    const published = await visibility('published', opening.revisionId);
    // Inject a malformed database array outside the inferred non-null element contract.
    const rawOpening: {
      run(
        ...args: Parameters<typeof openingSql.run>
      ): Promise<{ revision_id: string; subject_ids: (string | null)[] }[]>;
    } = openingSql;
    const malformed = spyOn(rawOpening, 'run').mockResolvedValueOnce([
      { revision_id: published.head, subject_ids: [subjectId, null] },
    ]);
    try {
      await expect(project.run(published.event)).rejects.toThrow('Missing manuscript Subject');
    } finally {
      malformed.mockRestore();
    }
    expect(
      (
        await native.pool.query(
          'SELECT 1 FROM content.hosted_catalogue_subject WHERE route=$1 AND subject_id=$2 AND catalogue_id=$3',
          [routeOf(subjectId), subjectId, catalogueId],
        )
      ).rows,
    ).toEqual([]);
    await project.run(published.event);
    await project.run(published.event);
    expect(await page()).toEqual([]);
    expect(await associated()).toBe(false);
    const release = await native.command(
      `${book}:publish`,
      {
        expectedRevisionId: structure.revisionId,
        expectedPublicationId: null,
        occurrenceIds: [occurrenceId],
      },
      200,
    );
    const item = {
      catalogueId,
      threadId: null,
      kind: 'publication',
      revisionId: release.revisionId,
      sourceRevisionId: structure.revisionId,
    };
    const start = observer.records.length;
    expect(await page()).toEqual([{ ...item, title: 'Night Train' }]);
    expect(await page(subjectId, '')).toEqual([item]);
    const updates = () => page(subjectId, '?includeLatestChapter=1');
    const [update] = await updates();
    expect(update).toEqual({
      ...item,
      latestChapter: {
        title: 'Station',
        occurrenceId,
        language: null,
        releasedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/),
        body: { documentId: target.documentId, revisionId: target.revisionId, sha256: target.sha256 },
      },
    });
    expect(await page(otherSubject)).toEqual([]);
    expect(await associated()).toBe(true);
    expect(await associated(otherSubject)).toBe(false);
    const address = {
      catalogueId,
      occurrenceId,
      publicationRevisionId: release.revisionId,
      targetDocumentId: target.documentId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
    };
    const selection = { subjectId, ...address };
    expect(await port.validateMetadataSelection!(actor, selection, deadline())).toEqual({ ok: true, address });
    expect(await port.readCurrentChapter!(actor, { subjectId, catalogueId, occurrenceId }, deadline())).toEqual({
      occurrenceId,
      releaseRevisionId: release.revisionId,
      title: 'Station',
      language: null,
      targetDocumentId: target.documentId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
    });
    const metadata = await port.readMetadata(actor, address, deadline());
    expect(metadata).toMatchObject({ availability: 'available', target, title: 'Station' });
    expect(metadata).not.toHaveProperty('document');
    expect(
      observer.records
        .slice(start)
        .filter(({ statement }) => /\bcontent\.(post|revision|thread|reaction)\b|\b\w+\.body\b/i.test(statement)),
    ).toEqual([]);
    expect(await port.validateSelection(actor, selection, deadline())).toEqual({ ok: true, address });
    expect((await port.validateSelection(actor, { ...selection, subjectId: otherSubject }, deadline())).ok).toBe(false);
    const mixed = { ...selection };
    Reflect.set(mixed, 'targetPostId', target.documentId);
    expect(await port.validateSelection(actor, mixed, deadline())).toEqual({ ok: false, reason: 'invalid_selection' });
    const { targetDocumentId, ...rest } = address;
    for (const wrong of [
      { ...rest, targetPostId: targetDocumentId },
      { ...address, targetDocumentId: catalogueId },
      { ...address, targetRevisionId: f.newOccurrenceIdFor(catalogueId) },
      { ...address, targetSha256: '0'.repeat(64) },
      { ...address, bodyLanguage: 'fr' },
    ]) {
      for (const denied of [
        await port.resolveExact(actor, wrong, deadline()),
        await port.readMetadata(actor, wrong, deadline()),
      ]) {
        expect(denied).toEqual({ availability: 'unavailable', occurrenceId, kind: expect.any(String) });
      }
    }
    await native.command(
      `${manuscript}/documents/${target.documentId}`,
      { ...input, body: fromPlainText('Private second draft') },
      200,
      'PUT',
      target.revisionId,
    );
    const resume = () => port.resolveExact(actor, address, deadline());
    expect(await resume()).toMatchObject({ availability: 'available', target, document: { sha256: target.sha256 } });
    const currentChapter = (id: string) =>
      port.readCurrentChapter!(actor, { subjectId: id, catalogueId, occurrenceId }, deadline());
    const locator = async (id: string) =>
      (
        await native.pool.query(
          'SELECT active FROM content.hosted_catalogue_subject WHERE route=$1 AND subject_id=$2 AND catalogue_id=$3',
          [routeOf(id), id, catalogueId],
        )
      ).rows;
    const correction = await native.command(
      `${manuscript}/documents/${catalogueId}`,
      { ...input, title: 'The Night Train', subjectIds: [otherSubject, retainedSubject] },
      200,
      'PUT',
      published.head,
    );
    expect(await page()).toEqual([{ ...item, title: 'Night Train' }]);
    expect(await currentChapter(subjectId)).toMatchObject({ releaseRevisionId: release.revisionId });
    expect(await currentChapter(otherSubject)).toBeNull();

    const search = await prepareChapterPublication(
      { ...deps, actor, subject: subjectId, deadline: deadline(), record: () => {} },
      { kind: 'hosted', catalogueId, revisionId: release.revisionId, sourceRevisionId: structure.revisionId },
    );
    expect(await search?.verify?.()).toBe(true);
    // Switch after selection admission but before the exact chapter read. A
    // still-readable chapter cannot authorize a new save for the old Subject.
    const gate = observer.hold({ statement: associationSql['~standard'].query.text, occurrence: 2 }, 'after');
    const selecting = port.validateMetadataSelection!(actor, selection, deadline());
    let switched;
    try {
      await Promise.race([
        gate.entered,
        selecting.then(() => {
          throw new Error('Selection ended before association admission');
        }),
      ]);
      switched = await visibility('published', correction.revisionId);
    } finally {
      gate.release();
    }
    expect((await selecting).ok).toBe(false);
    expect(await search?.verify?.()).toBe(false);
    expect(await currentChapter(subjectId)).toBeNull();
    expect(await currentChapter(otherSubject)).toMatchObject({
      releaseRevisionId: release.revisionId,
      occurrenceId,
      targetRevisionId: target.revisionId,
    });
    expect(await resume()).toMatchObject({ availability: 'available', target });
    expect(await page()).toEqual([]);
    expect(await page(otherSubject)).toEqual([]);
    expect(await page(retainedSubject)).toEqual([{ ...item, title: 'The Night Train' }]);
    await project.run(switched.event);
    await project.run({ ...published.event, id: crypto.randomUUID() });
    expect(await locator(subjectId)).toEqual([{ active: false }]);
    expect(await page(otherSubject)).toEqual([{ ...item, title: 'The Night Train' }]);
    expect(await page(retainedSubject)).toEqual([{ ...item, title: 'The Night Train' }]);

    const empty = await native.command(
      `${book}:publish`,
      {
        expectedRevisionId: structure.revisionId,
        expectedPublicationId: release.revisionId,
        occurrenceIds: [],
      },
      200,
    );
    expect(await page(otherSubject)).toEqual([]);
    expect(await associated(otherSubject)).toBe(false);
    expect(await resume()).toMatchObject({ availability: 'available', target });
    await native.command(
      `${book}:publish`,
      {
        expectedRevisionId: structure.revisionId,
        expectedPublicationId: empty.revisionId,
        occurrenceIds: [occurrenceId],
      },
      200,
    );
    expect((await page(otherSubject, '?includeLatestChapter=1'))[0].latestChapter).toEqual(update.latestChapter);
    const privateSubject = await f.subjectOutsidePartition(authorHome);
    const pending = await native.command(
      `${manuscript}/documents/${catalogueId}`,
      { ...input, subjectIds: [privateSubject] },
      200,
      'PUT',
      switched.head,
    );
    const withdrawal = await visibility('draft', pending.revisionId);
    // The catalogue still has a nonempty release and a stale, active Subject locator.
    expect(await page(otherSubject, '?includeLatestChapter=1')).toEqual([]);
    expect(await associated(otherSubject)).toBe(false);

    expect(await resume()).toEqual({ availability: 'unavailable', occurrenceId, kind: expect.any(String) });
    // A private edit changes the opening's Subjects while the withdrawal is in flight.
    const changed = await native.command(
      `${manuscript}/documents/${catalogueId}`,
      { ...input, title: 'Morning Train', subjectIds: [subjectId] },
      200,
      'PUT',
      withdrawal.head,
    );
    expect(await associated()).toBe(false);
    const republished = await visibility('published', changed.revisionId);
    expect(await associated()).toBe(true);
    expect(await associated(otherSubject)).toBe(false);
    expect(await page()).toEqual([]);
    await project.run(republished.event);
    await project.run(withdrawal.event);
    // A stale delivery with a new receipt must still lose to the stored source watermark.
    await project.run({ ...switched.event, id: crypto.randomUUID() });
    expect(await locator(otherSubject)).toEqual([{ active: false }]);
    expect(await locator(retainedSubject)).toEqual([{ active: false }]);
    expect(await locator(privateSubject)).toEqual([]);
    expect(await page(otherSubject)).toEqual([]);
    expect(await page()).toEqual([expect.objectContaining({ catalogueId, threadId: null, title: 'Morning Train' })]);
  } finally {
    await observer.close();
    await f.close();
  }
});
