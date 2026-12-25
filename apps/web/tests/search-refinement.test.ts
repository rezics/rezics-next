import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { Refinement } from '../src/search/refinement/refinement';
import { HeaderSearchFilterProvider } from '../src/search/header-search/filter-region';
import { facetProperties, type FilterDocument } from '@rezics/filter';
import recording from '../src/kernel/recorded/definitions-release.json';
import {
  applicableRefinementProperties,
  compileRefinement,
  conditionFacets,
  refinementHref,
  refinementProperties,
} from '../src/search/refinement/model';
import { facetRequest, readFacetPage, refinementKey, type FacetRequest } from '../src/search/refinement/request';
import { searchFormFields, searchLoaderDeps } from '../src/search/search-params';
import { readSearchPage } from '../src/search/search-request';
import { scopedRefinementRequests } from '../src/search/refinement/scoped-refinement';
import { withoutResourceLanguageSelection, RESOURCE_LANGUAGE_PROPERTY } from '../src/search/language-refinement';

const release = recording.release;
const book = 'schema:Book';
const author = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const as_of = '2026-10-31T00:00:00Z';

test('reopened type and author conditions have separate controls only when removing either is independent', () => {
  const type = { type: { in: [book] } };
  const field = { property: 'schema:author', in: [author] };
  const selected = { statement: field };
  expect(conditionFacets({ and: [type, selected] })).toEqual([
    { property: 'type', value: book, clause: type },
    { property: field.property, value: author, clause: selected },
  ]);
  expect(conditionFacets({ or: [type, selected] })).toEqual([]);
  expect(conditionFacets({ and: [type, { not: selected }] })).toEqual([]);
  expect(conditionFacets({ statement: { ...field, inverse: true } })).toEqual([]);
  expect(conditionFacets({ statement: { ...field, qualifiers: [field] } })).toEqual([]);
});

test('the released property picker includes structural bases, code fields and independent range controls', () => {
  const roster = refinementProperties(release, book);
  expect(roster.filter((entry) => entry.property !== 'type').map((entry) => entry.property)).toEqual(
    facetProperties(release, [book]),
  );
  expect(roster.find((entry) => entry.property === 'schema:inLanguage')?.mode).toBe('values');
  expect(roster.find((entry) => entry.property === 'schema:wordCount')).toMatchObject({ mode: 'range', units: ['1'] });
  const structural = {
    types: { 'ex:Base': { facets: ['ex:base'] }, 'ex:Child': { bases: ['ex:Base'], facets: ['ex:own', 'ex:base'] } },
    properties: { 'ex:own': { datatype: 'time' }, 'ex:base': { datatype: 'quantity', units: ['1'] } },
  };
  expect(refinementProperties(structural, 'ex:Child').map((entry) => entry.property)).toEqual([
    'type',
    'ex:own',
    'ex:base',
  ]);
});

test('current source applicability removes unrelated owner facets and labels mixed catalogue controls', () => {
  const roster = refinementProperties(release, [book]);
  expect(applicableRefinementProperties(roster, { type: 'none', statement: 'none' })).toEqual([]);
  expect(applicableRefinementProperties(roster, { type: 'partial', statement: 'partial' })).toEqual(roster);
  expect(applicableRefinementProperties(roster, undefined)).toEqual([]);
});

test('repeated facet values show one selection while undisplayed fields retain every occurrence', () => {
  const language = 'schema:inLanguage';
  const undisplayed = 'schema:author';
  const initial = { status: 'ready' as const, page: { facets: [], as_of } };
  const html = renderToStaticMarkup(
    createElement(HeaderSearchFilterProvider, {
      children: createElement(Refinement, {
        query: 'reading',
        locale: 'en',
        conditions: { facetValues: { [language]: ['en', 'en'], [undisplayed]: [author, author] } },
        data: {
          key: 'repeated-fields',
          properties: refinementProperties(release, book).filter(({ property }) => property === language),
          initial,
        },
        load: async () => initial,
      }),
    }),
  );
  const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map(([input]) => input);
  expect(
    inputs.filter((input) => input.includes('type="checkbox"') && input.includes(`name="f.${language}"`)),
  ).toHaveLength(1);
  expect(html.match(/aria-label="Remove [^"]+"/g)).toHaveLength(2);
  expect(
    inputs
      .filter((input) => input.includes('type="hidden"') && input.includes(`name="f.${undisplayed}"`))
      .map((input) => input.match(/\bvalue="([^"]*)"/)?.[1]),
  ).toEqual([author, author]);
});

test('selected values and ranges compile one closed predicate without detaching nested or same-statement conditions', () => {
  const condition: FilterDocument = { not: { statement: { property: 'schema:inLanguage', in: ['ja'] } } };
  const filter = compileRefinement(release, {
    type: book,
    facetValues: { 'schema:author': [author], 'schema:inLanguage': ['en'] },
    ranges: { 'schema:wordCount': { gte: 1_000_001, unit: '1' }, 'schema:datePublished': { gte: 1900, lte: 2026 } },
    condition,
  });
  expect(filter).toEqual({
    and: [
      condition,
      { type: { in: [book] } },
      { statement: { property: 'schema:author', in: [author] } },
      { statement: { property: 'schema:inLanguage', in: ['en'] } },
      { statement: { property: 'schema:wordCount', range: { gte: 1_000_001, unit: '1' } } },
      { statement: { property: 'schema:datePublished', range: { gte: 1900, lte: 2026 } } },
    ],
  });
  const qualifiedRelease = {
    types: { 'ex:Work': { facets: ['ex:credit'] } },
    properties: {
      'ex:credit': { datatype: 'wikibase-item', qualifiers: ['ex:role'] },
      'ex:role': { datatype: 'string', value: { pattern: '^[a-z]+$' } },
    },
  };
  const qualified: FilterDocument = {
    statement: { property: 'ex:credit', in: [author], qualifiers: [{ property: 'ex:role', in: ['author'] }] },
  };
  expect(compileRefinement(qualifiedRelease, { facetValues: {}, condition: qualified })).toEqual(qualified);
  expect(() =>
    compileRefinement(release, {
      type: book,
      facetValues: {},
      ranges: { 'schema:wordCount': { gte: 2, lte: 1, unit: '1' } },
    }),
  ).toThrow();
  expect(() =>
    compileRefinement(release, { type: book, facetValues: {}, ranges: { 'schema:wordCount': { gte: 2, unit: 'kg' } } }),
  ).toThrow();
});

test('one bounded facet payload retains independent opaque cursors and native value order without counts', async () => {
  const filter = compileRefinement(release, { type: book, facetValues: { 'schema:inLanguage': ['en'] } });
  const request = facetRequest({ text: 'reading', languages: ['en'], filter }, [
    { property: 'schema:author', size: 2, cursor: 'opaque-A' },
    { property: 'schema:inLanguage' },
  ]);
  const calls: FacetRequest[] = [];
  const result = await readFacetPage(request, async (body) => {
    calls.push(body);
    return {
      status: 200,
      data: {
        facets: [
          {
            property: 'schema:author',
            values: [
              { value: 'native-1', labels: { en: 'Zulu' } },
              { value: 'native-2', labels: { en: 'Alpha' } },
            ],
            next: 'opaque-B',
          },
          { property: 'schema:inLanguage', values: [{ value: 'en', labels: { en: 'English' } }], next: null },
        ],
        as_of,
      },
    };
  });
  expect(calls).toEqual([request]);
  expect(result.status).toBe('ready');
  if (result.status === 'ready')
    expect(result.page.facets[0]!.values.map((entry) => entry.labels.en)).toEqual(['Zulu', 'Alpha']);
  expect(JSON.stringify(result)).not.toMatch(/count|total|estimate/);
  expect(() =>
    facetRequest(
      {},
      Array.from({ length: 9 }, (_, i) => ({ property: `ex:p${i}` })),
    ),
  ).toThrow();
  expect(() => facetRequest({}, [{ property: 'type' }, { property: 'type' }])).toThrow();
  expect(() => facetRequest({}, [{ property: 'type', size: 21 }])).toThrow();
});

test('legacy previews and count metadata cannot establish terminal exhaustion; native refusals remain distinct', async () => {
  const request = facetRequest({}, [{ property: 'type' }]);
  for (const facet of [
    { property: 'type', values: [] },
    { property: 'type', values: [], next: null, count: 0 },
    { property: 'type', values: [], next: 'sampled-next' },
  ]) {
    expect((await readFacetPage(request, async () => ({ status: 200, data: { facets: [facet], as_of } }))).status).toBe(
      'invalid',
    );
  }
  expect(
    (
      await readFacetPage(request, async () => ({
        status: 200,
        data: { facets: [{ property: 'type', values: [], next: null }], as_of },
      }))
    ).status,
  ).toBe('ready');
  for (const [status, code, expected] of [
    [403, 'platform_closed', 'refused'],
    [404, 'not_found', 'refused'],
    [503, 'index_not_ready', 'preparing'],
    [409, 'search_restart_required', 'restart'],
    [422, 'unsupported_query', 'invalid'],
  ] as const) {
    const problem = { code };
    expect(await readFacetPage(request, async () => ({ status, error: problem }))).toEqual({
      status: expected,
      httpStatus: status,
      code,
      problem,
    });
  }
});

test('predicate edits, header submission and generation restarts keep conditions and reset pagination', async () => {
  const condition: FilterDocument = { not: { type: { in: ['schema:Movie'] } } };
  const conditions = {
    type: book,
    facetValues: { 'schema:inLanguage': ['en'] },
    ranges: { 'schema:datePublished': { gte: 1900 } },
    condition,
  };
  const href = refinementHref('en', 'reading', conditions, 'rating');
  const params = Object.fromEntries(new URL(href, 'https://example.test').searchParams);
  expect(params.cursor).toBeUndefined();
  const deps = searchLoaderDeps(params);
  expect(deps.ranges).toEqual(conditions.ranges);
  expect(deps.condition).toEqual(condition);
  expect(searchFormFields({ ...params, cursor: 'old-hit-token' })).toContainEqual([
    'condition',
    JSON.stringify(condition),
  ]);
  expect(searchFormFields({ ...params, cursor: 'old-hit-token' }).some(([key]) => key === 'cursor')).toBe(false);
  const calls: unknown[] = [];
  const request = { text: 'reading', filter: compileRefinement(release, conditions), cursor: 'old-generation' };
  const read = await readSearchPage(request, async (body) => {
    calls.push(body);
    return calls.length === 1 ? { status: 409, error: { code: 'search_restart_required' } } : { status: 200 };
  });
  expect(read.restarted).toBe(true);
  const { cursor: _cursor, ...first } = request;
  expect(calls).toEqual([request, first]);
  const context = {
    principal: 'anonymous',
    languages: ['en'],
    release: recording.digest,
    source: 'public-global',
    text: 'reading',
    filter: request.filter,
  };
  expect(refinementKey(context)).not.toBe(refinementKey({ ...context, release: 'next-release' }));
  expect(refinementKey(context)).not.toBe(refinementKey({ ...context, languages: ['ja'] }));
});

test('inverse released relations compile for facets and retire the previous facet continuation', () => {
  const relation = Object.entries(release.properties).find(
    ([, definition]) =>
      definition.datatype === 'wikibase-item' &&
      definition.relation &&
      definition.qualifiers?.some((candidate) => release.properties[candidate]?.datatype === 'wikibase-item'),
  );
  expect(relation).toBeDefined();
  const [property, definition] = relation!;
  const qualifier = definition.qualifiers!.find(
    (candidate) => release.properties[candidate]?.datatype === 'wikibase-item',
  )!;
  const inverse: FilterDocument = {
    statement: { property, inverse: true, in: [author], qualifiers: [{ property: qualifier, in: [author] }] },
  };
  const conditions = { facetValues: {}, condition: inverse };
  const filter = compileRefinement(release, conditions);
  expect(filter).toEqual(inverse);
  const context = {
    principal: 'anonymous',
    languages: ['en'],
    release: recording.digest,
    source: 'public-global',
    text: 'reading',
    filter: filter!,
  };
  const direct: FilterDocument = {
    statement: { property, in: [author], qualifiers: [{ property: qualifier, in: [author] }] },
  };
  expect(refinementKey(context)).not.toBe(refinementKey({ ...context, filter: direct }));
});

test('the mounted Search language refinement uses the generated facet client and current count-free options', async () => {
  const calls: unknown[] = [];
  const selectedCondition: FilterDocument = {
    not: { statement: { property: RESOURCE_LANGUAGE_PROPERTY, in: ['de'] } },
  };
  const searchState = searchLoaderDeps({
    q: 'reading',
    type: book,
    language: ['en'],
    'f.schema:inLanguage': ['pt-BR'],
    condition: JSON.stringify(selectedCondition),
  });
  const request = scopedRefinementRequests(
    withoutResourceLanguageSelection(searchState),
    ['en'],
    [{ property: RESOURCE_LANGUAGE_PROPERTY }],
  ).facets!;
  const client = createKernelClient('http://kernel.local', {
    fetch: async (url, init) => {
      calls.push({
        url: String(url),
        body: JSON.parse(String(init?.body)),
        authorization: new Headers(init?.headers).get('authorization'),
      });
      return Response.json({
        facets: [
          {
            property: 'schema:inLanguage',
            values: [
              { value: 'ja', labels: { ja: '日本語' } },
              { value: 'zh-Hant', labels: { en: 'Traditional Chinese' } },
              { value: 'pt-BR', labels: { pt: 'Português (Brasil)' } },
              { value: 'es-419', labels: { es: 'Español (Latinoamérica)' } },
            ],
            next: null,
          },
        ],
        as_of,
      });
    },
  });
  const state = await readFacetPage(request, (body) => client.subjects.$facets.post(body));
  expect(state.status).toBe('ready');
  expect(request.filter).toMatchObject({
    and: expect.arrayContaining([selectedCondition, { type: { in: [book] } }]),
  });
  expect(JSON.stringify(request.filter)).not.toContain('pt-BR');
  const render = (initial: typeof state) =>
    renderToStaticMarkup(
      createElement(HeaderSearchFilterProvider, {
        children: createElement(Refinement, {
          query: 'reading',
          locale: 'en',
          conditions: { facetValues: { [RESOURCE_LANGUAGE_PROPERTY]: ['pt-BR'] } },
          data: { key: 'actual-response', properties: refinementProperties(release, book), initial },
          load: async () => initial,
        }),
      }),
    );
  const html = render(state);
  expect(calls).toEqual([{ url: 'http://kernel.local/v1/subjects:facets', body: request, authorization: null }]);
  expect(html).toContain('日本語');
  expect(html).toContain('lang="ja"');
  expect(html).toContain('zh-Hant');
  expect(html).toContain('pt-BR');
  expect(html).toContain('es-419');
  expect(html).toContain('checked=""');
  expect(html).toContain('Find a property');
  expect(html).toContain('Clear filters');
  expect(html).not.toMatch(/Trending|total|estimate|permission|opaque|More values/);
  const refused = render({ status: 'refused', httpStatus: 403, code: 'platform_closed' });
  expect(refused).toContain('role="alert"');
  expect(refused).toContain('disabled=""');
  expect(refused).not.toContain('No eligible values');
});
