import { expect, test } from 'bun:test';
import { normalizeDocument, serializeDocument } from '@rezics/document';
import { atlasDefinition } from '@rezics/document/atlas';
import { bookAtlasReference, previewBookAtlas, renderBookAtlas } from './atlas';
import { hostedChapterNumber, previousChapterOrder } from './chapter-number';
import { createIllustrativeHostedBook, illustrativeBookIds as ids } from './illustrative-source';
import { decodeHostedBookDocument, readHostedBook } from './native-mapper';

const id = (n: number) => '00000000-0000-7000-8000-' + String(n).padStart(12, '0');
const payload = { id: id(1), revision: 3, sheet: 'quay', marker: 'pier', at: 0, note: 'Find the boat.' };
const attrs = { id: 'map', definition: atlasDefinition, version: '1', fallback: 'Atlas', payload };
const occurrence = { ...attrs, inline: false, context: 'standalone' as const };

test('a released manuscript preserves its exact Atlas reference through canonical body admission', async () => {
  const snapshot = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: { type: 'doc', content: [{ type: 'extensionBlock', attrs }] },
  });
  const bytes = new TextEncoder().encode(serializeDocument(snapshot));
  const sha256 = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const body = { documentId: id(2), revisionId: id(3), sha256 };
  const catalogueId = id(4);
  const occurrenceId = id(5);
  const admitted = await decodeHostedBookDocument(
    {
      kind: 'publication',
      catalogueId,
      revisionId: id(6),
      sourceRevisionId: id(7),
      occurrence: {
        kind: 'chapter',
        occurrenceId,
        parentId: null,
        availability: 'available',
        position: 0,
        title: 'The boat',
        target: { catalogueId, ...body },
      },
      document: {
        encoding: 'base64',
        canonicalBytes: Buffer.from(bytes).toString('base64'),
        sha256,
        authorId: id(8),
        licence: 'CC0',
      },
    },
    { occurrenceId, body },
  );
  const block = admitted?.doc.content?.[0];
  expect(block?.attrs).toEqual(attrs);
  expect(bookAtlasReference({ ...occurrence, payload: block?.attrs?.payload })).toEqual(payload);
});

test('book, interactive and Studio renderers leave inline, unknown and malformed embeds to the document fallback', () => {
  for (const render of [renderBookAtlas, previewBookAtlas]) {
    expect(render(occurrence)).not.toBeNull();
    expect(render({ ...occurrence, inline: true })).toBeNull();
    expect(render({ ...occurrence, definition: 'narrata-choice' })).toBeNull();
    expect(render({ ...occurrence, version: '2' })).toBeNull();
    expect(render({ ...occurrence, payload: { ...payload, revision: 0 } })).toBeNull();
  }
});

test('a nested chapter uses only the rank of its frozen occurrence, never a newer release or sibling position', async () => {
  const book = createIllustrativeHostedBook('moved');
  const { api } = await book.ready;
  const address = await book.chapter(true);
  async function read(previousRelease: string) {
    const result = await readHostedBook(
      {
        ...api,
        async navigate(id, occurrenceId, query) {
          const response = await api.navigate(id, occurrenceId, query);
          if (response.state !== 'ready' || query.direction !== 'previous') return response;
          expect(query.limit).toBe('1');
          expect(query.revisionId).toBe(ids.release);
          return {
            state: 'ready',
            value: { ...response.value, revisionId: previousRelease, originChapter: 73, nextCursor: 'more' },
          };
        },
      },
      { address, locale: 'en', limit: 40, ancestorLimit: 24 },
      'The boat',
      new AbortController().signal,
    );
    if (result.state !== 'ready' || result.page.kind !== 'chapter') throw new Error('Chapter unavailable');
    return hostedChapterNumber(result.page);
  }
  expect(await read(ids.release)).toBe(73);
  expect(await read(ids.currentRelease)).toBeUndefined();
});

test('a withheld slot counts toward rank, an absent or contradictory ordinal does not unlock a spoiler', () => {
  const slots = { items: [{ availability: 'unavailable' }], nextCursor: null };
  expect(previousChapterOrder({ ...slots, originChapter: 2 })).toEqual({ originChapter: 2 });
  expect(previousChapterOrder(slots)).toEqual({});
  expect(previousChapterOrder({ ...slots, originChapter: 88 })).toEqual({});
  expect(previousChapterOrder({ ...slots, nextCursor: 'more', originChapter: 2 })).toEqual({});
  expect(previousChapterOrder({ items: [], nextCursor: null, originChapter: 1 })).toEqual({ originChapter: 1 });
});
