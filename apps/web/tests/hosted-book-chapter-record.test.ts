import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { findReaderChapter } from '../src/books/reader/chapter-record';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { releaseStoryChapter } from '../src/kernel/fake/hosted-book-release-story';
import { longSerial, prepareLongSerial } from '../src/kernel/fixtures/classic-books';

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
});
