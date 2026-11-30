import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createKernelClient, type KernelClient } from '@rezics/client';
import fixtures from '../src/kernel/fixtures.json';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { createFakeKernelFetch, createStoryRecordedKernelFetch } = await import('../src/kernel/fake.ts');
const { loadRoutePage } = await import('../src/features/pages/route.tsx');
const { HomeCatalogue } = await import('../src/features/pages/home-catalogue');
const { m } = await import('../src/paraglide/messages.js');

test('the Home catalogue consumes the native route template from one page read', async () => {
  const fake = createFakeKernelFetch(fixtures as never);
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
  const { HomeCatalogue: RouteCatalogue } = await import('../src/features/pages/home-catalogue-component');
  await RouteCatalogue.preload?.();
  const html = renderToString(createElement(RouteCatalogue, { result: loaded, locale: 'ja' }));
  expect(html).not.toMatch(/<form/);
  expect(html).not.toMatch(/<input[^>]*name="q"/);
  expect(html).toContain('href="/ja#search"');
  expect(html).toContain('href="/ja/search/list?list=books');
  expect(html).toContain('href="/ja/search/list?list=anime');
  expect(html).toContain('href="/ja/search/list?list=visual-novels');
  expect(html).toContain('href="/ja/search/list?list=recipes');
});

test('the Home catalogue keeps native list headings without adding type subtitles', async () => {
  const fake = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', { fetch: fake });
  const loaded = await loadRoutePage(client, '/', 'ja');
  if (loaded.kind !== 'page') throw new Error('expected the home page');
  const html = renderToString(createElement(HomeCatalogue, { result: loaded, locale: 'ja' }));
  expect([...html.matchAll(/data-slot="type-list"/g)]).toHaveLength(4);
  expect(html).toContain('books-title');
  expect(html).toContain('anime-title');
  expect(html).toContain('visual-novels-title');
  expect(html).toContain('recipes-title');
  expect(html).not.toContain('schema:Book');
  expect(html).not.toContain('schema:Recipe');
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
  expect(unavailableHtml).toContain(m.subject_section_retry());
});

test('the Home route renders its catalogue and feed consumers', async () => {
  const route = await Bun.file(new URL('../src/routes/index.tsx', import.meta.url)).text();
  const entry = await Bun.file(new URL('../src/routes/-home.tsx', import.meta.url)).text();
  const view = await Bun.file(new URL('../src/features/pages/home-route-view.tsx', import.meta.url)).text();
  const component = await Bun.file(new URL('../src/features/pages/home-catalogue-component.ts', import.meta.url)).text();
  expect(route).toContain("import { Home } from './-home'");
  expect(route).toContain('component: Home');
  expect(route).toContain('homePageQuery(');
  expect(entry).toContain("export { Home } from '../features/pages/home-route-view'");
  expect(component).toContain("import('./home-catalogue')");
  expect(view).not.toMatch(/from ['"]\.\/home-catalogue['"]/);
  expect(route).toContain('if (result.catalogue !== undefined) await HomeCatalogue.preload?.()');
  expect(view).toContain('<HomeCatalogue');
  expect(view).toContain('<HomeFeedConsumer');
  expect(view).not.toMatch(/<HomePage\b/);
});
