import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { rememberRecent, writeRecentHistory, readRecentHistory } from '../src/search/recent-history';
import { recentHistoryReference, recentReplayDestination, admitsRecentDestination } from '../src/search/recent-replay';
import { HeaderSearchView } from '../src/search/header-search/header-search';
import { initialHeaderSearchState, reduceHeaderSearchState } from '../src/search/header-search/state';
import { SearchTextMeaning } from '../src/search/search-text-meaning';
import { discoverySearchHref, searchFormFields, searchUrlIntake } from '../src/search/search-params';
import { refineSearch } from '../src/search/query-refinement';
import { publicCatalogueSearchRequest, discoveryRequest } from '../src/search/search-request';
import { scopedRefinementRequests } from '../src/search/refinement/scoped-refinement';

test('the normal form sends the original words, while an explicit operator visit submits a tree to hits and facets', () => {
  const query = 'Lotus -red';
  const plain = searchUrlIntake({ q: query });
  const advanced = searchUrlIntake({ q: query, syntax: 'advanced' });
  if (plain.kind !== 'ready' || advanced.kind !== 'ready') throw new Error('Expected valid visits');
  expect(discoveryRequest(plain.request, ['en']).text).toBe(query);
  const { search, facets } = scopedRefinementRequests(advanced.request, ['en'], [{ property: 'type' }]);
  expect(search.text).toEqual({
    kind: 'and',
    children: [
      { kind: 'term', value: 'Lotus' },
      { kind: 'not', child: { kind: 'term', value: 'red' } },
    ],
  });
  expect(facets?.text).toEqual(search.text);
  expect(searchFormFields({ syntax: 'advanced' })).toContainEqual(['syntax', 'advanced']);
  const url = new URL(discoverySearchHref('en', advanced.request), 'https://example.org');
  expect(url.searchParams.get('syntax')).toBe('advanced');
  expect(searchUrlIntake({ q: 'x (' }).kind).toBe('ready');
  expect(searchUrlIntake({ q: 'x (', syntax: 'advanced' }).kind).toBe('invalid');
  expect(searchUrlIntake({ q: 'x', syntax: ['advanced', 'advanced'] }).kind).toBe('invalid');
  const summary = renderToStaticMarkup(<SearchTextMeaning query={query} locale="zh-Hant" />);
  expect(summary).toContain('排除 (red)');
  expect(summary).toContain('全部包含');
});

test('literal visits admit original punctuation and enforce the same operand limit as the producer', () => {
  const title = 'ヴァルキリープロファイル2 -シルメリア-';
  const visit = searchUrlIntake({ q: title });
  if (visit.kind !== 'ready') throw new Error('Expected the original title to be accepted');
  expect(discoveryRequest(visit.request, ['ja']).text).toBe(title);
  const boundary = Array.from({ length: 64 }, () => '花').join(' ');
  expect(searchUrlIntake({ q: boundary }).kind).toBe('ready');
  const excess = boundary + ' 葉';
  expect(searchUrlIntake({ q: excess })).toMatchObject({
    kind: 'invalid',
    issues: [{ key: 'q', reason: 'invalid-query', value: excess }],
  });
  expect(searchUrlIntake({ q: '   ' }).kind).toBe('invalid');
  expect(searchUrlIntake({ q: '' }).kind).toBe('ready');
});

test('recent searches preserve whether the same input represented literal words or advanced conditions', () => {
  const query = 'Lotus -red';
  const plain = rememberRecent([], query, undefined, 100, ['ja']);
  const entries = rememberRecent(plain, query, undefined, 101, ['ja'], 'advanced');
  let saved = '';
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  };
  expect(writeRecentHistory(storage, 'local', entries)).toBe(true);
  const loaded = readRecentHistory(storage, 'local');
  expect(loaded.map((entry) => entry.syntax)).toEqual(['advanced', undefined]);
  expect(new Set(loaded.map((entry) => entry.id)).size).toBe(2);
  const [advanced, literal] = loaded.map((entry) => recentHistoryReference(entry)!);
  const destination = recentReplayDestination(advanced!)!;
  expect(admitsRecentDestination(advanced!, destination)).toBe(true);
  expect(admitsRecentDestination(literal!, destination)).toBe(false);
  expect(admitsRecentDestination(advanced!, destination.replace('syntax=advanced&', ''))).toBe(false);
});

test('the expanded header submits operator syntax without an inline preference or grammar explanation', () => {
  const state = reduceHeaderSearchState(initialHeaderSearchState(undefined, 'Lotus -red'), { type: 'focus' });
  const form = (fields: [string, string][]) =>
    renderToStaticMarkup(<HeaderSearchView id="search" state={state} locale="zh-Hant" region={null} fields={fields} />);
  const literal = form([]);
  expect(literal).not.toContain('使用搜尋運算子');
  expect(literal).not.toContain('排除 (red)');
  expect(literal).not.toContain('name="syntax"');
  expect(literal).toContain('role="combobox"');
  const advanced = form([['syntax', 'advanced']]);
  expect(advanced).toContain('name="syntax" value="advanced"');
  expect(advanced).not.toContain('使用搜尋運算子');
  expect(advanced).not.toContain('排除 (red)');
  expect(advanced).toContain('role="searchbox"');
  expect(advanced).not.toContain('role="listbox"');
});

test('ordinary titles in the operator-enabled header keep native spelling recovery', () => {
  const q = 'The Atlas of Quiet Harbuors';
  const visit = searchUrlIntake({ q, type: 'schema:Book', syntax: 'advanced' });
  if (visit.kind !== 'ready') throw new Error('Missing Book title');
  expect(publicCatalogueSearchRequest(visit.request, ['en'])?.text).toBe(q);
  expect(discoveryRequest(visit.request, ['en']).text).toBe(q);
});

test('an exclusion is an explicit correction of the text alone, even for a Collection search', () => {
  const q = '我想看点建筑，但不要二次元';
  const visit = searchUrlIntake({
    q,
    filter: JSON.stringify({ collection: { id: '0193ca00-0000-7000-8000-000000000111' } }),
    language: ['zh-Hans', 'en'],
    'f.schema:genre': ['history', 'biography'],
  });
  if (visit.kind !== 'ready') throw new Error('Missing scoped visit');
  const state = visit.request;
  expect(refineSearch(state)).toEqual({ ...state, query: '建筑 -二次元', syntax: 'advanced' });
  expect(discoveryRequest(state, ['en']).text).toBe(q);
  expect(refineSearch({ ...state, query: 'Books about medieval cities without urban fantasy' })).toEqual({
    ...state,
    query: 'medieval cities -(urban fantasy)',
    syntax: 'advanced',
    type: 'schema:Book',
  });
  for (const query of [
    '"books about medieval cities"',
    'architecture -anime',
    'architecture without anime except manga',
  ]) {
    expect(refineSearch({ ...state, query })).toBeUndefined();
  }
});
