import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { ChapterQuery } from '@rezics/client/chapter-discovery';
import { parseCanonicalChapterHref } from '../src/books/reader/address';
import { findReaderChapter } from '../src/books/reader/chapter-record';
import { nativeBookSelection } from '../src/books/reader/languages';
import { bookPublicationFromNative } from '../src/books/reader/native-mapper';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { chamberChapterHref, chamberEdition } from '../src/kernel/fake/book-catalogue-stress';
import { releaseStoryChapter } from '../src/kernel/fake/hosted-book-release-story';
import {
  classicBook,
  classicChapterRows,
  classicSummary,
  longSerial,
  prepareLongSerial,
  redChamberChapterId,
} from '../src/kernel/fixtures/classic-books';

test('the 21st hosted item and the third tie both reach printed chapter 100 through sparse preparation', async () => {
  const subjectId = classicBook('dream-of-the-red-chamber').id;
  const id = redChamberChapterId(100);
  const { selection } = parseCanonicalChapterHref((await chamberChapterHref(id, 'en'))!)!;
  const publication = bookPublicationFromNative(chamberEdition)!;
  const address = { kind: 'chapter', selection, publication } as const;
  const signal = new AbortController().signal;
  const recorded = createStoryRecordedKernelFetch();
  const seeks: string[] = [];
  const oldId = redChamberChapterId(91);
  let missedOrigin = false;
  let withdrawn = false;
  const client = createKernelClient('https://kernel.invalid', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname === '/v1/subjects/' + oldId) {
        missedOrigin = true;
        return Response.json({ code: 'not_found' }, { status: 404 });
      }
      if (url.pathname.endsWith('/relations')) {
        const position = url.searchParams.get('position')!;
        seeks.push(position);
        if (position === '100') {
          const relations = classicChapterRows(subjectId, false)
            .slice(97, 100)
            .map(({ row, chapter }) => ({
              target: chapter.id,
              summary: classicSummary(chapter.id),
              statement: {
                ...row,
                qualifiers: row.qualifiers.map((q) =>
                  q.property.id === 'schema:position' ? { ...q, value: { type: 'value', content: '100' } } : q,
                ),
              },
            }));
          return Response.json({ relations, next: null });
        }
      }
      if (!url.pathname.endsWith('/chapters:search')) return recorded(request);
      const { cursor, ...query } = (await request.json()) as ChapterQuery;
      expect(query.scope).toEqual({
        kind: 'hosted',
        catalogueId: publication.id,
        revisionId: publication.releaseRevisionId,
        sourceRevisionId: publication.structureRevisionId,
      });
      expect(query.exactReading).toEqual({ occurrenceId: selection.occurrenceId, ...nativeBookSelection(selection) });
      if (!cursor) return Response.json({ preparing: true, next: 'checking' }, { status: 202 });
      if (cursor === 'stalled') return Response.json({ preparing: true, next: cursor }, { status: 202 });
      if (cursor === 'checking') return Response.json({ items: [], labels: [], basis: 'recordedFacts', next: 'last' });
      if (cursor === 'expired') return Response.json({ code: 'invalid_request' }, { status: 400 });
      expect(cursor).toBe('last');
      if (withdrawn) return Response.json({ items: [], labels: [], basis: 'recordedFacts', next: null });
      return recorded(url, { method: 'POST', headers: request.headers, body: JSON.stringify(query) });
    },
  });
  const read = (chapter: number, cursor?: string) => {
    const workReturn = chapter === 21 ? '/en/subjects/' + oldId + '/chapter-91#chapter-record' : null;
    return findReaderChapter(
      client,
      { address, subjectId, chapter, workReturn, locale: 'en', ...(cursor && { cursor }) },
      signal,
    );
  };
  for (const chapter of [21, 100]) {
    expect(await read(chapter)).toEqual({ state: 'preparing', next: 'checking' });
    expect(await read(chapter, 'checking')).toEqual({ state: 'preparing', next: 'last' });
    const result = await read(chapter, 'last');
    if (result.state !== 'ready') throw new Error('Missing exact chapter');
    const comments = new URL(result.commentsHref, 'https://rezics.invalid');
    expect(comments.pathname.split('/')[3]).toBe(id);
    expect(comments.pathname.endsWith('/discussion')).toBe(true);
    const via = new URL(comments.searchParams.get('via')!, comments);
    expect(via.searchParams.get('focus')?.endsWith(':' + id + ':100')).toBe(true);
  }
  withdrawn = true;
  expect(missedOrigin).toBe(true);
  expect(await read(21, 'last')).toEqual({ state: 'unlinked' });
  expect(await read(21, 'stalled')).toEqual({ state: 'unavailable' });
  expect(await read(21, 'expired')).toEqual({ state: 'unavailable', restart: true });
  expect(seeks).toEqual(['21', '100']);
});

test('a reprinted chapter opens the Subject and discussion with the placement that cites this revision', async () => {
  prepareLongSerial();
  const client = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
  const signal = new AbortController().signal;
  const { address } = await releaseStoryChapter('current');
  const input = { address, locale: 'en', subjectId: longSerial.revised, chapter: 6, workReturn: null } as const;
  const record = await findReaderChapter(client, input, signal);
  if (record.state !== 'ready') throw new Error('Expected the expanded edition’s reading');
  const overview = new URL(record.href, 'https://rezics.invalid');
  const discussion = new URL(record.commentsHref, overview);
  expect(overview.pathname.split('/')[3]).toBe(longSerial.chapter(2003));
  expect(discussion.pathname).toBe(overview.pathname + '/discussion');
  expect(discussion.search).toBe(overview.search);
  const via = new URL(overview.searchParams.get('via')!, overview);
  expect(via.pathname.split('/')[3]).toBe(longSerial.revised);
  expect(via.searchParams.get('focus')).toBe(
    ['chapter', longSerial.membership(2016), longSerial.chapter(2003), 6].join(':'),
  );

  const fromChapter = { ...input, subjectId: null, chapter: null, workReturn: record.href + '#chapter-record' };
  expect(await findReaderChapter(client, fromChapter, signal)).toEqual(record);

  const differentText = {
    ...address,
    selection: { ...address.selection, body: { ...address.selection.body, sha256: '0'.repeat(64) } },
  };
  const directReturn = { ...fromChapter, workReturn: overview.pathname + '#chapter-record' };
  expect(await findReaderChapter(client, { ...directReturn, address: differentText }, signal)).toEqual({
    state: 'unlinked',
  });

  // The opening reprints this same Subject but has no accepted binding to this text.
  via.searchParams.set('focus', ['chapter', longSerial.membership(2010), longSerial.chapter(2003), 1].join(':'));
  overview.searchParams.set('via', via.pathname + via.search + via.hash);
  const wrongReturn = overview.pathname + overview.search + '#chapter-record';
  expect(await findReaderChapter(client, { ...fromChapter, workReturn: wrongReturn }, signal)).toEqual({
    state: 'unlinked',
  });

  // Once the opening placement itself disappears, it can no longer disambiguate a later visit.
  const recorded = createStoryRecordedKernelFetch();
  const retired = createKernelClient('https://kernel.invalid', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const response = await recorded(request);
      if (!new URL(request.url).pathname.endsWith('/links')) return response;
      const page = (await response.json()) as { links: { statement: string }[] };
      return Response.json({
        ...page,
        links: page.links.filter((row) => row.statement !== longSerial.membership(2010)),
      });
    },
  });
  expect(await findReaderChapter(retired, { ...input, workReturn: wrongReturn }, signal)).toEqual(record);
});
