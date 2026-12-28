import { expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import type { PassageNotebook } from '../../src/library/passage-notebook-format.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { hostedChaptersFixture } from '../content/support/hosted-chapters-fixture.ts';
import { nativeOperator } from '../content/support/native-system.ts';

const notebookPath = '/v1/libraryPassageNotebook';
const bookmarksPath = '/v1/libraryPassageBookmarks';

test('the 129th bookmark downloads and restores independently, with reader and change checks between files', async () => {
  const f = await hostedChaptersFixture();
  try {
    const { system } = f.native;
    const opening = await system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(system).bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(opening.status, await opening.text()).toBe(200);

    const blockId = 'opening';
    const chapter = await f.native.thread(
      'published',
      normalizeDocument({
        version: 'rezics-document-v1',
        profile: 'text',
        doc: {
          type: 'doc',
          content: [
            { type: 'paragraph', attrs: { id: blockId }, content: [{ type: 'text', text: 'Opening chapter' }] },
          ],
        },
      }),
    );
    const occurrenceId = f.newOccurrenceId();
    const target = f.target(chapter);
    const { revisionId: draftRevisionId } = await f.native.command('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Opening chapter', kind: 'chapter', target }],
    });
    const { revisionId: publicationRevisionId } = await f.native.command(
      `/v1/hostedCatalogues/${f.catalogueId}:publish`,
      { expectedRevisionId: draftRevisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    const edition = { catalogueId: f.catalogueId, publicationRevisionId };
    const address = {
      ...edition,
      occurrenceId,
      targetPostId: target.postId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
      documentPosition: { blockId, offset: 0 as const },
    };
    const name = 'First reading';
    await f.native.command(bookmarksPath, { name, address }, 200);

    const sourceAccountId = f.native.author.actor.accountId;
    const recipientAccountId = f.native.system.actors.other.actor.accountId;
    // Four older releases with no readable Content precede the admitted passage. Preserve their
    // private manuscript addresses, including array order even when all the names are identical.
    const catalogueId = '00000000-0000-7000-8000-000000000001';
    const earlier: PassageNotebook['rows'] = [];
    for (const revision of Array.from({ length: 4 }, () => newId(0))
      .sort()
      .reverse()) {
      const manuscript = {
        catalogueId,
        publicationRevisionId: revision,
        occurrenceId: newId(0),
        bodyLanguage: 'zh-Hant',
        targetDocumentId: newId(0),
        targetRevisionId: newId(0),
        targetSha256: 'a'.repeat(64),
      };
      const bookmarks = Array.from({ length: 32 }, (_, i) => ({
        id: newId(0),
        name: 'The crossing',
        address: { ...manuscript, documentPosition: { blockId: `p-${i}`, offset: 0 as const } },
      })).reverse();
      await f.native.pool.query(
        `INSERT INTO library.passage_bookmark_set
           (route,account_id,catalogue_id,publication_revision_id,bookmarks) VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [routeOf(sourceAccountId), sourceAccountId, catalogueId, revision, JSON.stringify(bookmarks)],
      );
      earlier.unshift(...bookmarks.map(({ id, ...fields }) => ({ sourceBookmarkId: id, ...fields })));
    }

    const first = await f.native.command(notebookPath, undefined, 200, 'GET');
    expect(first.notebook.rows).toEqual(earlier);
    expect(first.nextCursor).toEqual(expect.any(String));
    const seek = '?' + new URLSearchParams({ cursor: first.nextCursor });
    const next = notebookPath + seek;
    expect((await f.native.call('GET', next, undefined, { other: true })).status).toBe(400);
    expect((await f.native.call('GET', bookmarksPath + '/directory' + seek)).status).toBe(400);
    const last = await f.native.command(next, undefined, 200, 'GET');
    expect(last.nextCursor).toBeNull();
    const notebook = last.notebook as PassageNotebook;
    expect(notebook).toEqual({
      format: 'https://rezics.com/formats/passage-notebook',
      version: 1,
      sourceAccountId,
      rows: [{ sourceBookmarkId: expect.any(String), name, address }],
    });
    const source = notebook.rows[0]!;
    const input = { notebook, ordinals: [0] };
    const mixed = {
      notebook: {
        ...notebook,
        rows: [
          source,
          {
            ...source,
            sourceBookmarkId: f.newOccurrenceId(),
            address: { ...source.address, targetSha256: '0'.repeat(64) },
          },
        ],
      },
      ordinals: [0, 1],
    };

    async function recipient(method: 'GET' | 'POST', path: string, body?: unknown, key?: string) {
      const result = await f.native.call(method, path, body, { other: true, ...(key === undefined ? {} : { key }) });
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value;
    }

    const previewPath = `${notebookPath}/preview`;
    const overLimit = { notebook: first.notebook, ordinals: Array.from({ length: 21 }, (_, i) => i) };
    expect((await f.native.call('POST', previewPath, overLimit, { other: true })).status).toBe(400);
    expect(await recipient('POST', previewPath, mixed)).toEqual({
      rows: [
        { ordinal: 0, status: 'ready' },
        { ordinal: 1, status: 'unavailable' },
      ],
    });
    expect(await recipient('POST', previewPath, input)).toEqual({ rows: [{ ordinal: 0, status: 'ready' }] });
    const empty = { notebook: { ...notebook, sourceAccountId: recipientAccountId, rows: [] }, nextCursor: null };
    expect(await recipient('GET', notebookPath)).toEqual(empty);

    const restorePath = `${notebookPath}/restore`;
    const restoreKey = crypto.randomUUID();
    const restored = { rows: [{ ordinal: 0, status: 'restored' }] };
    expect(await recipient('POST', restorePath, input, restoreKey)).toEqual(restored);
    const recipientNotebook = (await recipient('GET', notebookPath)).notebook;
    expect(recipientNotebook).toEqual({
      ...notebook,
      sourceAccountId: recipientAccountId,
      rows: [{ sourceBookmarkId: expect.any(String), name, address }],
    });
    const localId = recipientNotebook.rows[0].sourceBookmarkId;
    expect(localId).not.toBe(source.sourceBookmarkId);

    expect(await recipient('POST', `${bookmarksPath}:remove`, { ...edition, id: localId })).toEqual({ state: 'ready' });
    expect(await recipient('POST', restorePath, input, restoreKey)).toEqual(restored);
    expect(await recipient('POST', restorePath, mixed)).toEqual({
      rows: [
        { ordinal: 0, status: 'already_imported' },
        { ordinal: 1, status: 'unavailable' },
      ],
    });
    expect(await recipient('GET', notebookPath)).toEqual(empty);
    // Receiver changes leave an exact retry valid. Editing a set already passed must invalidate it.
    expect(await f.native.command(next, undefined, 200, 'GET')).toEqual(last);
    const removed = earlier[0]!;
    await f.native.command(
      `${bookmarksPath}:remove`,
      {
        catalogueId,
        publicationRevisionId: removed.address.publicationRevisionId,
        id: removed.sourceBookmarkId,
      },
      200,
    );
    expect((await f.native.call('GET', next)).status).toBe(409);
    const restarted = await f.native.command(notebookPath, undefined, 200, 'GET');
    expect(restarted.notebook.rows).toEqual(earlier.slice(1));
    const resumed = notebookPath + '?' + new URLSearchParams({ cursor: restarted.nextCursor });
    expect(await f.native.command(resumed, undefined, 200, 'GET')).toEqual(last);
  } finally {
    await f.close();
  }
}, 180_000);
