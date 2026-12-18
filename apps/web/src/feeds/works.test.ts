import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { FeedDefinition, FeedSource } from './model';
import { acceptsWork, readWorkEntries } from './works';

const id = (n: number) => `01934567-0000-7000-8000-${String(n).padStart(12, '0')}`;
const signal = new AbortController().signal;
const source = {
  id: id(1),
  type: 'schema:Book',
  kind: 'subject',
  title: 'The crossing',
  href: '/en/books',
} satisfies FeedSource;
const feed: FeedDefinition = {
  id: 'books',
  title: 'Books',
  sources: ['books'],
  events: ['releases', 'updates'],
  pinned: false,
};
const publishedAt = '2024-07-18T02:04:00.012345Z';
const publication = 'schema:datePublished';
const edition = 'schema:exampleOfWork';
const date = (day: string, precision = 11) => ({
  time: `+${day}T00:00:00Z`,
  precision,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});
const fact = (property: string, content: unknown) => ({
  id: id(20),
  property: { id: property },
  rank: 'normal',
  value: { type: 'value', content },
  qualifiers: [],
});
function link(n: number, type: string, property: string, day?: string) {
  return {
    subject: id(n),
    property,
    statement: id(20),
    assertion: fact(property, source.id),
    date: day,
    summary: { id: id(n), type, label: { value: 'Volume ' + n } },
  };
}
const page = (...links: unknown[]) => ({ links, freshness: { caught_up: true } });
function kernel(read: (url: URL, request: Request) => unknown) {
  return createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const result = read(new URL(request.url), request);
      return result instanceof Response ? result : Response.json(result);
    }) as typeof fetch,
  });
}

test('an edition and its latest chapter retain different clocks and open the exact disclosed selections', async () => {
  const client = kernel((url) => {
    if (url.pathname.endsWith('/links'))
      return page(link(2, 'bf:Instance', edition, '2024-06-03'), link(3, 'bf:Instance', edition, '2024-09'));
    if (url.pathname.endsWith('/hostedCatalogues')) {
      expect(url.searchParams.get('includeLatestChapter')).toBe('1');
      const subjectId = url.pathname.split('/')[3];
      return {
        subjectId,
        items:
          subjectId === id(2)
            ? [
                {
                  catalogueId: id(4),
                  revisionId: id(5),
                  kind: 'publication',
                  threadId: null,
                  latestChapter: {
                    title: 'The return',
                    releasedAt: publishedAt,
                    language: 'ja',
                    occurrenceId: id(6),
                    body: { documentId: id(7), revisionId: id(8), sha256: 'a'.repeat(64) },
                  },
                },
              ]
            : [],
      };
    }
    return {
      subject: {
        id: source.id,
        type: source.type,
        labels: { en: source.title },
        updatedAt: publishedAt,
        statements: { [publication]: [fact(publication, date('2023-00-00', 9))] },
      },
    };
  });
  const entries = await readWorkEntries(client, source, feed, 'ja', signal);
  expect(entries.map(({ event, title, at }) => [event, title, at])).toEqual([
    ['updates', 'The return', publishedAt],
    ['releases', 'Volume 2', '2024-06-03'],
  ]);
  const href = new URL(entries[0]!.href, 'https://web.test');
  expect(href.pathname).toBe(`/ja/books/${id(4)}/read`);
  expect(Object.fromEntries(href.searchParams)).toEqual({
    view: 'chapter',
    subject: id(2),
    release: id(5),
    occurrence: id(6),
    bodyLanguage: 'ja',
    bodyDocument: id(7),
    bodyRevision: id(8),
    bodySha256: 'a'.repeat(64),
  });
  expect(entries[1]?.href).toBe(`/ja/subjects/${id(2)}/volume-2`);
});

test('an unavailable edition list keeps a readable chapter associated with the work itself', async () => {
  const client = kernel((url) => {
    if (url.pathname.endsWith('/links')) return new Response(null, { status: 503 });
    if (url.pathname.endsWith('/hostedCatalogues'))
      return {
        subjectId: source.id,
        items: [
          {
            catalogueId: id(4),
            revisionId: id(5),
            kind: 'publication',
            threadId: id(9),
            latestChapter: {
              title: 'Across the water',
              releasedAt: publishedAt,
              language: null,
              occurrenceId: id(6),
              body: { postId: id(7), revisionId: id(8), sha256: 'b'.repeat(64) },
            },
          },
        ],
      };
    return { subject: { id: source.id, type: source.type, labels: { en: source.title }, statements: {} } };
  });
  let partial = false;
  const entries = await readWorkEntries(client, source, { ...feed, events: ['updates'] }, 'en', signal, () => {
    partial = true;
  });
  expect(partial).toBe(true);
  expect(entries).toHaveLength(1);
  expect(entries[0]!.href).toContain('bodyPost=' + id(7));
});

test('game updates include replacements and add-ons, excluding original versions and future dates', async () => {
  const game = { ...source, type: 'wd:Q689445' };
  const games: FeedDefinition = { ...feed, sources: ['games'], events: ['updates'] };
  expect(acceptsWork(source, games)).toBe(false);
  const client = kernel((url) => {
    if (url.pathname.endsWith('/links'))
      return url.searchParams.get('property') === edition
        ? page(link(2, 'wd:Q20631656', edition), link(3, 'wd:Q20631656', edition), link(4, 'wd:Q20631656', edition))
        : page(link(5, 'wd:Q209163', 'wdt:P8646'));
    const target = url.pathname.split('/').at(-1);
    if (target === source.id) return { subject: { ...game, labels: { en: game.title }, statements: {} } };
    if (target === id(5))
      return {
        subject: {
          id: target,
          type: 'wd:Q209163',
          labels: { en: 'Expansion' },
          statements: {
            'wdt:P8646': [fact('wdt:P8646', source.id)],
            [publication]: [fact(publication, date('2024-11-23'))],
          },
        },
      };
    return {
      subject: {
        id: target,
        type: 'wd:Q20631656',
        labels: { en: 'Update' },
        statements: {
          [edition]: [fact(edition, source.id)],
          [publication]: [fact(publication, date(target === id(4) ? '2999-02-28' : '2025-02-28'))],
          ...(target === id(2) ? {} : { 'rezics:releaseSupersedes': [fact('rezics:releaseSupersedes', id(2))] }),
        },
      },
    };
  });
  const entries = await readWorkEntries(client, game, games, 'en', signal);
  expect(entries.map(({ event, href }) => [event, href])).toEqual([
    ['updates', `/en/subjects/${id(3)}/update`],
    ['updates', `/en/subjects/${id(5)}/expansion`],
  ]);
});

test('an author can publish a Hosted book and separately have a current catalogue credit', async () => {
  const author = { ...source, type: 'schema:Person', accountId: id(5) };
  const client = kernel((url, request) => {
    if (url.pathname.endsWith('/links'))
      return page(link(2, 'schema:Book', 'schema:author'), link(3, 'schema:Book', 'schema:author'));
    if (url.pathname.endsWith('/threads')) {
      const fields = { visibility: 'published', availability: 'available', authorId: author.accountId };
      return { threads: [{ ...fields, kind: 'discussion', firstPost: { ...fields, id: id(6) } }] };
    }
    if (url.pathname.endsWith(`/hostedCatalogues/${id(6)}`)) {
      expect(request.headers.get('rezics-release-author')).toBe(author.accountId);
      return Response.json(
        { catalogueId: id(6), revisionId: id(7), kind: 'publication', title: 'New book' },
        { headers: { 'rezics-release-published-at': publishedAt } },
      );
    }
    const target = url.pathname.split('/').at(-1);
    return {
      subject: {
        id: target,
        type: 'schema:Book',
        labels: { en: 'First book' },
        statements: {
          'schema:author': [fact('schema:author', target === id(2) ? author.id : id(4))],
          [publication]: [fact(publication, date('2022-06-14'))],
        },
      },
    };
  });
  const result = await readWorkEntries(
    client,
    author,
    { ...feed, sources: ['authors'], events: ['releases'] },
    'en',
    signal,
  );
  expect(result.map(({ title, href }) => [title, href])).toEqual([
    ['New book', `/en/books/${id(6)}/read?release=${id(7)}&view=contents`],
    ['First book', `/en/subjects/${id(2)}/first-book`],
  ]);
});
