import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import pageData from '../../../scripts/page-data-sections.json';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { searchFacetStoryPaths } from '../src/kernel/fake/search-facets';
import { requestLanguages } from '../src/kernel/languages';
import generalSearch from '../src/kernel/recorded/search.json';
import generalChinese from '../src/kernel/recorded/search-zh-Hans.json';
import { createSearchApplication } from '../src/search/search-application';
import { subjectHref } from '../src/subject/subject-href';
import typedSearch from '../src/kernel/recorded/search-typed.json';
import emptySearch from '../src/kernel/recorded/search-empty.json';
import definitions from '../src/kernel/recorded/definitions-release.json';
import { parseDiscoveryPage, parseCatalogueSearchPage } from '../src/search/discovery';
import { DiscoveryResults } from '../src/search/discovery-results';
import { discoveryRequest, realmSearchRequest } from '../src/search/search-request';
import { publicCollectionDiscoveryRequest } from '../src/search/public-collection-directory/request';
import { searchRequiresCurrentReader, searchUsesSession } from '../src/search/scoped-search-lifetime';
import { readSearchOutcome } from '../src/search/search-recovery';
import { searchLoaderDeps } from '../src/search/search-params';
import { refinementHref, refinementProperties } from '../src/search/refinement/model';
import { Refinement } from '../src/search/refinement/refinement';
import { facetRequest, readFacetPage } from '../src/search/refinement/request';

function stateFor(path: string) {
  const url = new URL(path, 'http://rezics.local');
  const search = Object.fromEntries(
    [...new Set(url.searchParams.keys())].map((key) => {
      const values = url.searchParams.getAll(key);
      return [key, values.length === 1 ? values[0] : values];
    }),
  );
  return searchLoaderDeps(search);
}

function storyClient() {
  const transport = createStoryRecordedKernelFetch();
  const calls: { path: string; body: unknown }[] = [];
  const client = createKernelClient('http://kernel.local', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      calls.push({ path: new URL(request.url).pathname, body: await request.clone().json() });
      return transport(request);
    },
  });
  return { client, calls };
}

test('page probes use the public Search and Collection directory readers’ request bodies', () => {
  const search = pageData.pages.find((page) => page.id === 'search')!;
  const state = stateFor(search.path);
  const body = discoveryRequest(state, requestLanguages('en'));
  for (const section of search.sections) {
    expect(section.native).toMatchObject({
      method: 'POST',
      path: '/v1/subjects:search',
      publicRead: !searchRequiresCurrentReader(state),
    });
    expect('body' in section.native && section.native.body).toEqual(body);
  }
  const directory = pageData.pages.find((page) => page.id === 'collections')!;
  expect(directory.sections[0]?.native).toEqual({
    method: 'POST',
    path: '/v1/subjects:search',
    publicRead: true,
    body: publicCollectionDiscoveryRequest('en'),
    items: '/hits',
  });
});

test('the public header query admits both recorded titles in native order across locale fallbacks', async () => {
  for (const locale of ['en', 'zh-Hans', 'zh-Hant', 'ja', 'de', 'es', 'fr', 'ko'] as const) {
    const { client, calls } = storyClient();
    const languages = requestLanguages(locale);
    const request = discoveryRequest(
      searchLoaderDeps({ q: generalSearch.query, ...(locale === 'en' ? { syntax: 'advanced' } : {}) }),
      languages,
    );
    const outcome = await readSearchOutcome(request, (body) => client.subjects.$search.post(body));
    expect(outcome.recovery.status).toBe('ready');
    if (outcome.discovery?.status !== 'ready') throw new Error('Missing recorded discovery page.');
    const { page } = outcome.discovery;
    const chinese = locale.startsWith('zh');
    const genjiLanguage = chinese ? 'zh-Hans' : locale === 'en' ? 'en' : 'ja';
    const titles = [generalSearch.subjects[0]!.labels[genjiLanguage], generalSearch.subjects[1]!.labels[locale]];
    expect(page.as_of).toBe(chinese ? generalChinese.as_of : generalSearch.as_of);
    expect(page.next).toBeNull();
    expect(page.kinds.values.map(({ id, labels }) => [id, Object.keys(labels)])).toEqual([['schema:Book', [locale]]]);
    expect(page.hits.map((hit) => hit.key)).toEqual(
      generalSearch.subjects.map(({ id, type }, index) => ({
        owner: 'semantic',
        kind: type,
        route: index === 0 ? 0 : 0x9dfa,
        id,
      })),
    );
    const html = renderToStaticMarkup(createElement(DiscoveryResults, { state: outcome.discovery, locale }));
    for (const [index, hit] of page.hits.entries()) {
      const label = titles[index]!;
      const language = index === 0 ? genjiLanguage : locale;
      expect(hit.summary).toMatchObject({
        kind: 'subject',
        value: { id: hit.key.id, label: { value: label, language } },
      });
      expect(html).toContain(label);
      expect(html).toContain(`href="${subjectHref({ id: hit.key.id, label }, locale).href}"`);
    }
    expect(calls).toEqual([{ path: '/v1/subjects:search', body: request }]);
  }
});

test('the Book shortcut keeps its exact filter and never replays the public row set into a scoped query', async () => {
  const { client } = storyClient();
  const request = discoveryRequest(searchLoaderDeps({ q: generalSearch.query, kinds: ['schema:Book'] }), ['en']);
  const send: Parameters<typeof readSearchOutcome>[1] = (body) => client.subjects.$search.post(body);
  expect(request.filter).toEqual({ and: [{ kind: { in: ['schema:Book'] } }] });
  const narrowed = await readSearchOutcome(request, send);
  expect(narrowed.discovery).toMatchObject({ status: 'ready', page: { next: null } });
  const scoped = discoveryRequest(
    {
      ...searchLoaderDeps({ q: generalSearch.query }),
      resourceScope: { kind: 'realm', id: '01a1a000-0000-7000-8000-000000000002' },
    },
    ['en'],
  );
  const refused = await readSearchOutcome(scoped, send);
  expect(refused.discovery).toBeUndefined();
  expect(refused.recovery.status).not.toBe('ready');
});

test('the mounted request shapes expose Book fields on demand and restore the active genre on mixed results', async () => {
  for (const path of [searchFacetStoryPaths.results, searchFacetStoryPaths.active]) {
    const { client, calls } = storyClient();
    const state = stateFor(path);
    const app = createSearchApplication({
      createClient: () => client,
      requestLanguages,
      readRelease: async () => ({ ...definitions.release, digest: definitions.digest }),
    });
    const guest = searchUsesSession(state) ? { owner: '["signed-out"]' } : undefined;
    const page = await app.read(
      {
        query: state.query,
        type: state.type,
        locale: 'zh-Hans',
        facetValues: state.facets,
        deferBookFacets: true,
        reader: guest?.owner,
      },
      { signal: new AbortController().signal, ...(guest && { reader: guest }) },
    );
    expect(page.recovery?.status).toBe('ready');
    expect(page.refinementApplicability).toEqual({ type: 'all', statement: 'all' });
    expect(page.refinement?.properties.some(({ property }) => property === 'schema:genre')).toBe(true);
    if (path === searchFacetStoryPaths.results) {
      expect(page.result?.subjects[0]?.id).toBe(typedSearch.subjects[0]!.id);
      expect(page.refinement?.initial).toBeUndefined();
      expect(JSON.parse(page.refinement!.key).filter).toEqual({ type: { in: ['schema:Book'] } });
      expect(calls.map(({ path }) => path)).toEqual(['/v1/subjects:search']);
    } else {
      const selected = state.facets['schema:genre']![0]!;
      expect(page.discovery?.status).toBe('ready');
      expect(page.selectedFacetLabels['schema:genre']?.[selected]?.text).toBe('寓言');
      expect(calls.map(({ path }) => path)).toEqual(['/v1/subjects:search', '/v1/subjects:facets']);
    }
  }
});

test('connected typed and selected-facet story requests return the recorded Prince and current count-free refinements', async () => {
  for (const path of [searchFacetStoryPaths.results, searchFacetStoryPaths.active]) {
    for (const locale of ['en', 'zh-Hans']) {
      const state = stateFor(path);
      const { client, calls } = storyClient();
      const request = discoveryRequest(locale === 'en' ? { ...state, syntax: 'advanced' } : state, [locale]);
      const outcome = await readSearchOutcome(request, (body) => client.subjects.$search.post(body));
      expect(outcome.recovery.status).toBe('ready');
      expect(outcome.result).toBeUndefined();
      if (outcome.discovery?.status !== 'ready') throw new Error('The connected story lost its mixed result.');
      const page = outcome.discovery.page;
      expect(page.hits).toHaveLength(typedSearch.subjects.length);
      const hit = page.hits[0]!;
      const recorded = typedSearch.subjects[0]!;
      expect(hit.key).toEqual({ owner: 'semantic', kind: recorded.type, route: 0xd7ff, id: recorded.id });
      expect(hit.summary.kind).toBe('subject');
      expect(hit.summary.value.id).toBe(recorded.summary.id);
      expect(hit.labels).toEqual({ [locale]: recorded.labels[locale as keyof typeof recorded.labels] });
      expect(hit.facts).toEqual(recorded.facts);
      expect(page.next).toBe(typedSearch.next);
      expect(page.as_of).toBe(typedSearch.as_of);
      expect(parseCatalogueSearchPage(page)).toBeUndefined();
      const resultHtml = renderToStaticMarkup(createElement(DiscoveryResults, { state: outcome.discovery, locale }));
      expect(resultHtml).toContain(recorded.labels[locale as keyof typeof recorded.labels]);
      expect(resultHtml).toContain(`/${locale}/subjects/${recorded.id}/`);
      expect(resultHtml).toContain(locale === 'en' ? 'A poetic novella' : 'Conte poétique');

      // Use the same released roster as the connected page, including its type facet.
      const roster = refinementProperties(definitions.release, state.type);
      const requested = roster
        .slice(0, 8)
        .filter((entry) => entry.mode === 'values' || entry.mode === 'types')
        .map(({ property }) => ({ property, size: 10 }));
      expect(requested).toContainEqual({ property: 'type', size: 10 });
      const facets = facetRequest({ text: request.text!, languages: [locale], filter: request.filter }, requested);
      const refinement = await readFacetPage(facets, (body) => client.subjects.$facets.post(body));
      expect(refinement.status).toBe('ready');
      if (refinement.status !== 'ready') throw new Error('The connected story lost its facet values.');
      expect(refinement.page.facets.map(({ property }) => property)).toEqual(requested.map(({ property }) => property));
      expect(refinement.page.facets.every(({ next }) => next === null)).toBe(true);
      const fable = locale === 'zh-Hans' ? '寓言' : 'Fable';
      expect(refinement.page.facets.find(({ property }) => property === 'schema:genre')?.values).toEqual([
        { value: '01a17dfd-5da5-76da-bc50-a1fb5dbc87d2', labels: { [locale]: fable } },
      ]);
      const refinementHtml = renderToStaticMarkup(
        createElement(Refinement, {
          data: { key: path, properties: roster, initial: refinement },
          conditions: { type: state.type, facetValues: state.facets },
          query: state.query,
          locale,
          load: async () => refinement,
        }),
      );
      expect(refinementHtml).toContain(fable);
      const genreControl = refinementHtml.match(/<input\b[^>]*name="f\.schema:genre"[^>]*>/)?.[0];
      expect(genreControl).toBeDefined();
      expect(genreControl!.includes('checked=""')).toBe(path === searchFacetStoryPaths.active);
      expect(JSON.stringify([page, refinement.page])).not.toMatch(/"(?:count|total|relation|estimate)":/);
      expect(calls).toEqual([
        { path: '/v1/subjects:search', body: request },
        { path: '/v1/subjects:facets', body: facets },
      ]);
    }
  }
});

test('story search decodes catalogue and mixed responses only for their respective requests', async () => {
  const { client } = storyClient();
  const mixed = discoveryRequest(stateFor(searchFacetStoryPaths.results), ['en']);
  const catalogue = realmSearchRequest(stateFor(searchFacetStoryPaths.results), ['en']);
  const catalogueResponse = await client.subjects.$search.post(catalogue);
  const { query: _query, filterType: _filterType, ...recordedWire } = typedSearch;
  expect(catalogueResponse.data).toEqual(recordedWire);
  expect(parseDiscoveryPage(catalogueResponse.data)).toBeUndefined();
  const catalogueOutcome = await readSearchOutcome(catalogue, (body) => client.subjects.$search.post(body));
  expect(catalogueOutcome.recovery.status).toBe('ready');
  expect(catalogueOutcome.result?.subjects).toEqual(
    typedSearch.subjects.map((hit) => ({ matchEvidence: { state: 'unavailable' }, ...hit })),
  );
  expect(catalogueOutcome.discovery).toBeUndefined();
  expect((await readSearchOutcome(mixed, async () => catalogueResponse)).recovery.status).toBe('unavailable');
  const mixedResponse = await client.subjects.$search.post(mixed);
  expect((await readSearchOutcome(catalogue, async () => mixedResponse)).recovery.status).toBe('unavailable');

  for (const request of [mixed, catalogue]) {
    const outcome = await readSearchOutcome({ ...request, text: emptySearch.query }, (body) =>
      client.subjects.$search.post(body),
    );
    expect(outcome.recovery.status).toBe('ready');
    if (request.representation === 'discovery-v1') {
      expect(outcome.discovery).toMatchObject({ status: 'ready', page: { hits: [], next: null } });
      expect(outcome.result).toBeUndefined();
    } else {
      expect(outcome.result?.subjects).toEqual([]);
      expect(outcome.discovery).toBeUndefined();
    }
  }

  const page = parseDiscoveryPage(mixedResponse.data)!;
  const malformed = structuredClone(page);
  malformed.hits[0]!.summary.value.id = 'different-subject';
  expect(parseDiscoveryPage(malformed)).toBeUndefined();
  expect(
    parseDiscoveryPage({ ...page, hits: [{ ...page.hits[0], key: { ...page.hits[0]!.key, owner: 'accounts' } }] }),
  ).toBeUndefined();
});

test('fixture negotiation retains full query predicates and reset links while other scenario outcomes remain distinct', async () => {
  const original = stateFor(searchFacetStoryPaths.active);
  const state = {
    ...original,
    languages: ['fr', 'en'],
    filter: ' {"not":{"type":{"in":["schema:Movie"]}}} ',
    condition: { statement: { property: 'schema:wordCount', range: { gte: 1000, unit: '1' } } },
    cursor: 'opaque-hits+/=',
  };
  const request = discoveryRequest(state, ['en']);
  const before = structuredClone(request);
  const { client, calls } = storyClient();
  expect((await readSearchOutcome(request, (body) => client.subjects.$search.post(body))).recovery.status).toBe(
    'ready',
  );
  expect(request).toEqual(before);
  expect(calls).toEqual([{ path: '/v1/subjects:search', body: before }]);
  expect(request.filter).toEqual({
    and: [
      state.condition,
      JSON.parse(state.filter),
      { type: { in: [state.type] } },
      { statement: { property: 'schema:genre', in: state.facets['schema:genre'] } },
    ],
  });
  const href = refinementHref('en', state.query, {
    type: state.type,
    languages: state.languages,
    filter: state.filter,
    condition: state.condition,
    facetValues: state.facets,
  });
  const restored = stateFor(href);
  expect(restored.cursor).toBeUndefined();
  expect(restored).toEqual({ ...state, cursor: undefined });

  for (const [text, cursor, expected] of [
    ['Mira closed', undefined, 'closed'],
    ['Mira unavailable', undefined, 'unavailable'],
    ['Mira preparing', undefined, 'index-not-ready'],
    ['Mira restart', 'old+/=', 'restart'],
  ] as const) {
    const outcome = await readSearchOutcome({ ...request, text, cursor }, (body) => client.subjects.$search.post(body));
    expect(outcome.recovery.status).toBe(expected);
    expect(outcome.discovery).toBeUndefined();
    expect(outcome.result).toBeUndefined();
  }
  const first = await readSearchOutcome({ ...request, text: 'Mira continued', cursor: undefined }, (body) =>
    client.subjects.$search.post(body),
  );
  expect(first.discovery).toMatchObject({ status: 'ready', page: { next: 'opaque-hits-page+/=' } });
  const continued = await readSearchOutcome(
    { ...request, text: 'Mira continued', cursor: 'opaque-hits-page+/=' },
    (body) => client.subjects.$search.post(body),
  );
  expect(continued.discovery).toMatchObject({ status: 'ready', page: { next: null } });
  if (continued.discovery?.status !== 'ready') throw new Error('Continuation lost its result.');
  expect(continued.discovery.page.hits).toHaveLength(3);
});
