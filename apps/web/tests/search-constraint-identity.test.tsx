import { expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const app = join(import.meta.dir, '..');

test('selected Search identities retain exact operands, local keyboard actions and current authority without label hydration', async () => {
  const directory = join(app, '../../.temp/search-constraint-identity');
  await mkdir(directory, { recursive: true });
  const entry = join(directory, 'entry.tsx');
  await writeFile(
    entry,
    `
    import React, { useState } from ${JSON.stringify(Bun.resolveSync('react', app))};
    import { createRoot } from ${JSON.stringify(Bun.resolveSync('react-dom/client', app))};
    import { QueryClient, QueryClientProvider } from ${JSON.stringify(Bun.resolveSync('@tanstack/react-query', app))};
    import { createMemoryHistory, createRootRoute, createRouter, RouterProvider, useLocation } from ${JSON.stringify(Bun.resolveSync('@tanstack/react-router', app))};
    import { createKernelClient } from ${JSON.stringify(Bun.resolveSync('@rezics/client', app))};
    import { SearchPage } from ${JSON.stringify(join(app, 'src/search/search.tsx'))};
    import { parseSearch, stringifySearch } from ${JSON.stringify(join(app, 'src/router-search.ts'))};
    import { discoverySearchHref, searchLoaderDeps } from ${JSON.stringify(join(app, 'src/search/search-params.ts'))};
    import { discoveryRequest } from ${JSON.stringify(join(app, 'src/search/search-request.ts'))};
    import { readSearchOutcome } from ${JSON.stringify(join(app, 'src/search/search-recovery.ts'))};
    import { conditionMetadata } from ${JSON.stringify(join(app, 'src/search/condition-editor-model.ts'))};
    import release from ${JSON.stringify(join(app, 'src/kernel/recorded/definitions-release.json'))};
    import { m } from ${JSON.stringify(join(app, 'src/paraglide/messages.js'))};
    import { setLocale } from ${JSON.stringify(join(app, 'src/paraglide/runtime.js'))};
    setLocale('en', { reload: false });
    const long = '長い名前 · 긴 이름 · Erinnerungen · mémoires '.repeat(12);
    const initial = searchLoaderDeps({ q: '  Mira | 星  ', type: 'schema:Book', kinds: ['schema:Book', 'account'],
      language: ['ja', 'en'], cursor: 'native+/= opaque',
      'f.schema:genre': ['fixture:genre-a', 'fixture:genre-b'],
      'r.schema:datePublished': JSON.stringify({ gte: 1900 }),
      'r.fixture:amount': JSON.stringify({ gte: -12.5, lte: 99, unit: 'fixture:opaque-unit' }),
      condition: JSON.stringify({ not: { type: { in: ['schema:Movie'] } } }),
      filter: JSON.stringify({ type: { in: ['schema:CreativeWork'] } }) });
    const page = { as_of: '2026-11-02T00:00:00Z', hits: [], next: null, kinds: { next: null, values: [
      { id: 'schema:Book', labels: { en: 'Current kind label' }, icon: 'book' },
      { id: 'account', labels: { en: '   ' }, icon: 'user' },
      { id: 'schema:Person', labels: { en: 'Person' }, icon: 'person' },
      { id: 'schema:Event', labels: { en: 'Event' }, icon: 'calendar' }
    ] } };
    const requests = [];
    const expected = discoveryRequest(initial, ['en']);
    const sdk = createKernelClient('https://kernel.fixture', { headers: { authorization: 'Bearer original-session' }, fetch: async (input, init) => {
      requests.push({ url: String(input), body: JSON.parse(String(init.body)), credential: new Headers(init.headers).get('authorization') });
      return Response.json(page);
    } });
    const first = await readSearchOutcome(expected, body => sdk.subjects.$search.post(body));
    const readVisit = href => searchLoaderDeps(parseSearch(new URL(href,'https://site.test').search));
    const hrefForState = state => discoverySearchHref('en', state);
    const api = { requests, expected, initial, long, mode: undefined, authority: undefined, retire: undefined, finish: undefined, retired: false };
    window.identity = api;
    const route = createRootRoute({ validateSearch: value => value, component: () => {
      const visit = useLocation().publicHref;
      const state = readVisit(visit);
      const [presentation, setPresentation] = useState({ mode: 'missing' });
      const mode = presentation.mode;
      const [outcome, setOutcome] = useState(first);
      api.mode = (value, locale = 'en') => { setLocale(locale, { reload: false }); setOutcome(first); setPresentation({ mode: value }); };
      api.authority = status => setOutcome({ recovery: { status } });
      api.retire = () => {
        const controller = new AbortController();
        const deferred = new Promise(resolve => { api.finish = () => resolve({ status: 200, data: page }); });
        void readSearchOutcome(expected, () => deferred, controller.signal).then(setOutcome, () => { api.retired = true; });
        controller.abort();
        setOutcome({ recovery: { status: 'denied' } });
      };
      const metadata = conditionMetadata(release.release);
      const known = mode === 'known';
      const mixed = mode === 'mixed';
      metadata.properties['schema:datePublished'].labels = { en: 'Publication year' };
      metadata.properties['schema:genre'].labels = known || mixed ? { en: 'Current property label' } : {};
      const facets = mode === 'many' ? { ...state.facets, 'fixture:missing': Array.from({ length: 24 }, (_, index) => 'fixture:' + index + '-' + '長い値'.repeat(32)) } : state.facets;
      return <SearchPage key={visit} standalone hrefForState={hrefForState} query={state.query} cursor={state.cursor} data={{
        ...outcome, queryState: { ...state, facets }, type: state.type, typeLabels: known || mixed ? { en: 'Book' } : {},
        conditionMetadata: known || mixed ? metadata : undefined, condition: state.condition, ranges: state.ranges,
        selectedFacets: facets, selectedFacetLabels: known || mixed ? { 'schema:genre': {
          'fixture:genre-a': { text: long, lang: 'en' },
          ...(known ? { 'fixture:genre-b': { text: 'Mystery', lang: 'en' } } : {})
        } } : {},
        hitTypes: {}, yearProperties: [], typeChoices: [], groups: [], facetsAvailable: true, facetRetry: false,
        facetIndexNotReady: false, staleCursorRestarted: false, sort: 'relevance',
        discovery: outcome.recovery.status === 'ready' ? { status: 'ready', page: { ...page, kinds: { ...page.kinds,
          values: page.kinds.values.map(kind => ({ ...kind, labels: known || mixed ? kind.labels : {} })) } } } : undefined,
        refinement: { key: JSON.stringify(state), properties: [], initial: { status: 'ready', page: { as_of: page.as_of, facets: [
          { property: 'schema:genre', next: null, values: [
            { value: 'fixture:genre-a', labels: known || mixed ? { en: long } : {} },
            { value: 'fixture:genre-b', labels: known ? { en: 'Mystery' } : {} }
          ] }
        ] } } }
      }} />;
    } });
    const router = createRouter({ routeTree: route, parseSearch, stringifySearch,
      history: createMemoryHistory({ initialEntries: [hrefForState(initial)] }) });
    api.current = () => readVisit(router.state.location.publicHref);
    api.labels = () => ({ kind: m.search_constraint_identity_kind_unavailable(), property: m.search_constraint_identity_property_unavailable(),
      value: m.search_constraint_identity_value_unavailable() });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await router.load();
    createRoot(document.getElementById('app')).render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  `,
  );
  const bundle = await Bun.build({
    entrypoints: [entry],
    target: 'browser',
    format: 'esm',
    jsx: { runtime: 'automatic', importSource: join(app, 'node_modules/react') },
    plugins: [
      {
        name: 'request-environment',
        setup(build) {
          build.onResolve({ filter: /^@tanstack\/react-start(?:\/server)?$/ }, () => ({
            path: join(app, '.storybook/react-start.ts'),
          }));
          build.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: 'request-env',
            namespace: 'request-env',
          }));
          build.onLoad({ filter: /.*/, namespace: 'request-env' }, () => ({
            contents: 'export const env = {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  expect(bundle.success, bundle.logs.map(String).join('\n')).toBe(true);
  const browser = await chromium.launch();
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.route('https://site.test/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' }),
      );
      await page.goto('https://site.test/en');
      await page.addScriptTag({ type: 'module', content: await bundle.outputs[0]!.text() });
      const selected = page.locator('[data-search-constraints]');
      await selected.waitFor();
      const links = selected.locator('a');
      const labelsText = async () => (await selected.allTextContents()).join(' ');
      const more = selected.locator('button[data-filter-more]:not([inert])');
      const review = page.locator('[data-search-review-removals]');
      const openRemaining = async () => {
        if (!(await more.isVisible())) return;
        await more.press('Enter');
        await review.waitFor();
        expect(await review.getByRole('link').count()).toBe(await links.count());
      };
      const closeRemaining = async () => {
        if (!(await review.isVisible())) return;
        await page.keyboard.press('Escape');
        await review.waitFor({ state: 'detached' });
      };
      expect(await links.first().isVisible()).toBe(true);
      await openRemaining();
      expect(await links.count()).toBe(11);
      const labels = await page.evaluate(() => (window as any).identity.labels());
      for (const label of Object.values(labels)) expect(await labelsText()).toContain(label as string);
      expect(await labelsText()).toContain('fixture:opaque-unit');
      expect(await labelsText()).not.toMatch(/schema:|fixture:genre|fixture:amount|account/);
      expect(
        new Set(await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))).size,
      ).toBe(11);
      // Every link removes exactly its own selected operand and resets only continuation.
      const initial = await page.evaluate(() => (window as any).identity.initial);
      const operands: [string, string][] = [
        ['type', initial.type],
        ...initial.kinds.map((kind: string) => ['kinds', kind]),
        ...initial.facets['schema:genre'].map((value: string) => ['f.schema:genre', value]),
        ...Object.entries(initial.ranges).map(([property, range]): [string, string] => [
          `r.${property}`,
          JSON.stringify(range),
        ]),
        ...initial.languages.map((tag: string) => ['language', tag]),
        ['condition', JSON.stringify(initial.condition)],
        ['filter', initial.filter],
      ];
      const hrefs = await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')!));
      const keys = [...new Set(operands.map(([key]) => key))];
      const values = (params: URLSearchParams) => keys.map((key) => params.getAll(key));
      const destinations = hrefs.map((href) => {
        const url = new URL(href, 'https://site.test');
        expect(url.pathname).toBe('/en/search');
        expect(url.hash).toBe('');
        const visit = url.searchParams;
        expect(visit.get('q')).toBe(initial.query);
        expect(visit.has('cursor')).toBe(false);
        return values(visit);
      });
      for (const operand of operands) {
        const retained = new URLSearchParams(operands.filter((entry) => entry !== operand));
        expect(destinations).toContainEqual(values(retained));
      }
      await closeRemaining();
      const details = page.locator('[data-search-constraint-details]');
      const control = page.locator('[data-search-options] button').first();
      const openDetails = async () => {
        await control.press('Enter');
        await page.locator('[data-search-technical] summary').press('Enter');
        await details.waitFor();
      };
      const closeDetails = async () => {
        await page.keyboard.press('Escape');
        await details.waitFor({ state: 'hidden' });
      };
      await openDetails();
      const exact = await details.locator('code').allTextContents();
      const expectedDetails = [
        { type: initial.type },
        ...initial.kinds.map((kind: string) => ({ kind })),
        ...initial.facets['schema:genre'].map((value: string) => ({ property: 'schema:genre', value })),
        ...Object.entries(initial.ranges).map(([property, range]) => ({ property, range })),
      ];
      const disclosed = exact.map((text) => JSON.parse(text));
      expect(disclosed).toHaveLength(expectedDetails.length);
      for (const item of expectedDetails) expect(disclosed).toContainEqual(item);
      for (const code of await details.locator('code').all()) {
        await code.focus();
        expect(await code.evaluate((node) => node === document.activeElement)).toBe(true);
      }
      await closeDetails();
      // All catalog labels render; supplied long multilingual names keep their meaning.
      for (const locale of ['de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'en']) {
        await page.evaluate((locale) => (window as any).identity.mode('missing', locale), locale);
        await page.waitForFunction(() =>
          document
            .querySelector('[data-search-constraints]')
            ?.textContent?.includes((window as any).identity.labels().kind),
        );
        await openRemaining();
        const localized = await page.evaluate(() => (window as any).identity.labels());
        for (const label of Object.values(localized)) expect(await labelsText()).toContain(label as string);
        await closeRemaining();
      }
      await page.evaluate(() => (window as any).identity.mode('known'));
      await openRemaining();
      await page
        .locator('[data-search-review-removals], [data-search-constraints]')
        .getByRole('link', { name: /Current property label:.*Mystery/ })
        .first()
        .waitFor();
      expect(await labelsText()).toContain('Publication year: ≥ 1900 – …');
      expect(await labelsText()).toContain(await page.evaluate(() => (window as any).identity.long));
      await page.evaluate(() => (window as any).identity.mode('mixed'));
      await page
        .locator('[data-search-review-removals], [data-search-constraints]')
        .getByRole('link', { name: /Current property label: Value name unavailable/ })
        .first()
        .waitFor();
      expect(await labelsText()).toContain('Book');
      expect(await labelsText()).toContain('Type name unavailable');
      await closeRemaining();
      // Current authority masks protected metadata even in closed technical details.
      for (const status of ['session', 'closed', 'denied', 'restart']) {
        await page.evaluate((status) => (window as any).identity.authority(status), status);
        await page.locator('[data-search-recovery="' + status + '"]').waitFor();
        expect(await page.locator('#app').innerHTML()).not.toMatch(
          /Current property label|Current kind label|長い名前/,
        );
        await openRemaining();
        expect(await labelsText()).not.toMatch(/Current property label|Current kind label|長い名前/);
        await closeRemaining();
        await openDetails();
        expect(await details.textContent()).toContain('fixture:genre-a');
        await closeDetails();
        await page.evaluate(() => (window as any).identity.mode('mixed'));
        await openRemaining();
        await page
          .locator('[data-search-review-removals], [data-search-constraints]')
          .getByRole('link', { name: /Current property label: Value name unavailable/ })
          .first()
          .waitFor();
        await closeRemaining();
      }
      await page.evaluate(() => {
        const api = (window as any).identity;
        api.retire();
        api.finish();
      });
      await page.waitForFunction(() => (window as any).identity.retired);
      expect(await page.locator('[data-search-recovery="denied"]').count()).toBe(1);
      expect(await page.locator('#app').innerHTML()).not.toMatch(/Current property label|Current kind label|長い名前/);
      await page.evaluate(() => (window as any).identity.mode('many'));
      await openRemaining();
      await page.waitForFunction(() => document.querySelectorAll('[data-search-constraints] a').length === 35);
      await closeRemaining();
      await openDetails();
      const longValue = 'fixture:23-' + '長い値'.repeat(32);
      const reference = details.locator('code').filter({ hasText: longValue });
      expect(await reference.isVisible()).toBe(true);
      expect(JSON.parse(await reference.innerText()).value).toBe(longValue);
      await closeDetails();
      await page.evaluate(() => (window as any).identity.mode('missing'));
      await openRemaining();
      await page.waitForFunction(() => document.querySelectorAll('[data-search-constraints] a').length === 11);
      await closeRemaining();
      // Each occurrence keeps its own keyboard removal even when the names coincide.
      for (let remaining = 11; remaining > 0; remaining--) {
        const href = await links.first().getAttribute('href');
        await links.first().focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          (previous) => document.querySelector('[data-search-constraints] a')?.getAttribute('href') !== previous,
          href,
        );
      }
      expect(await details.count()).toBe(0);
      expect(await page.evaluate(() => (window as any).identity.current().query)).toBe(initial.query);
      await page.evaluate(() => (window as any).identity.mode('known'));
      const nav = page.getByRole('navigation', { name: 'Result types', exact: true });
      const all = nav.getByRole('link', { name: 'All', exact: true });
      await nav.getByRole('link', { name: 'Person', exact: true }).waitFor();
      expect(await all.getAttribute('aria-current')).toBe('page');
      const other = nav.getByRole('button');
      await other.press('Enter');
      const event = page.getByRole('link', { name: 'Event', exact: true });
      await event.focus();
      expect(await event.evaluate((link) => link === document.activeElement)).toBe(true);
      await page.keyboard.press('Enter');
      await nav.locator('a[aria-current="page"]').filter({ hasText: 'Event' }).waitFor();
      expect(await nav.getByRole('link', { name: 'Event', exact: true }).isVisible()).toBe(true);
      await all.click();
      await nav.locator('a[aria-current="page"]').filter({ hasText: 'All' }).waitFor();
      expect(await event.isVisible()).toBe(false);
      const requests = await page.evaluate(() => (window as any).identity.requests);
      expect(requests).toEqual([
        {
          url: 'https://kernel.fixture/v1/subjects:search',
          body: await page.evaluate(() => (window as any).identity.expected),
          credential: 'Bearer original-session',
        },
      ]);
      expect(requests[0].body.limit).toBe(10);
      expect(requests[0].body.kindPage).toEqual({ limit: 8 });
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
