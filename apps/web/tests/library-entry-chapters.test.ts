import { expect, mock, test } from 'bun:test';
import { hostedBookHref } from '../src/books/reader/address';
import { entryChapterTime } from '../src/library/shelf/received-entry-reading/chapter-time';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { disclosedChapters, chaptersSinceEntry } = await import('../src/library/shelf/received-entry-reading/chapter-read');
const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const request = { viewer: id(1), subjectId: id(2), locale: 'en' as const };
const publication = {
  kind: 'publication',
  catalogueId: id(3),
  revisionId: id(4),
  sourceRevisionId: id(5),
  threadId: null,
  title: 'The Harbor Lanterns',
  latestChapter: {
    occurrenceId: id(6),
    title: 'Les lanternes du port',
    language: 'fr',
    releasedAt: '2026-03-02T10:00:00.123457Z',
    body: { documentId: id(7), revisionId: id(8), sha256: 'a'.repeat(64) },
  },
};
const page = { subjectId: request.subjectId, items: [publication], nextCursor: 'later' };

test('an exact release can follow the entry by one microsecond, a truncated point read cannot prove it', () => {
  const response = disclosedChapters(page, request, hostedBookHref);
  if (response.state !== 'loaded') throw new Error('Missing disclosed chapter');
  const since = (date: string) => chaptersSinceEntry(response, entryChapterTime(date)!);
  const [chapter] = since('2026-03-02 11:00:00.123456+01').items;
  expect(chapter!.href).toBe(
    hostedBookHref(id(3), 'en', {
      subject: id(2),
      release: id(4),
      occurrence: id(6),
      bodyLanguage: 'fr',
      bodyDocument: id(7),
      bodyRevision: id(8),
      bodySha256: 'a'.repeat(64),
      view: 'chapter',
    }),
  );
  for (const createdAt of ['2026-03-02T10:00:00.123457Z', '2026-03-02T10:00:00.123Z', '2026-03-03 00:00:00+00'])
    expect(since(createdAt)).toEqual({ state: 'loaded', items: [], nextCursor: 'later' });
  expect(entryChapterTime('2026-02-30 10:00:00+00')).toBeUndefined();
  expect(entryChapterTime('2026-03-02T10:00:00')).toBeUndefined();
});

test('the edition must match even with the same title and a sparse publication page can continue', () => {
  expect(disclosedChapters({ ...page, subjectId: id(9) }, request, hostedBookHref).state).toBe('unavailable');
  expect(
    disclosedChapters({ ...page, items: [{ ...publication, sourceRevisionId: null }] }, request, hostedBookHref),
  ).toEqual({ state: 'loaded', items: [], nextCursor: 'later' });
  expect(disclosedChapters(page, { ...request, cursor: 'later' }, hostedBookHref).state).toBe('stale');
});
