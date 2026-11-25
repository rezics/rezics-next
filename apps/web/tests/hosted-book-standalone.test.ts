import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { DocumentBody } from '@rezics/editor/reader';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createBookReader } from '../src/books/reader/reader-state';
import type { BookChapterAddress, BookChapterPage, HostedBookSource } from '../src/books/reader/source';

test('a standalone host renders an admitted chapter from memory with the shared document renderer', async () => {
  const publication = { id: 'book', structureRevisionId: 'structure', releaseRevisionId: 'release' };
  const address: BookChapterAddress = {
    kind: 'chapter',
    publication,
    selection: { occurrenceId: 'chapter', body: { postId: 'post', revisionId: 'revision', sha256: 'a'.repeat(64) } },
  };
  const chapter: BookChapterPage = {
    kind: 'chapter',
    address,
    publicationTitle: 'Standalone Book',
    currentStructureRevisionId: publication.structureRevisionId,
    currentReleaseRevisionId: publication.releaseRevisionId,
    title: 'The Lantern',
    ancestors: [],
    language: 'en',
    direction: 'ltr',
    body: { document: fromPlainText('A light by the harbor.') },
    contents: { kind: 'contents', publication, parentOccurrenceId: null, cursor: null, selection: address.selection },
    previous: { state: 'end' },
    next: { state: 'end' },
  };
  const observation = { state: 'current' } as const;
  const requests: unknown[] = [];
  const source: HostedBookSource = {
    getSnapshot: () => observation,
    subscribe: () => () => {},
    async read(request) {
      requests.push(request);
      return { state: 'ready', page: chapter };
    },
  };
  const reader = createBookReader(source, address, 'en');
  const opened = Promise.withResolvers<void>();
  const stop = reader.subscribe(() => {
    if (reader.getSnapshot().state !== 'loading') opened.resolve();
  });
  const disconnect = reader.connect();
  try {
    await opened.promise;
    const page = reader.getSnapshot().page;
    expect(page?.kind).toBe('chapter');
    if (page?.kind !== 'chapter') throw new Error('Expected the admitted chapter');
    expect(renderToStaticMarkup(createElement(DocumentBody, page.body))).toContain('A light by the harbor.');
    expect(requests).toHaveLength(1);
  } finally {
    stop();
    disconnect();
  }
});
