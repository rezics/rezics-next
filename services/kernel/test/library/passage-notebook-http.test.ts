import { expect, test } from 'bun:test';
import { documentParagraphs, fromPlainText, normalizeDocument } from '@rezics/document';
import type { PassageNotebook } from '../../src/library/passage-notebook-format.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { hostedReadingFixture } from './support/hosted-reading-fixture.ts';

const notebookPath = '/v1/libraryPassageNotebook';
const bookmarksPath = '/v1/libraryPassageBookmarks';

test('the 129th bookmark downloads and restores independently, with reader and change checks between files', async () => {
  const f = await hostedReadingFixture();
  try {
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
    async function recipient(method: 'GET' | 'POST', path: string, body?: unknown, key?: string) {
      const result = await f.native.call(method, path, body, { other: true, ...(key === undefined ? {} : { key }) });
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value;
    }

    const previewPath = `${notebookPath}/preview`;
    const overLimit = { notebook: first.notebook, ordinals: Array.from({ length: 21 }, (_, i) => i) };
    expect((await f.native.call('POST', previewPath, overLimit, { other: true })).status).toBe(400);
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

test('a reader keeps a restored bookmark but cannot restore another after chapter consent is revoked', async () => {
  const f = await hostedReadingFixture();
  try {
    const { native, catalogueId } = f;
    // The author discloses this draft revision only through the Book.
    const text = fromPlainText('The ferry pulled away.\nThe last light went out.');
    const target = f.target(await native.thread('draft', text));
    const occurrenceId = f.newOccurrenceId();
    const { revisionId: draftRevisionId } = await native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: f.threadId,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Crossing', kind: 'chapter', target }],
    });
    const post = `/v1/posts/${target.postId}`;
    const consent = await native.command(`${post}:issueRevisionDisclosure`, { catalogueId, target }, 200);
    const catalogue = `/v1/hostedCatalogues/${catalogueId}`;
    const { revisionId: publicationRevisionId } = await native.command(
      `${catalogue}:publish`,
      { expectedRevisionId: draftRevisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    const edition = { catalogueId, publicationRevisionId };
    const pin = { targetPostId: target.postId, targetRevisionId: target.revisionId, targetSha256: target.sha256 };
    const passages = documentParagraphs(text).map(({ id }, index) => ({
      name: index === 0 ? 'Departure' : 'Nightfall',
      address: { ...edition, occurrenceId, ...pin, documentPosition: { blockId: id, offset: 0 } },
    }));
    for (const passage of passages) await native.command(bookmarksPath, passage, 200);

    const original = await native.command(notebookPath, undefined, 200, 'GET');
    expect(original.nextCursor).toBeNull();
    const notebook = original.notebook as PassageNotebook;
    const sourceAccountId = native.author.actor.accountId;
    const recipientAccountId = native.system.actors.other.actor.accountId;
    expect(notebook.rows).toHaveLength(2);
    expect(notebook).toEqual({
      format: 'https://rezics.com/formats/passage-notebook',
      version: 1,
      sourceAccountId,
      rows: expect.arrayContaining(passages.map((passage) => ({ sourceBookmarkId: expect.any(String), ...passage }))),
    });

    async function recipient(method: 'GET' | 'POST', path: string, body?: unknown, key?: string) {
      const result = await native.call(method, path, body, { other: true, ...(key === undefined ? {} : { key }) });
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value;
    }

    // The recipient selects the second bookmark and a row whose digest no longer matches.
    const source = notebook.rows[1]!;
    const input = {
      notebook: {
        ...notebook,
        rows: [
          ...notebook.rows,
          {
            ...source,
            sourceBookmarkId: f.newOccurrenceId(),
            address: { ...source.address, targetSha256: '0'.repeat(64) },
          },
        ],
      },
      ordinals: [1, 2],
    };
    const previewPath = `${notebookPath}/preview`;
    expect(await recipient('POST', previewPath, input)).toEqual({
      rows: [
        { ordinal: 1, status: 'ready' },
        { ordinal: 2, status: 'unavailable' },
      ],
    });
    const empty = { notebook: { ...notebook, sourceAccountId: recipientAccountId, rows: [] }, nextCursor: null };
    expect(await recipient('GET', notebookPath)).toEqual(empty);

    const restorePath = `${notebookPath}/restore`;
    const restoreKey = crypto.randomUUID();
    const restored = {
      rows: [
        { ordinal: 1, status: 'restored' },
        { ordinal: 2, status: 'unavailable' },
      ],
    };
    expect(await recipient('POST', restorePath, input, restoreKey)).toEqual(restored);
    const recipientNotebook = await recipient('GET', notebookPath);
    expect(recipientNotebook).toEqual({
      notebook: { ...empty.notebook, rows: [{ ...source, sourceBookmarkId: expect.any(String) }] },
      nextCursor: null,
    });
    const localId = recipientNotebook.notebook.rows[0].sourceBookmarkId;
    expect(localId).not.toBe(source.sourceBookmarkId);

    // Consent changes after the reader previews the remaining, still-readable paragraph.
    const pending = { notebook, ordinals: [0] };
    expect(await recipient('POST', previewPath, pending)).toEqual({ rows: [{ ordinal: 0, status: 'ready' }] });
    const query = new URLSearchParams({ kind: 'publication', revisionId: publicationRevisionId, ...pin });
    const chapter = `${catalogue}/occurrences/${occurrenceId}/body?${query}`;
    expect(await recipient('GET', chapter)).toMatchObject({
      occurrence: { occurrenceId, title: 'Crossing', target },
      document: { sha256: target.sha256 },
    });
    await native.command(
      `${post}:revokeRevisionDisclosure`,
      { catalogueId, target, disclosureId: consent.disclosureId },
      200,
    );

    expect(await recipient('POST', restorePath, pending)).toEqual({ rows: [{ ordinal: 0, status: 'unavailable' }] });
    const withheld = await recipient('GET', chapter);
    expect(withheld.document).toBeNull();
    expect(withheld.occurrence).toEqual({
      occurrenceId,
      parentId: null,
      position: 0,
      kind: 'chapter',
      availability: 'unavailable',
    });
    expect(await recipient('GET', notebookPath)).toEqual(recipientNotebook);

    // Removal remains possible without the chapter. Neither replay nor renewed consent undoes it.
    expect(await recipient('POST', `${bookmarksPath}:remove`, { ...edition, id: localId })).toEqual({ state: 'ready' });
    expect(await recipient('POST', restorePath, input, restoreKey)).toEqual(restored);
    await native.command(`${post}:issueRevisionDisclosure`, { catalogueId, target }, 200);
    expect(await recipient('POST', previewPath, pending)).toEqual({ rows: [{ ordinal: 0, status: 'ready' }] });
    expect(await recipient('POST', restorePath, input)).toEqual({
      rows: [
        { ordinal: 1, status: 'already_imported' },
        { ordinal: 2, status: 'unavailable' },
      ],
    });
    expect(await recipient('GET', notebookPath)).toEqual(empty);
    expect(await native.command(notebookPath, undefined, 200, 'GET')).toEqual(original);
  } finally {
    await f.close();
  }
}, 180_000);
