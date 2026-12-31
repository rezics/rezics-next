import { expect, test } from 'bun:test';
import type { KernelClient } from '@rezics/client';
import { chromium } from 'playwright';
import { readExampleWorkerVars } from '../scripts/dev-vars.ts';
import { startDevServer } from './support/dev-server.ts';
import { loadAgentPage } from '../src/features/pages/agent.tsx';
import { loadRoutePage } from '../src/features/pages/route-page-load.ts';
import { loadSubjectPage } from '../src/features/pages/subject-page-load';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { chosenLabels, languageList } from '../src/kernel/fake/languages';
import { searchFacetStoryPaths } from '../src/kernel/fake/search-facets';
import { bookSearchDiscoveryExample } from '../src/kernel/fake/search-discovery';
import subjectPage from '../src/kernel/recorded/subject-page.json';
import typedSearch from '../src/kernel/recorded/search-typed.json';
import { m } from '../src/paraglide/messages.js';

const locales = ['zh-Hans', 'en'] as const;
const expectedLanguages = (locale: (typeof locales)[number]) =>
  locale === 'en' ? ['en'] : ['zh-Hans', 'zh', 'zh-Hant'];
const recordedSubjectId = subjectPage.subject;

// Deliberately omit Chinese so the original Japanese title has priority over English.
const cat = {
  id: '01a1773a-f700-7071-b5ef-2b02f7d0e8c6',
  type: 'schema:Book',
  labels: { en: 'I Am a Cat', ja: '吾輩は猫である' },
};
const summary = {
  id: cat.id,
  type: cat.type,
  types: [cat.type, 'schema:CreativeWork', 'schema:Thing'],
  label: { value: cat.labels.ja, language: 'ja' },
  creativeWork: true,
  cover: null,
};

test('the Home header carries the reader language chain through suggestions, results and selected facets', async () => {
  const recorded = createStoryRecordedKernelFetch();
  const calls: {
    path: string;
    search: URLSearchParams;
    body: Record<string, unknown> | undefined;
    acceptLanguage: string | null;
  }[] = [];
  const called = (path: string) => calls.filter((call) => call.path === path);
  const kernel = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { pathname: path, searchParams: search } = new URL(request.url);
      if (path !== '/v1/feedItems' && path !== '/v1/pages:read' && !path.startsWith('/v1/subjects:'))
        return recorded(request);
      const body = request.method === 'POST' ? ((await request.clone().json()) as Record<string, unknown>) : undefined;
      calls.push({ path, search, body, acceptLanguage: request.headers.get('accept-language') });
      // An unavailable discovery feed makes Home read its public catalogue plan.
      if (path === '/v1/feedItems') return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      if (path === '/v1/subjects:suggest' && search.get('q') === 'cat') {
        const labels = chosenLabels(cat.labels, search.getAll('languages'), 'ja');
        return Response.json({ subjects: [{ ...cat, labels, summary: null }], as_of: typedSearch.as_of });
      }
      if (path === '/v1/subjects:search' && body?.text === 'cat') {
        return Response.json(
          bookSearchDiscoveryExample(
            { subjects: [{ ...cat, summary }], next: null, as_of: typedSearch.as_of },
            languageList(body.languages),
          ),
        );
      }
      return recorded(request);
    },
  });
  let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    server = await startDevServer({
      env: { ...readExampleWorkerVars(), KERNEL_ORIGIN: kernel.url.origin },
      warmUpPaths: [],
    });
    browser = await chromium.launch();
    for (const locale of locales) {
      calls.length = 0;
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
      try {
        const languages = expectedLanguages(locale);
        const accept = locale === 'en' ? 'en' : 'zh-Hans, zh;q=0.9, zh-Hant;q=0.8';
        const titleLanguage = locale === 'en' ? 'en' : 'ja';
        const title = cat.labels[titleLanguage];
        const host = `${server.origin}/${locale}`;
        await page.goto(host, { waitUntil: 'domcontentloaded' });
        await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
        const catalogue = called('/v1/pages:read').find(
          (call) => (call.body?.target as { route?: string })?.route === '/',
        );
        expect(catalogue?.body?.languages).toEqual(languages);
        expect(catalogue?.acceptLanguage).toBe(accept);

        const input = page.getByRole('combobox', { name: m.search_label({}, { locale }), exact: true });
        await input.fill('cat');
        const suggestion = page.getByRole('option').getByText(title, { exact: true });
        expect(await suggestion.getAttribute('lang')).toBe(titleLanguage);
        const suggest = called('/v1/subjects:suggest').find((call) => call.search.get('q') === 'cat')!;
        expect(suggest.search.getAll('languages')).toEqual(languages);
        expect(suggest.acceptLanguage).toBe(accept);
        await input.press('Enter');
        const results = page.locator('[data-search-page] [data-search-results]');
        const hit = results.getByRole('link', { name: title, exact: true });
        expect(await hit.getAttribute('lang')).toBe(titleLanguage);
        expect(await hit.getAttribute('href')).toStartWith(`/${locale}/subjects/${cat.id}/`);
        const search = called('/v1/subjects:search').find((call) => call.body?.text === 'cat')!;
        expect(search.body).toMatchObject({ representation: 'discovery-v1', languages });
        expect(search.acceptLanguage).toBe(accept);

        // The mixed query has no type-count request. A selected Book property does need its current label.
        expect(called('/v1/subjects:facets')).toHaveLength(0);
        await page.goto(host + searchFacetStoryPaths.active, { waitUntil: 'domcontentloaded' });
        const genre = typedSearch.subjects[0]!.facts['schema:genre'][0]!;
        await page
          .locator('[data-filter-option][aria-current="true"], [data-search-constraints] a')
          .filter({ hasText: genre.labels[locale] })
          .waitFor();
        const facets = called('/v1/subjects:facets');
        expect(facets).toHaveLength(1);
        expect(facets[0]!.acceptLanguage).toBe(accept);
        expect(facets[0]!.body?.languages).toEqual(languages);
        expect(facets[0]!.body?.facets).toContainEqual(expect.objectContaining({ property: 'schema:genre' }));
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser?.close();
    await server?.stop();
    kernel.stop(true);
  }
}, 300_000);

test('subject, agent and route page reads carry the requested languages', async () => {
  const calls: Record<string, unknown>[] = [];
  const client = {
    pages: {
      $read: {
        post: async (body: Record<string, unknown>) => {
          calls.push(body);
          return { status: 404 };
        },
      },
    },
  } as unknown as KernelClient;

  for (const locale of locales) {
    calls.length = 0;
    await loadSubjectPage(client, recordedSubjectId, undefined, locale);
    await loadAgentPage(client, 'haruka', undefined, locale);
    await loadRoutePage(client, '/', locale);
    expect(calls.map((call) => call.languages)).toEqual([
      expectedLanguages(locale),
      expectedLanguages(locale),
      expectedLanguages(locale),
    ]);
  }
});
