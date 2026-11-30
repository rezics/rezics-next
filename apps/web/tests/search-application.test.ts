import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import type { Release } from '../src/subject/definitions';
import { createSearchApplication, withSearchFacetPage } from '../src/search/search-application';
import { searchLoaderDeps } from '../src/search/search-params';
import { searchSessionLifetime } from '../src/search/scoped-search-lifetime';

const application = createSearchApplication({
  createClient: () => {
    throw new Error('The query identity and recovery projection do not read Kernel.');
  },
  readRelease: async () => {
    throw new Error('The query identity and recovery projection do not read definitions.');
  },
  requestLanguages: () => ['en'],
});

test('Search shares its query identity and pending/recovery page pair across the adapter and observer', () => {
  const params = searchLoaderDeps({ q: 'Mira', language: ['ja', 'en'] });
  expect(application.queryKey('en', params)).toEqual(['search', 'discovery-v1', searchSessionLifetime('en', params)]);
  expect(application.loadingPage(params)).toMatchObject({ queryState: params, recovery: { status: 'loading' } });
  expect(application.unavailablePage(params)).toMatchObject({
    queryState: params,
    recovery: { status: 'unavailable' },
    selectedFacets: params.facets,
  });
});

test('primary Discovery returns before facet reads and applies labels and authority to its own result', async () => {
  const calls: string[] = [];
  const app = createSearchApplication({
    createClient: () =>
      createKernelClient('http://kernel.test', {
        fetch: (async (input) => {
          calls.push(new URL(String(input)).pathname);
          return Response.json({ ...discoveryExample, applicability: { type: 'all', statement: 'all' } });
        }) as typeof fetch,
      }),
    readRelease: async () => bundledRelease as unknown as Release,
    requestLanguages: () => ['en'],
  });
  const property = 'schema:inLanguage';
  const page = await app.read(
    { locale: 'en', query: 'Mira', facetValues: { [property]: ['ja'] } },
    { signal: new AbortController().signal },
  );
  expect(calls).toEqual(['/v1/subjects:search']);
  expect(page.discovery?.status).toBe('ready');
  expect(page.refinement?.initialRequest).toContainEqual({ property, size: 10 });
  const preparing = withSearchFacetPage(page, { status: 'preparing', code: 'index_not_ready' }, 'en');
  expect(preparing.discovery).toBe(page.discovery);
  expect(preparing.refinement?.initial?.status).toBe('preparing');
  const ready = withSearchFacetPage(
    page,
    {
      status: 'ready',
      page: {
        as_of: discoveryExample.as_of,
        facets: [{ property, values: [{ value: 'ja', labels: { en: 'Japanese' } }], next: null }],
      },
    },
    'en',
  );
  expect(ready.selectedFacetLabels[property]?.ja?.text).toBe('Japanese');
  expect(ready.resourceLanguage?.options).toContainEqual({
    value: 'ja',
    current: true,
    selected: true,
    needsRepair: false,
  });
  const retired = withSearchFacetPage(
    ready,
    { status: 'restart', code: 'search_restart_required', httpStatus: 409 },
    'en',
  );
  expect(retired.recovery?.status).toBe('restart');
  expect(retired.discovery).toBeUndefined();
  expect(retired.refinement).toBeUndefined();
  expect(retired.resourceLanguage).toBeUndefined();
});
