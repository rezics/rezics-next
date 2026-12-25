import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { bookCoverage, bookCoverageInput } from '../scripts/book-coverage.ts';
import { safeParse } from 'valibot';

const id = (index: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(index).padStart(12, '0');
const work = { id: id(1), type: 'schema:Book', query: 'Island', language: 'en' };
const chapter = { catalogueId: id(2), occurrenceId: id(3), language: 'fr' };

test('coverage separates public metadata from a bounded, still unconfirmed chapter', async () => {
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
  const context = await bookCoverage(client, [work]);
  expect(context.complete).toBe(true);
  expect(context.totals).toMatchObject({ requestedChapters: 0, readableChapters: 0 });
  expect(pages).toBe(0);
  const result = await bookCoverage(client, [{ ...work, chapter }]);
  expect(pages).toBe(4);
  expect(result.complete).toBe(false);
  expect(result.rows[0]).toMatchObject({ current: true, discovery: 'found', reading: 'incomplete' });
  expect(result.totals).toMatchObject({ requestedChapters: 1, readableChapters: 0 });
  expect(safeParse(bookCoverageInput, [work, { ...work, chapter }]).success).toBe(false);
});

test('an exact reader body cannot certify a publication withdrawn during observation', async () => {
  const { releaseStoryChapter } = await import('../src/kernel/fake/hosted-book-release-story.ts');
  const { identity, occurrence, exactDocument, text } = await releaseStoryChapter('current');
  const subject = { id: work.id, type: work.type, labels: { en: 'Island' } };
  const target = {
    ...work,
    chapter: { ...chapter, catalogueId: identity.catalogueId, occurrenceId: occurrence.occurrenceId },
  };
  let linked = true;
  let withdrawOnRead = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      const path = url.pathname;
      if (path.endsWith('/subjects:search'))
        return Response.json({ subjects: [subject], next: null, as_of: '2026-10-10T00:00:00Z' });
      if (path.endsWith('/hostedCatalogues'))
        return Response.json({
          subjectId: work.id,
          items: linked ? [{ ...identity, threadId: null }] : [],
          nextCursor: null,
        });
      if (path.endsWith('/' + identity.catalogueId)) return Response.json(identity);
      if (path.endsWith('/metadata')) return Response.json({ ...identity, occurrence });
      if (path.endsWith('/navigation')) return Response.json({ ...identity, items: [], nextCursor: null });
      if (path.endsWith('/body')) {
        if (withdrawOnRead) linked = false;
        return Response.json({ ...identity, occurrence, selectedLanguage: 'fr', document: exactDocument });
      }
      return Response.json({ subject });
    }) as typeof fetch,
  });
  const report = await bookCoverage(client, [target]);
  expect(report.complete).toBe(true);
  expect(report.totals.readableChapters).toBe(1);
  expect(JSON.stringify(report)).not.toContain(text);
  withdrawOnRead = true;
  const withdrawn = await bookCoverage(client, [target]);
  expect(withdrawn.complete).toBe(false);
  expect(withdrawn.rows[0]?.reading).toBe('unlinked');
  expect(withdrawn.totals.readableChapters).toBe(0);
});
