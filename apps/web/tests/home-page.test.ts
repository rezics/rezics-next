import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { renderedDocument } from './support/rendered-document';
import type { Fixtures } from '../src/kernel/fake';
import fixtures from '../src/kernel/fixtures.json';
import { gameDate, gameId, gameStatement, letterReleases, visualNovel } from '../src/kernel/fixtures/game-showcase';
import { storySubjects, storyVisualNovelGenreId } from '../src/kernel/story-subjects';
import home from '../src/kernel/recorded/home-page-ja.json';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { createStoryRecordedKernelFetch, createFakeKernelFetch } = await import('../src/kernel/fake.ts');
const { loadRoutePage } = await import('../src/features/pages/route-page-load.ts');
const { HomeCatalogue } = await import('../src/features/pages/home-catalogue');
const { m } = await import('../src/paraglide/messages.js');

test('the Home catalogue consumes the native route template from one page read', async () => {
  const fake = createStoryRecordedKernelFetch();
  const calls: string[] = [];
  const counting = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(String(input), init);
    calls.push(`${request.method} ${new URL(request.url).pathname}`);
    return fake(input, init);
  }) as typeof fetch;
  const client = createKernelClient('https://kernel.invalid', { fetch: counting });
  const loaded = await loadRoutePage(client, '/', 'ja');
  expect(calls).toEqual(['POST /v1/pages:read']);
  if (loaded.kind !== 'page') throw new Error('expected the home page');
  expect(loaded.page.template).toEqual({ scope: 'route', key: '/' });
  const html = renderToString(createElement(HomeCatalogue, { result: loaded, locale: 'ja' }));
  expect(html).toContain('href="/ja/search"');
  expect(html).toContain('href="/ja/search/list?list=books');
  expect(html).toContain('href="/ja/search/list?list=visual-novels');
  const book = home.reads.r0.body.subjects[0]!;
  expect(html).toContain(`href="/ja/subjects/${book.id}/`);
  expect(html).toContain(book.labels.ja!);
});

test('fixture Home and standalone Search select classified games even when a different game says visual novel', async () => {
  const source = structuredClone(fixtures) as unknown as Fixtures;
  const plain = {
    ...source.subjects.find(({ type }) => type === 'schema:VideoGame')!,
    id: '01a1773a-f700-7078-8000-000000000009',
    labels: { en: 'A visual novel companion' },
    statements: {},
  };
  source.subjects.push(plain);
  const post = async (request: typeof fetch, path: string, body: unknown) => {
    const response = await request('https://kernel.invalid/v1/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
    return response.json();
  };
  const fake = createFakeKernelFetch(source);
  const page = await post(fake, 'pages:read', { target: { route: '/' } });
  const ids = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();
  const homeIds = ids(page.reads.r2.body.subjects);
  expect(homeIds).not.toContain(plain.id);
  for (const subject of storySubjects)
    if ('genres' in subject && subject.genres.includes(storyVisualNovelGenreId)) expect(homeIds).toContain(subject.id);
  const filter = { saved: 'visual-novel/all' };
  const search = await post(fake, 'subjects:search', { filter, sort: 'name', languages: ['en'] });
  expect(ids(search.subjects)).toEqual(homeIds);
  const unbound = createFakeKernelFetch({
    ...source,
    subjects: source.subjects.filter(({ id }) => id !== storyVisualNovelGenreId),
  });
  const missing = await post(unbound, 'subjects:search', { filter });
  expect(missing.subjects).toEqual([]);
});

test('release discovery follows the linked game and the publication year selected on each release', async () => {
  const source = structuredClone(fixtures) as unknown as Fixtures;
  const plain = { ...visualNovel, id: gameId(8100), statements: {} };
  const edition = (n: number, game: string, year: string) => ({
    ...letterReleases[0]!,
    id: gameId(n),
    statements: {
      'schema:exampleOfWork': [gameStatement('schema:exampleOfWork', game)],
      'schema:datePublished': [gameStatement('schema:datePublished', gameDate(year + '-00-00', 9))],
    },
  });
  const old = edition(8101, visualNovel.id, '1999');
  const recent = edition(8102, visualNovel.id, '2000');
  const unrelated = edition(8103, plain.id, '1998');
  source.subjects.push(plain, visualNovel, old, recent, unrelated);
  const fake = createFakeKernelFetch(source);
  const search = async (saved: string) => {
    const response = await fake('https://kernel.invalid/v1/subjects:search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ filter: { saved }, languages: ['en'] }),
    });
    expect(response.status).toBe(200);
    const page = (await response.json()) as { subjects: { id: string }[] };
    return page.subjects.map(({ id }) => id).sort();
  };
  expect(await search('visual-novel/releases')).toEqual([old.id, recent.id]);
  expect(await search('visual-novel/before-2000')).toEqual([old.id]);
});

test('only an absent page is missing; an inactive publication is preparing', async () => {
  for (const [status, code, expected] of [
    [404, 'not_found', { kind: 'missing' }],
    [503, 'presentation_not_ready', { kind: 'preparing', status: 503, code: 'presentation_not_ready' }],
  ] as const) {
    const answer = (async () =>
      new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
        status,
        headers: { 'content-type': 'application/problem+json' },
      })) as unknown as typeof fetch;
    const client = createKernelClient('https://kernel.invalid', { fetch: answer });
    expect(await loadRoutePage(client, '/')).toEqual(expected);
  }
});

test('Home explains a shared catalogue outage once without merging retry addresses or delays', async () => {
  const failure = { status: 503, body: { code: 'dependency_unavailable' } };
  const reads = {
    r0: { ...failure, headers: { 'retry-after': '7' } },
    r1: failure,
    r2: failure,
    r3: failure,
  };
  const client = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
  const result = await loadRoutePage(client, '/', 'ja');
  if (result.kind !== 'page') throw new Error('expected the home page');
  const books = result.page.reads.r0!;
  result.page.reads = reads;
  const render = () => renderedDocument(renderToString(createElement(HomeCatalogue, { result, locale: 'ja' })));
  const grouped = render();
  expect(grouped.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(grouped.querySelector('button:disabled')?.textContent).toBe(
    m.home_catalogue_retry({ name: '書籍' }, { locale: 'ja' }),
  );
  expect(
    [...grouped.querySelectorAll('a[data-slot="retry"]')].map((link) =>
      new URL(link.getAttribute('href')!, 'https://web.test').searchParams.get('list'),
    ),
  ).toEqual(['anime', 'visual-novels', 'recipes']);
  result.page.reads.r0 = books;
  const mixed = render();
  expect(mixed.body.textContent).toContain(home.reads.r0.body.subjects[0]!.labels.ja!);
  expect(mixed.querySelectorAll('[role="alert"]')).toHaveLength(3);
});

test('Home preserves rejected, missing and unavailable page reads as separate outcomes with deliberate recovery', async () => {
  const response = (status: number, code: string) =>
    createKernelClient('https://kernel.invalid', {
      fetch: (async () =>
        Response.json({ type: 'about:blank', title: code, status, code }, { status })) as typeof fetch,
    });
  const rejected = await loadRoutePage(response(400, 'unsupported_query'), '/');
  const unavailable = await loadRoutePage(response(503, 'dependency_unavailable'), '/');
  expect(rejected).toEqual({ kind: 'rejected', status: 400, code: 'unsupported_query' });
  expect(unavailable).toEqual({ kind: 'unavailable', status: 503, code: 'dependency_unavailable' });
  const network = await loadRoutePage(
    {
      pages: {
        $read: {
          post: async () => {
            throw new TypeError('Failed to fetch');
          },
        },
      },
    } as unknown as KernelClient,
    '/',
  );
  expect(network).toEqual({ kind: 'unavailable', code: 'dependency_unavailable' });

  const rejectedHtml = renderToString(createElement(HomeCatalogue, { result: rejected, locale: 'en' }));
  const unavailableHtml = renderToString(createElement(HomeCatalogue, { result: unavailable, locale: 'en' }));
  expect(rejectedHtml).toContain('data-home-catalogue-state="rejected"');
  expect(rejectedHtml).toContain('data-response-code="unsupported_query"');
  expect(unavailableHtml).toContain('data-home-catalogue-state="unavailable"');
  expect(unavailableHtml).toContain(m.subject_section_failed());
  expect(unavailableHtml).toContain(m.home_catalogue_retry_host());
});
