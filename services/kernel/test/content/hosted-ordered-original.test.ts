import { expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { newId, routeOf } from '../../src/route/route.ts';
import { ContentNotFoundError } from '../../src/content/commands.ts';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { captureHostedMigrationInput } from '../../src/content/hosted-migration-input.ts';
import { captureHostedPublicBaselineInput } from '../../src/content/hosted-public-baseline-input.ts';
import { HostedPublicBaselineInputUnavailableError } from '../../src/content/hosted-public-baseline-input-model.ts';
import { readHostedDraftPointSnapshot } from '../../src/content/hosted-version-draft-write.ts';
import { InvalidHostedVersionIdentityError } from '../../src/content/hosted-version-model.ts';
import {
  commitHostedVersionWrite,
  createHostedVersionWrite,
  stageHostedVersionOccurrence,
} from '../../src/content/hosted-version-store.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';

setDefaultTimeout(180_000);

test('an author moves, repins and restores an original chapter beside a reused Post without rebinding either occurrence', async () => {
  const fixture = await hostedChaptersFixture();
  const { native } = fixture;
  try {
    const manuscript = (title: string) => ({ title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] });
    const opening = await native.command('/v1/manuscripts', manuscript('Book'));
    const catalogueId = opening.catalogueId as string;
    const route = routeOf(catalogueId)!;
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    const documents = `/v1/manuscripts/${catalogueId}/documents`;
    const original = (await native.command(documents, manuscript('Original'))) as HostedDocumentTarget;
    const other = (await native.command(documents, manuscript('Another original'))) as HostedDocumentTarget;
    const reused = fixture.target(await native.thread());
    if (!('postId' in reused)) throw new Error('Expected a Post attachment');
    const occurrenceId = newId(route);
    const partId = newId(route);
    const reusedId = newId(route);
    const initial = await native.call('GET', `${path}/children?kind=structure`);
    expect(initial.status).toBe(200);
    expect(initial.value.items).toEqual([]);
    let head = initial.value.revisionId as string;
    const mutate = async (action: string, fields: object) => {
      const result = await native.command(`${path}:${action}`, { expectedRevisionId: head, ...fields }, 200);
      head = result.revisionId;
      return head;
    };
    const reject = async (action: string, fields: object, status = 400) => {
      const result = await native.call('POST', `${path}:${action}`, { expectedRevisionId: head, ...fields });
      expect(result.status, JSON.stringify(result.value)).toBe(status);
    };
    const read = async (id: string, revisionId = head) => {
      const exact = await native.call('GET', `${path}/occurrences/${id}?kind=structure&revisionId=${revisionId}`);
      expect(exact.status).toBe(200);
      return exact.value.occurrence;
    };

    // An original always has a native ordered draft. The old Post conversion tools cannot claim it.
    const deps = {
      pool: native.pool,
      access: native.system.access,
      tokens: native.system.tokenKeys,
      routeKey: native.system.routeKey,
      clock: () => new Date(),
    };
    const context = {
      deadline: Date.now() + 120_000,
      idempotencyKey: crypto.randomUUID(),
      requestId: crypto.randomUUID(),
    };
    await expect(
      captureHostedMigrationInput(deps, native.author.actor, { catalogueId, expectedRevisionId: head }, context),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    await expect(
      captureHostedPublicBaselineInput(
        deps,
        native.author.actor,
        { catalogueId, expectedPublicationId: head },
        context,
      ),
    ).rejects.toBeInstanceOf(HostedPublicBaselineInputUnavailableError);

    // Saving bytes does not pin them. A single explicit append creates the stable occurrence.
    const append = { expectedRevisionId: head, occurrenceId, title: 'Opening chapter', target: original };
    const key = crypto.randomUUID();
    const appended = await native.call('POST', `${path}:appendRootChapter`, append, { key });
    expect(appended.status).toBe(200);
    head = appended.value.revisionId;
    const firstHead = head;
    await mutate('insertDraftPoint', {
      occurrenceId: partId,
      parentId: null,
      beforeOccurrenceId: null,
      title: 'Part',
      placement: { kind: 'part' },
    });
    const beforeMove = await mutate('insertDraftPoint', {
      occurrenceId: reusedId,
      parentId: partId,
      beforeOccurrenceId: null,
      title: 'Workshop',
      placement: { kind: 'chapter', target: reused },
    });
    await mutate('moveDraftPoint', { occurrenceId, parentId: partId, beforeOccurrenceId: reusedId });
    expect(await read(partId, beforeMove)).toMatchObject({ parentId: null, position: 1 });
    expect(await read(partId)).toMatchObject({ parentId: null, position: 0 });
    expect(await read(occurrenceId)).toMatchObject({ parentId: partId, position: 0, target: original });
    expect(await read(reusedId)).toMatchObject({ parentId: partId, position: 1, target: reused });

    const next = (await native.command(
      `${documents}/${original.documentId}`,
      manuscript('Revised'),
      200,
      'PUT',
      original.revisionId,
    )) as HostedDocumentTarget;
    expect(await read(occurrenceId)).toMatchObject({ target: original });
    for (const target of [other, reused, opening, null, { ...original, catalogueId: newId(route) }])
      await reject('updateDraftPoint', { occurrenceId, title: 'Substitute', target });
    await reject('updateDraftPoint', { occurrenceId: reusedId, title: 'Substitute', target: original });
    await reject(
      'updateDraftPoint',
      { occurrenceId, title: 'Forged digest', target: { ...next, sha256: original.sha256 } },
      404,
    );
    const pinned = await mutate('updateDraftPoint', { occurrenceId, title: 'New title', target: next });
    expect(await read(occurrenceId)).toMatchObject({ target: next, title: 'New title' });
    const replay = await native.call('POST', `${path}:appendRootChapter`, append, { key });
    expect(replay.value).toEqual(appended.value);

    // A lower-level overlay cannot forge a different source under an existing occurrence either.
    const snapshot = await readHostedDraftPointSnapshot(native.pool, catalogueId, head);
    if (!snapshot) throw new Error('The author draft has no selected snapshot');
    for (const target of [
      other,
      reused,
      { ...next, sha256: original.sha256 },
      { ...next, revisionId: other.revisionId },
    ]) {
      const overlay = createHostedVersionWrite(native.pool, snapshot);
      stageHostedVersionOccurrence(overlay, occurrenceId, {
        parentOccurrenceId: partId,
        subtreeSize: 1n,
        value: { kind: 'chapter', title: 'Substitute', target, chapterCount: 1n },
      });
      await expect(commitHostedVersionWrite(native.pool, overlay)).rejects.toBeInstanceOf(
        InvalidHostedVersionIdentityError,
      );
    }

    // Deleting the parent removes both children. Point inserts require fresh IDs. Whole revision restore
    // can reselect an old ID only with its permanent kind and source.
    await mutate('removeDraftPoint', { occurrenceId: partId });
    const restore = { occurrenceId, parentId: null, position: 0, title: 'Restored', kind: 'chapter', target: original };
    await reject('appendRootChapter', { occurrenceId, title: 'Duplicate', target: original });
    await reject('appendRootChapter', { occurrenceId, title: 'Substitute', target: reused });
    for (const target of [other, reused]) await reject('revise', { placements: [{ ...restore, target }] });
    await reject('revise', {
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Substitute', kind: 'part' }],
    });
    await mutate('revise', {
      placements: [restore, { ...restore, position: 1, occurrenceId: reusedId, target: reused }],
    });
    expect(await read(occurrenceId)).toMatchObject({ parentId: null, title: 'Restored', target: original });
    expect(await read(reusedId)).toMatchObject({ target: reused });
    expect(await read(occurrenceId, pinned)).toMatchObject({ parentId: partId, target: next });
    expect(await read(occurrenceId, firstHead)).toMatchObject({
      parentId: null,
      title: append.title,
      target: original,
    });

    const { rows } = await native.pool.query(
      `SELECT occurrence_id,kind,thread_id,post_id,document_id FROM content.hosted_occurrence
       WHERE route=$1 AND catalogue_id=$2`,
      [route, catalogueId],
    );
    expect(rows).toHaveLength(3);
    expect(rows).toContainEqual({
      occurrence_id: occurrenceId,
      kind: 'chapter',
      thread_id: null,
      post_id: null,
      document_id: original.documentId,
    });
    expect(rows).toContainEqual({
      occurrence_id: reusedId,
      kind: 'chapter',
      thread_id: reused.threadId,
      post_id: reused.postId,
      document_id: null,
    });
  } finally {
    await fixture.close();
  }
});
