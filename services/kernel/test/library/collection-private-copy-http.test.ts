import { expect, test } from 'bun:test';
import type { CollectionView, MemberView } from '../../src/library/collection-reads.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createProfileEntryFixture, entryKey } from './support/profile-entry-fixture.ts';

type CollectionDetail = { collection: CollectionView & { copiedFrom?: { id: string; title: string } } };
type CopyPreview = {
  source: { id: string; revision: number; title: string };
  members: { id: string; subjectId: string }[];
  previewSha256: string;
};

async function result<T>(response: Response, status = 200): Promise<T> {
  const body = await response.text();
  expect(response.status, body).toBe(status);
  return JSON.parse(body) as T;
}

test('a public Collection subset becomes an independent private copy with current owner-only provenance', async () => {
  const fixture = await createProfileEntryFixture({ projectLinks: false });
  try {
    const scopes = ['subject:read', 'collection:create', 'collection:read', 'collection:update'];
    const alice = await fixture.identity(scopes, 1);
    const bob = await fixture.identity(scopes, 2);
    expect((await fixture.send('steward', 'POST', '/v1/platform/exposure/collections:open')).status).toBe(200);

    const collectionsPath = '/v1/collections';
    const initialSourceTitle = 'Alice’s public reading list';
    const { collection: source } = await result<CollectionDetail>(
      await fixture.send(alice.bearer, 'POST', collectionsPath, { title: initialSourceTitle, visibility: 'public' }),
      201,
    );
    const sourcePath = `${collectionsPath}/${source.id}`;
    const duplicateSubject = fixture.baselineSubject;
    const otherSubject = await fixture.createSubject('game', 'A second public Subject');
    async function append(subjectId: string, note: string, after: string | null) {
      const response = await result<{ member: MemberView }>(
        await fixture.send(alice.bearer, 'POST', `${sourcePath}/members`, {
          target: { family: 'subject', id: subjectId },
          note,
          after,
        }),
        201,
      );
      return response.member;
    }
    async function members(bearer: string, path: string) {
      const page = await result<{ members: MemberView[]; next: string | null }>(
        await fixture.send(bearer, 'GET', `${path}/members`),
      );
      expect(page.next).toBeNull();
      return page.members;
    }

    const first = await append(duplicateSubject, 'Alice’s first note', null);
    const excluded = await append(otherSubject, 'Unselected occurrence', first.id);
    const duplicate = await append(duplicateSubject, 'Alice’s duplicate note', excluded.id);
    const last = await append(otherSubject, 'Alice’s last note', duplicate.id);
    const { collection: beforeChange } = await result<CollectionDetail>(
      await fixture.send(alice.bearer, 'GET', sourcePath),
    );
    const previewPath = `${sourcePath}/copy-preview`;
    const staleSelection = { sourceRevision: beforeChange.revision, memberIds: [last.id, duplicate.id, first.id] };
    const stalePreview = await result<CopyPreview>(await fixture.send(bob.bearer, 'POST', previewPath, staleSelection));
    const sourceTitle = 'Alice’s revised public reading list';
    const { collection: revisedSource } = await result<CollectionDetail>(
      await fixture.send(alice.bearer, 'PATCH', sourcePath, { revision: beforeChange.revision, title: sourceTitle }),
    );
    expect(
      await result(
        await fixture.send(bob.bearer, 'POST', collectionsPath, {
          title: 'Stale copy',
          visibility: 'private',
          copy: { sourceCollectionId: source.id, ...staleSelection, previewSha256: stalePreview.previewSha256 },
        }),
        409,
      ),
    ).toMatchObject({ code: 'conflict' });
    const { collection: currentSource } = await result<CollectionDetail>(
      await fixture.send(alice.bearer, 'GET', sourcePath),
    );
    expect(currentSource.revision).toBe(revisedSource.revision);
    const selection = { ...staleSelection, sourceRevision: currentSource.revision };
    const tooManyIds = Array.from({ length: 11 }, () => newId(routeOf(source.id)!));
    expect(
      await result(await fixture.send(bob.bearer, 'POST', previewPath, { ...selection, memberIds: tooManyIds }), 400),
    ).toMatchObject({ code: 'invalid_request' });
    const preview = await result<CopyPreview>(await fixture.send(bob.bearer, 'POST', previewPath, selection));
    expect(preview).not.toHaveProperty('noteDigests');
    expect(preview.source).toEqual({ id: source.id, revision: currentSource.revision, title: sourceTitle });
    expect(preview.members).toEqual([
      { id: first.id, target: { family: 'subject', id: duplicateSubject }, subjectId: duplicateSubject },
      { id: duplicate.id, target: { family: 'subject', id: duplicateSubject }, subjectId: duplicateSubject },
      { id: last.id, target: { family: 'subject', id: otherSubject }, subjectId: otherSubject },
    ]);

    const body = {
      title: 'Bob’s private selection',
      description: 'Selected from the reading list',
      visibility: 'private',
      copy: {
        sourceCollectionId: source.id,
        ...selection,
        previewSha256: preview.previewSha256,
        notes: [
          { memberId: duplicate.id, note: 'Bob’s second reading' },
          { memberId: first.id, note: 'Bob’s first reading' },
        ],
      },
    };
    for (const memberId of [excluded.id, duplicate.id]) {
      const notes = [body.copy.notes[0]!, { memberId, note: 'Ambiguous or unselected' }];
      await result(
        await fixture.send(bob.bearer, 'POST', collectionsPath, { ...body, copy: { ...body.copy, notes } }),
        400,
      );
    }
    const key = entryKey();
    const created = await result<CollectionDetail>(
      await fixture.send(bob.bearer, 'POST', collectionsPath, body, key),
      201,
    );
    const destination = created.collection;
    const destinationPath = `${collectionsPath}/${destination.id}`;
    expect(destination).toMatchObject({
      curatorAccountId: bob.actor.accountId,
      title: body.title,
      description: body.description,
      visibility: 'private',
      memberCount: 3,
    });
    expect(destination.id).not.toBe(source.id);
    const copied = await members(bob.bearer, destinationPath);
    expect(copied.map(({ subjectId, note }) => ({ subjectId, note }))).toEqual([
      { subjectId: duplicateSubject, note: 'Bob’s first reading' },
      { subjectId: duplicateSubject, note: 'Bob’s second reading' },
      { subjectId: otherSubject, note: null },
    ]);
    expect(new Set(copied.map(({ id }) => id)).size).toBe(3);
    for (const { id } of copied) expect([first.id, excluded.id, duplicate.id, last.id]).not.toContain(id);
    expect(
      (await result<CollectionDetail>(await fixture.send(bob.bearer, 'GET', destinationPath))).collection,
    ).toHaveProperty('copiedFrom', { id: source.id, title: sourceTitle, canReview: true });
    const reviewPath = destinationPath + '?reviewCopy=true';
    const reviewed = await result<CollectionDetail>(await fixture.send(bob.bearer, 'GET', reviewPath));
    expect(reviewed.collection.copiedFrom?.review).toMatchObject({
      copiedRevision: currentSource.revision,
      currentRevision: currentSource.revision,
      readings: [
        { position: 1, current: { id: first.id }, personalNote: 'Bob’s first reading', noteChanged: false },
        { position: 2, current: { id: duplicate.id }, personalNote: 'Bob’s second reading', noteChanged: false },
        { position: 3, current: { id: last.id }, personalNote: null, noteChanged: false },
      ],
      others: [{ id: excluded.id }],
      next: null,
    });
    expect((await fixture.send(alice.bearer, 'GET', destinationPath)).status).toBe(404);

    const { collection: shared } = await result<CollectionDetail>(
      await fixture.send(bob.bearer, 'PATCH', destinationPath, {
        revision: destination.revision,
        title: 'Bob’s revised selection',
        visibility: 'unlisted',
      }),
    );
    expect(shared).toMatchObject({ title: 'Bob’s revised selection', visibility: 'unlisted' });
    const foreign = await result<CollectionDetail>(await fixture.send(alice.bearer, 'GET', reviewPath));
    expect(foreign.collection.id).toBe(destination.id);
    expect(foreign.collection).not.toHaveProperty('copiedFrom');
    expect(await members(alice.bearer, sourcePath)).toEqual([first, excluded, duplicate, last]);
    const { collection: unchangedSource } = await result<CollectionDetail>(
      await fixture.send(alice.bearer, 'GET', sourcePath),
    );
    expect(unchangedSource).toEqual(currentSource);

    const { collection: withdrawn } = await result<CollectionDetail>(
      await fixture.send(alice.bearer, 'PATCH', sourcePath, {
        revision: currentSource.revision,
        visibility: 'private',
      }),
    );
    expect(withdrawn.visibility).toBe('private');
    expect(await result(await fixture.send(bob.bearer, 'POST', previewPath, selection), 404)).toMatchObject({
      code: 'not_found',
    });
    expect(await result(await fixture.send(bob.bearer, 'POST', collectionsPath, body), 404)).toMatchObject({
      code: 'not_found',
    });
    expect(await result(await fixture.send(bob.bearer, 'POST', collectionsPath, body, key), 201)).toEqual(created);

    const readback = await result<CollectionDetail>(await fixture.send(bob.bearer, 'GET', reviewPath));
    expect(readback.collection).toMatchObject({ id: destination.id, title: shared.title, revision: shared.revision });
    expect(readback.collection).not.toHaveProperty('copiedFrom');
    expect(await members(bob.bearer, destinationPath)).toEqual(copied);
    const { rows } = await fixture.pool.query<{ id: string }>(
      `SELECT collection_id::text AS id FROM library.collection WHERE route=$1 AND curator_account_id=$2`,
      [routeOf(bob.actor.accountId), bob.actor.accountId],
    );
    expect(rows).toEqual([{ id: destination.id }]);
  } finally {
    await fixture.close();
  }
}, 120_000);
