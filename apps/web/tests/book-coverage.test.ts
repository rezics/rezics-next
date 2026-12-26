import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { safeParse } from 'valibot';
import { coverageExample } from '../scripts/book-coverage-example.ts';
import { bookCoverage, bookCoverageInput } from '../scripts/book-coverage.ts';
import { createIllustrativeBookBody } from '../src/books/reader/illustrative-source.ts';
import { releaseStoryChapter } from '../src/kernel/fake/hosted-book-release-story.ts';

const id = (index: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(index).padStart(12, '0');
const work = { id: id(1), type: 'schema:Book', query: 'Island', language: 'en' };
const chapter = { catalogueId: id(2), occurrenceId: id(3), language: 'fr' };

test('a complete print catalogue supplies no evidence about text', async () => {
  const { client, manifest } = await coverageExample();
  const report = await bookCoverage(client, [manifest[0]]);
  expect(report.catalogue.complete).toBe(true);
  expect(report.editions).toMatchObject({ requested: 1, found: 1, foundShare: 1 });
  expect(report.chapters).toEqual({ promised: 0, checked: 0, readable: 0, checkedShare: null, readableShare: null });
  expect(report.complete).toBe(false);
});

test('same-title editions, ISBN membership and verified text have independent denominators', async () => {
  const { client, manifest } = await coverageExample();
  const report = await bookCoverage(client, manifest);
  expect(report.complete).toBe(false);
  expect(report.editions).toEqual({ requested: 3, found: 2, unknown: 1, foundShare: 2 / 3 });
  expect(report.chapters).toEqual({ promised: 4, checked: 2, readable: 1, checkedShare: 2 / 4, readableShare: 1 / 4 });
  expect(report.rows[1]).toMatchObject({
    discovery: 'outside-first-page',
    found: null,
    chapters: [
      { language: 'en', state: 'wrong-language', checked: false },
      { language: 'fr', state: 'readable', checked: true },
    ],
  });
  expect(report.rows[2]).toMatchObject({
    lookup: 'isbn',
    found: true,
    chapters: [
      { stage: 'recheck', state: 'unlinked', checked: true },
      { stage: 'target', state: 'unmapped', checked: false },
    ],
  });
  const serialized = JSON.stringify(report);
  const { text, exactDocument } = await releaseStoryChapter('current');
  for (const privateValue of [text, exactDocument.canonicalBytes, manifest[0]!.query, '9780306406157', 'another-page'])
    expect(serialized).not.toContain(privateValue);

  // The other Edition still has its own association and is also an exact ISBN candidate.
  const selected = { ...manifest[1], query: manifest[2]!.query, chapters: [manifest[2]!.chapters![0]] };
  const stable = await bookCoverage(client, [selected]);
  expect(stable.complete).toBe(true);
  expect(stable.chapters).toMatchObject({ promised: 1, checked: 1, readable: 1 });
});

test('a verified blank chapter cannot satisfy a promise of text', async () => {
  const { identity, occurrence } = await releaseStoryChapter('current');
  const { exact, exactDocument } = await createIllustrativeBookBody(
    fromPlainText('   '),
    occurrence.target.postId,
    id(7),
  );
  const { client, manifest } = await coverageExample({
    identity,
    occurrence: { ...occurrence, target: { ...occurrence.target, ...exact } },
    exactDocument,
  });
  const report = await bookCoverage(client, [manifest[1]]);
  expect(report.rows[0]?.chapters[1]).toMatchObject({ state: 'no-text', checked: true });
  expect(report.chapters.readable).toBe(0);
});

test('unmapped targets and capped association reads stay in the selection', async () => {
  let pages = 0;
  const subject = { id: work.id, type: work.type, labels: { en: 'Island' } };
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.pathname.endsWith('/subjects:search'))
        return Response.json({ subjects: [subject], next: null, as_of: '2026-10-10T00:00:00Z' });
      if (url.pathname.endsWith('/hostedCatalogues')) {
        pages++;
        return Response.json({ subjectId: work.id, items: [], nextCursor: 'more-' + pages });
      }
      return Response.json({ subject });
    }) as typeof fetch,
  });
  const result = await bookCoverage(client, [
    { ...work, chapters: [chapter] },
    { ...work, id: null, type: 'bf:Instance', chapters: ['unmapped'] },
  ]);
  expect(pages).toBe(4);
  expect(result.catalogue).toMatchObject({ selected: 2, current: 1, discovered: 1 });
  expect(result.editions).toEqual({ requested: 1, found: 0, unknown: 1, foundShare: 0 });
  expect(result.chapters).toMatchObject({ promised: 2, checked: 0, readable: 0 });
  expect(result.rows[0]?.chapters[0]).toMatchObject({ stage: 'association', state: 'incomplete' });
  expect(result.rows[1]?.chapters[0]).toMatchObject({ stage: 'target', state: 'unmapped' });
  expect(safeParse(bookCoverageInput, [work, work]).success).toBe(false);
  expect(safeParse(bookCoverageInput, [{ ...work, chapters: [chapter, chapter] }]).success).toBe(false);
});

test('an incomplete ISBN result cannot confirm a match or rule one out', async () => {
  const target = { ...work, type: 'bf:Instance', query: 'ISBN 0-306-40615-2' };
  let complete = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.pathname === '/v1/subjects/isbn')
        return Response.json({ complete, editions: [{ id: target.id, label: 'Island' }] });
      const id = url.pathname.split('/').at(-1);
      return Response.json({ subject: { id, type: target.type, labels: { en: 'Island' } } });
    }) as typeof fetch,
  });
  const requests = [target, { ...target, id: id(4) }];
  const partial = await bookCoverage(client, requests);
  expect(partial.editions).toMatchObject({ found: 0, unknown: 2 });
  expect(partial.rows.map((row) => row.discovery)).toEqual(['incomplete', 'incomplete']);
  complete = true;
  const resolved = await bookCoverage(client, requests);
  expect(resolved.editions).toMatchObject({ found: 1, unknown: 0 });
  expect(resolved.rows.map((row) => row.discovery)).toEqual(['found', 'missing']);
  expect(safeParse(bookCoverageInput, [{ ...target, query: 'ISBN 0-306-40615-3' }]).success).toBe(false);
});
