import { expect, test } from 'bun:test';
import { documentParagraphs, fromPlainText } from '@rezics/document';
import type { PassageNotebook } from '../../src/library/passage-notebook-format.ts';
import { hostedReadingFixture } from './support/hosted-reading-fixture.ts';

const notebookPath = '/v1/libraryPassageNotebook';
const bookmarksPath = '/v1/libraryPassageBookmarks';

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

    const notebook = (await native.command(notebookPath, undefined, 200, 'GET')) as PassageNotebook;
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
    const empty = { ...notebook, sourceAccountId: recipientAccountId, rows: [] };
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
      ...empty,
      rows: [{ ...source, sourceBookmarkId: expect.any(String) }],
    });
    const localId = recipientNotebook.rows[0].sourceBookmarkId;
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
    expect(await native.command(notebookPath, undefined, 200, 'GET')).toEqual(notebook);
  } finally {
    await f.close();
  }
}, 180_000);
