import { expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import type { PassageNotebook } from '../../src/library/passage-notebook-format.ts';
import { hostedChaptersFixture } from '../content/support/hosted-chapters-fixture.ts';
import { nativeOperator } from '../content/support/native-system.ts';

const notebookPath = '/v1/libraryPassageNotebook';
const bookmarksPath = '/v1/libraryPassageBookmarks';

test('a mounted passage notebook restores an admitted block once into the recipient account', async () => {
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

    const notebook = (await f.native.command(notebookPath, undefined, 200, 'GET')) as PassageNotebook;
    const sourceAccountId = f.native.author.actor.accountId;
    const recipientAccountId = f.native.system.actors.other.actor.accountId;
    expect(notebook).toEqual({
      format: 'https://rezics.com/formats/passage-notebook',
      version: 1,
      sourceAccountId,
      rows: [{ sourceBookmarkId: expect.any(String), name, address }],
    });
    const source = notebook.rows[0]!;
    const input = {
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

    expect(await recipient('POST', `${notebookPath}/preview`, input)).toEqual({
      rows: [
        { ordinal: 0, status: 'ready' },
        { ordinal: 1, status: 'unavailable' },
      ],
    });
    expect(await recipient('GET', notebookPath)).toEqual({
      ...notebook,
      sourceAccountId: recipientAccountId,
      rows: [],
    });

    const restorePath = `${notebookPath}/restore`;
    const restoreKey = crypto.randomUUID();
    const restored = {
      rows: [
        { ordinal: 0, status: 'restored' },
        { ordinal: 1, status: 'unavailable' },
      ],
    };
    expect(await recipient('POST', restorePath, input, restoreKey)).toEqual(restored);
    const recipientNotebook = await recipient('GET', notebookPath);
    expect(recipientNotebook).toEqual({
      ...notebook,
      sourceAccountId: recipientAccountId,
      rows: [{ sourceBookmarkId: expect.any(String), name, address }],
    });
    const localId = recipientNotebook.rows[0].sourceBookmarkId;
    expect(localId).not.toBe(source.sourceBookmarkId);

    expect(await recipient('POST', `${bookmarksPath}:remove`, { ...edition, id: localId })).toEqual({ state: 'ready' });
    expect(await recipient('POST', restorePath, input, restoreKey)).toEqual(restored);
    expect(await recipient('POST', restorePath, input)).toEqual({
      rows: [
        { ordinal: 0, status: 'already_imported' },
        { ordinal: 1, status: 'unavailable' },
      ],
    });
    expect(await recipient('GET', notebookPath)).toEqual({
      ...notebook,
      sourceAccountId: recipientAccountId,
      rows: [],
    });
    expect(await f.native.command(notebookPath, undefined, 200, 'GET')).toEqual(notebook);
  } finally {
    await f.close();
  }
}, 180_000);
