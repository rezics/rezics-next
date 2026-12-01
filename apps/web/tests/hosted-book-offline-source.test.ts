import { expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { DocumentBody } from '@rezics/editor/reader';
import { BOOK_ANCESTOR_LIMIT, BOOK_CONTENTS_LIMIT, createBookReader, type BookReadRequest } from '@rezics/reader';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createOfflineHostedBookSource, type OfflineHostedBookManifest } from '../src/books/reader/offline-source';

const id = (index: number) => `01800000-0000-7000-8000-${String(index).padStart(12, '0')}`;
const originalFixtureText = 'A paper lantern waits for the first boat beyond the headland.';

/** Original test text deliberately marked CC0. This record exercises the receiver, not native rights issuance. */
async function fixture(
  snapshot = fromPlainText(originalFixtureText),
  bytes = new TextEncoder().encode(serializeDocument(snapshot)),
): Promise<OfflineHostedBookManifest> {
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return {
    version: 1,
    permission: 'retain-offline',
    locale: 'en',
    publicationTitle: 'Headland',
    resolution: {
      kind: 'publication',
      catalogueId: id(1),
      revisionId: id(2),
      sourceRevisionId: id(3),
      selectedLanguage: 'en',
      occurrence: {
        kind: 'chapter',
        availability: 'available',
        occurrenceId: id(4),
        parentId: id(5),
        position: 0,
        title: 'The first boat',
        selectedLanguage: 'en',
        target: { threadId: id(6), postId: id(7), revisionId: id(8), sha256 },
      },
      document: {
        encoding: 'base64',
        canonicalBytes: btoa(String.fromCharCode(...bytes)),
        authorId: id(9),
        sha256,
        licence: 'CC0-1.0',
      },
    },
  };
}

test('a downloaded chapter opens through the same reader with only its exact address and retires on deletion', async () => {
  const download = await createOfflineHostedBookSource(await fixture());
  if (!download) throw new Error('Expected an admitted offline fixture');
  const { address, locale, source } = download;
  const request: BookReadRequest = {
    address,
    locale,
    limit: BOOK_CONTENTS_LIMIT,
    ancestorLimit: BOOK_ANCESTOR_LIMIT,
  };
  const signal = new AbortController().signal;
  const wrong = [
    { ...address, publication: { ...address.publication, id: id(10) } },
    { ...address, publication: { ...address.publication, releaseRevisionId: id(10) } },
    { ...address, publication: { ...address.publication, structureRevisionId: id(10) } },
    { ...address, selection: { ...address.selection, occurrenceId: id(10) } },
    { ...address, selection: { ...address.selection, bodyLanguage: 'fr' } },
    { ...address, selection: { ...address.selection, body: { ...address.selection.body, postId: id(10) } } },
    { ...address, selection: { ...address.selection, body: { ...address.selection.body, revisionId: id(10) } } },
    { ...address, selection: { ...address.selection, body: { ...address.selection.body, sha256: 'a'.repeat(64) } } },
    {
      kind: 'contents' as const,
      publication: address.publication,
      selection: null,
      parentOccurrenceId: null,
      cursor: null,
    },
  ];
  for (const other of wrong)
    expect(await source.read({ ...request, address: other }, signal)).toEqual({ state: 'not-found' });
  expect(await source.read({ ...request, locale: 'fr' }, signal)).toEqual({ state: 'not-found' });
  expect(await source.read(request, AbortSignal.abort())).toEqual({ state: 'unavailable' });

  const reader = createBookReader(source, address, locale);
  const opened = Promise.withResolvers<void>();
  const stop = reader.subscribe(() => {
    if (reader.getSnapshot().state !== 'loading') opened.resolve();
  });
  const disconnect = reader.connect();
  try {
    await opened.promise;
    const page = reader.getSnapshot().page;
    if (page?.kind !== 'chapter') throw new Error('Expected the downloaded chapter');
    expect(renderToStaticMarkup(createElement(DocumentBody, page.body))).toContain(originalFixtureText);
    expect(page.previous.state).toBe('unavailable');
    expect(page.next.state).toBe('unavailable');
    expect(page.ancestors).toEqual([]);
    const initial = source.getSnapshot();
    download.retire();
    expect(source.getSnapshot()).not.toBe(initial);
    expect(source.getSnapshot().state).toBe('unavailable');
    expect(reader.getSnapshot().page).toBeNull();
    expect(await source.read(request, signal)).toEqual({ state: 'unavailable' });
  } finally {
    stop();
    disconnect();
  }
});

test('ordinary reads, unsupported rights, wrong language and changed or invalid bytes are not offline downloads', async () => {
  const record = await fixture();
  const bad = [
    record.resolution,
    { ...record, permission: undefined },
    { ...record, extra: 'unrecognized' },
    { ...record, resolution: { ...record.resolution, selectedLanguage: 'fr' } },
    {
      ...record,
      resolution: { ...record.resolution, document: { ...record.resolution.document, licence: 'CC-BY-4.0' } },
    },
    {
      ...record,
      resolution: {
        ...record.resolution,
        document: { ...record.resolution.document, canonicalBytes: btoa('changed') },
      },
    },
    await fixture(undefined, new TextEncoder().encode('{"profile":"text","doc":null}')),
    await fixture(fromPlainText(originalFixtureText, 'blocks')),
  ];
  for (const other of bad) expect(await createOfflineHostedBookSource(other)).toBeNull();
});
