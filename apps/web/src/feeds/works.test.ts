import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { comparisonProperties } from '../features/catalogue/work-release-cards';
import { StaleCursorError } from '../library/read-result';
import type { FeedDefinition, FeedSource } from './model';
import { readFeedPage } from './read';
import { address } from './reading';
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
const format = 'wdt:P437';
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
const relation = (n: number, property: string, target: string) => ({
  ...fact(property, target),
  id: id(n),
  property: { id: property, data_type: 'wikibase-item' },
  references: [],
  rezics: { release: 'release', revision: 1 },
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
const page = (...links: unknown[]) => ({ links, next: null, freshness: { caught_up: true } });
function kernel(read: (url: URL, request: Request) => unknown) {
  return createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const result = read(new URL(request.url), request);
      return result instanceof Response ? result : Response.json(result);
    }) as typeof fetch,
  });
}

test('a book and its same-day namesake editions keep their own links and disclosed format', async () => {
  const day = '2024-06-03';
  const summary = (n: number, type: string, value: string) => ({
    id: id(n),
    type,
    types: [type],
    creativeWork: type === 'bf:Instance',
    label: { language: 'en', value },
    cover: null,
  });
  const rows = [2, 3].map((n) => ({
    ...link(n, 'bf:Instance', edition, day),
    summary: summary(n, 'bf:Instance', source.title),
    assertion: relation(20, edition, source.id),
  }));
  const second = rows[1]!;
  const card = {
    subject: second.subject,
    type: second.summary.type,
    summary: second.summary,
    membership: second.assertion,
    related: {},
    fields: {
      ...Object.fromEntries(Object.keys(comparisonProperties).map((key) => [key, { state: 'missing' }])),
      [format]: {
        state: 'available',
        statements: [relation(21, format, id(10))],
        related: { [id(10)]: summary(10, 'skos:Concept', 'Hardcover') },
      },
    },
  };
  const client = kernel((url) => {
    if (url.pathname.endsWith('/links'))
      return { ...page(...rows), workReleaseCards: { state: 'available', cards: [card] } };
    expect(url.pathname).toBe('/v1/subjects/' + source.id);
    return {
      subject: {
        id: source.id,
        type: source.type,
        labels: { en: source.title },
        statements: { [publication]: [fact(publication, date(day))] },
      },
    };
  });
  const { entries } = await readWorkEntries(client, source, { ...feed, events: ['releases'] }, 'en', signal);
  expect(entries.map(({ href, bookRelease }) => [href, bookRelease])).toEqual([
    [`/en/subjects/${id(1)}/the-crossing`, { kind: 'book' }],
    [`/en/subjects/${id(2)}/the-crossing`, { kind: 'edition' }],
    [`/en/subjects/${id(3)}/the-crossing`, { kind: 'edition', format: 'Hardcover' }],
  ]);
});

test('a direct edition needs one unambiguous format with a readable label', async () => {
  async function read(formats: number[], type = 'bf:Instance') {
    const target = { ...source, type, types: ['bf:Instance'] };
    const client = kernel(() => ({
      subject: {
        id: target.id,
        type: target.type,
        labels: { en: 'The crossing · Hardcover' },
        statements: {
          [publication]: [fact(publication, date('2024-06-03'))],
          [format]: formats.map((n) => relation(30 + n, format, id(n))),
        },
      },
      related: {
        [id(10)]: { labels: { en: 'Paperback' } },
        [id(11)]: { labels: { en: 'Ebook' } },
        [id(13)]: { labels: { en: 'Ebook' }, redirect: id(11) },
      },
    }));
    const { entries } = await readWorkEntries(client, target, { ...feed, events: ['releases'] }, 'en', signal);
    expect(entries).toHaveLength(1);
    return entries[0]!.bookRelease;
  }
  expect(await read([10])).toEqual({ kind: 'edition', format: 'Paperback' });
  expect(await read([10, 11])).toEqual({ kind: 'edition' });
  expect(await read([12])).toEqual({ kind: 'edition' });
  expect(await read([13])).toEqual({ kind: 'edition' });
  expect(await read([10], 'custom:Publication')).toBeUndefined();
});

test('an edition and its latest chapter retain different clocks and open the exact disclosed selections', async () => {
  const client = kernel((url) => {
    if (url.pathname.endsWith('/links'))
      return page(link(2, 'bf:Instance', edition, '2024-06-03'), link(3, 'bf:Instance', edition, '2024-09'));
    if (url.pathname.endsWith('/hostedCatalogues')) {
      expect(url.searchParams.get('includeLatestChapter')).toBe('1');
      expect(url.searchParams.get('includeTitle')).toBe('1');
      const subjectId = url.pathname.split('/')[3];
      return {
        subjectId,
        nextCursor: null,
        items:
          subjectId === id(2)
            ? [
                {
                  catalogueId: id(4),
                  revisionId: id(5),
                  kind: 'publication',
                  title: 'The crossing · Japanese edition',
                  sourceRevisionId: id(10),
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
  const { entries } = await readWorkEntries(client, source, feed, 'ja', signal);
  expect(entries.map(({ event, title, at }) => [event, title, at])).toEqual([
    ['updates', 'The return', publishedAt],
    ['releases', 'Volume 2', '2024-06-03'],
  ]);
  expect(entries[0]!.chapter).toEqual({
    language: 'ja',
    publication: 'The crossing · Japanese edition',
    book: 'Volume 2',
  });
  expect(entries[0]!.bookRelease).toBeUndefined();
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
        nextCursor: null,
        items: [
          {
            catalogueId: id(4),
            revisionId: id(5),
            kind: 'publication',
            sourceRevisionId: id(10),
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
  const { entries } = await readWorkEntries(client, source, { ...feed, events: ['updates'] }, 'en', signal, () => {
    partial = true;
  });
  expect(partial).toBe(true);
  expect(entries).toHaveLength(1);
  expect(entries[0]!.href).toContain('bodyPost=' + id(7));
});

test('a selected book reaches a later edition and its sparse publication page only while both remain selected', async () => {
  const selected: FeedDefinition = {
    ...feed,
    collectionId: id(80),
    collectionSources: ['books'],
    events: ['updates'],
  };
  let member = true;
  let linked = true;
  let interrupted = true;
  const catalogues: string[] = [];
  const client = kernel((url) => {
    const cursor = url.searchParams.get('cursor');
    if (url.pathname === '/v1/collections/' + selected.collectionId + '/members')
      return {
        members: member ? [{ subjectId: source.id, subject: { ...source, label: source.title } }] : [],
        next: 'other-members',
      };
    if (url.pathname === '/v1/subjects/' + source.id)
      return { subject: { id: source.id, type: source.type, statements: {}, labels: { en: source.title } } };
    if (url.pathname.endsWith('/links')) {
      expect(url.searchParams.get('limit')).toBe('2');
      const row = (n: number) => link(n, 'bf:Instance', edition);
      if (!cursor) return { ...page(row(2), row(3)), next: 'more-editions' };
      expect(cursor).toBe('more-editions');
      return linked ? page(row(4)) : page();
    }
    if (!url.pathname.endsWith('/hostedCatalogues')) throw new Error('Unexpected source');
    const subjectId = url.pathname.split('/')[3]!;
    catalogues.push(subjectId);
    if (!cursor) return { subjectId, items: [], nextCursor: subjectId === id(4) ? 'more-books' : null };
    expect(cursor).toBe('more-books');
    if (interrupted) return new Response(null, { status: 503 });
    return {
      subjectId,
      items: [
        {
          catalogueId: id(10),
          revisionId: id(11),
          sourceRevisionId: id(12),
          threadId: null,
          kind: 'publication',
          latestChapter: {
            title: 'Under the bridge',
            language: 'zh-Hant',
            occurrenceId: id(13),
            releasedAt: publishedAt,
            body: { documentId: id(14), revisionId: id(15), sha256: 'c'.repeat(64) },
          },
        },
      ],
      nextCursor: null,
    };
  });
  const reader = { client, publicClient: client, signal, authorization: 'Bearer viewer', locale: 'en' };
  const first = await readFeedPage(reader, selected, {}, false);
  expect(catalogues).toEqual([source.id, id(2), id(3)]);
  const second = await readFeedPage(reader, selected, JSON.parse(address(first.next)!), false);
  expect(second.entries).toEqual([]);
  expect(catalogues.slice(3)).toEqual([id(4)]);
  // This frontier may survive a document reload. An address must not disclose a collection member or edition.
  const position = address(second.next)!;
  expect(position).not.toContain(source.id);
  expect(position).not.toContain(id(4));
  const retry = () => readFeedPage(reader, selected, JSON.parse(position), false);
  await expect(retry()).rejects.toThrow('Book updates unavailable');
  interrupted = false;
  const result = await retry();
  expect(result.entries.map(({ title, source }) => [title, source.id, source.via])).toEqual([
    ['Under the bridge', id(1), ['collection']],
  ]);
  expect(result.entries[0]!.href).toContain('subject=' + id(4));
  expect(result.entries[0]!.href).toContain('bodyLanguage=zh-Hant');
  expect(result.next).toEqual({ members: 'other-members' });
  linked = false;
  await expect(retry()).rejects.toBeInstanceOf(StaleCursorError);
  linked = true;
  member = false;
  await expect(retry()).rejects.toBeInstanceOf(StaleCursorError);
  expect(catalogues.slice(4)).toEqual([id(4), id(4)]);
});

test('game updates include replacements and add-ons, excluding original versions and future dates', async () => {
  const game = { ...source, type: 'schema:VideoGame' };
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
  const { entries } = await readWorkEntries(client, game, games, 'en', signal);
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
  const { entries: result } = await readWorkEntries(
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

test('studio credits combine with book authorship independently of the same organization’s channel', async () => {
  const studio = { ...source, type: 'schema:Organization' };
  const publisher = 'schema:publisher';
  const developer = 'wdt:P178';
  const author = 'schema:author';
  const reads: string[] = [];
  const client = kernel((url) => {
    if (!url.pathname.startsWith('/v1/subjects/')) throw new Error('Unexpected channel read');
    if (url.pathname.endsWith('/links')) {
      const role = url.searchParams.get('property');
      if (role === publisher)
        return page(
          link(7, 'bf:Instance', publisher),
          link(2, 'schema:VideoGame', publisher),
          link(3, 'wd:Q20631656', publisher),
        );
      if (role === developer)
        return page(
          link(2, 'schema:VideoGame', developer),
          link(4, 'wd:Q209163', developer),
          link(5, 'wd:Q20631656', developer),
        );
      if (role === author) return page(link(8, 'schema:VideoGame', author), link(6, 'schema:Book', author));
    }
    const target = url.pathname.split('/').at(-1)!;
    reads.push(target);
    function subject(type: string, title: string, day: string, roles: string[], other: Record<string, unknown> = {}) {
      return {
        subject: {
          id: target,
          type,
          labels: { en: title },
          statements: {
            [publication]: [fact(publication, date(day))],
            ...Object.fromEntries(roles.map((role) => [role, [fact(role, studio.id)]])),
            ...other,
          },
        },
      };
    }
    if (target === id(2)) return subject('schema:VideoGame', 'North quay', '2024-01-01', [publisher, developer]);
    if (target === id(4))
      return subject('wd:Q209163', 'New crossing', '2024-02-01', [developer], {
        'wdt:P8646': [fact('wdt:P8646', id(2))],
      });
    if (target === id(6)) return subject('schema:Book', 'Field notes', '2023-08-03', [author]);
    if (target === id(3) || target === id(5))
      return {
        ...subject('wd:Q20631656', 'Switch edition', '2024-01-16', [target === id(3) ? publisher : developer], {
          [edition]: [fact(edition, id(2))],
        }),
        related: { [id(2)]: { type: target === id(3) ? 'schema:VideoGame' : 'schema:SoftwareApplication' } },
      };
    throw new Error('Unrelated credit');
  });
  const { entries: games } = await readWorkEntries(
    client,
    { ...studio, accountId: id(10) },
    { ...feed, sources: ['studios'] },
    'en',
    signal,
  );
  expect(games.map((row) => [row.event, row.title])).toEqual([
    ['updates', 'New crossing'],
    ['releases', 'Switch edition'],
    ['releases', 'North quay'],
  ]);
  expect(reads.filter((target) => target === id(2))).toHaveLength(1);
  const { entries: both } = await readWorkEntries(
    client,
    studio,
    { ...feed, sources: ['authors', 'studios'] },
    'en',
    signal,
  );
  expect(both.map((row) => row.credits)).toEqual([
    ['developer'],
    ['publisher'],
    ['publisher', 'developer'],
    ['author'],
  ]);
  expect(both.map((row) => row.title)).toEqual(['New crossing', 'Switch edition', 'North quay', 'Field notes']);
  expect(both.map((row) => row.bookRelease)).toEqual([undefined, undefined, undefined, { kind: 'book' }]);
});

test('game updates survive sparse version windows without restarting the add-on or source page', async () => {
  const game = { ...source, type: 'schema:VideoGame' };
  const rule: FeedDefinition = {
    ...feed,
    sources: ['games'],
    collectionId: id(87),
    collectionSources: ['games'],
    events: ['updates'],
  };
  const today = new Date().toISOString().slice(0, 10);
  let addons = 0;
  const client = kernel((url) => {
    if (url.pathname.endsWith('/members'))
      return { members: [{ subjectId: game.id, subject: { ...game, label: game.title } }], next: null };
    if (url.pathname.endsWith('/links')) {
      if (url.searchParams.get('property') !== edition) {
        addons++;
        return page();
      }
      const start = Number(url.searchParams.get('cursor') || '1');
      const rows = [start, start + 1, start + 2].map((n) => link(n + 100, 'wd:Q20631656', edition));
      return { ...page(...rows), next: start < 19 ? String(start + 3) : null };
    }
    const target = url.pathname.split('/').at(-1)!;
    if (target === game.id) return { subject: { ...game, labels: { en: game.title }, statements: {} } };
    return {
      subject: {
        id: target,
        type: 'wd:Q20631656',
        labels: { en: 'Patch' },
        statements: {
          [edition]: [fact(edition, game.id)],
          [publication]: [fact(publication, date([id(106), id(121)].includes(target) ? today : '2999-02-28'))],
          'rezics:releaseSupersedes': [fact('rezics:releaseSupersedes', id(2))],
        },
      },
    };
  });
  const reader = { client, publicClient: client, signal, locale: 'en', authorization: 'test' };
  let cursor: string | undefined;
  const events: string[] = [];
  for (let i = 0; i < 7; i++) {
    const result = await readFeedPage(reader, rule, cursor ? JSON.parse(cursor) : {}, false);
    events.push(...result.entries.map((entry) => entry.id));
    cursor = address(result.next);
  }
  expect(cursor).toBeUndefined();
  expect(addons).toBe(1);
  expect(events).toEqual(['release:' + id(106), 'release:' + id(121)]);
});
