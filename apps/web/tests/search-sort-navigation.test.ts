import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as v from 'valibot';
import { searchLoaderDeps, searchParams, type SearchLoaderDeps } from '../src/search/search-params';
import { searchSortHref, SearchSort } from '../src/search/sort';
import { renderedDocument } from './support/rendered-document';

const state: SearchLoaderDeps = {
  query: '  "Mira" | 星 -old + / =  ',
  type: 'schema:Book',
  kinds: ['schema:Book', 'catalogue:Atlas'],
  languages: ['ja', 'en'],
  filter: ' {"not":{"type":{"in":["schema:Movie"]}}} ',
  condition: { statement: { property: 'schema:author', in: ['mira'] } },
  ranges: { 'schema:datePublished': { gte: 1900, lte: 2026 } },
  facets: { 'schema:genre': ['fiction', 'science + / ='], 'schema:keywords': ['星'] },
  cursor: '+/='.repeat(1621) + 'x',
  sort: undefined,
};

function restored(href: string) {
  const url = new URL(href, 'https://rezics.local');
  const search: Record<string, string | string[]> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(key);
    search[key] = values.length === 1 ? values[0]! : values;
  }
  return { url, state: searchLoaderDeps(v.parse(searchParams, search)) };
}

test('changing Search sort preserves the complete submitted query and filters and drops only the old hit cursor', () => {
  const original = structuredClone(state);
  for (const locale of ['en', 'zh-Hant']) {
    const rating = restored(searchSortHref(locale, state, 'rating'));
    expect(rating.url.pathname).toBe(`/${locale}/search`);
    expect(rating.url.searchParams.has('cursor')).toBe(false);
    expect(rating.state).toEqual({ ...state, cursor: undefined, sort: 'rating' });
    expect(rating.url.searchParams.get('filter')).toBe(state.filter!);
    expect(rating.url.searchParams.getAll('kinds')).toEqual(state.kinds!);
    expect(rating.url.searchParams.getAll('language')).toEqual(state.languages!);

    const relevance = restored(searchSortHref(locale, { ...rating.state, cursor: 'new-hits+/=' }, 'relevance'));
    expect(relevance.url.searchParams.has('sort')).toBe(false);
    expect(relevance.url.searchParams.has('cursor')).toBe(false);
    expect(relevance.state).toEqual({ ...state, cursor: undefined });
  }
  expect(state).toEqual(original);
});

test('the native order links keep the current window and start another order at its first result', () => {
  const document = renderedDocument(
    renderToStaticMarkup(
      createElement(SearchSort, {
        sort: 'relevance',
        locale: 'zh-Hant',
        query: state.query,
        type: state.type,
        facets: state.facets,
        state,
      }),
    ),
  );
  const current = document.querySelector('a[aria-current="page"]')!.getAttribute('href')!;
  expect(restored(current).state).toEqual(state);
  const rating = document.querySelector('a[href*="sort=rating"]')!.getAttribute('href')!;
  expect(rating).toBe(searchSortHref('zh-Hant', state, 'rating'));
  expect(document.querySelector('form')).toBeNull();
});

test('relevance remains the default on an otherwise empty search', () => {
  const empty: SearchLoaderDeps = { query: '', type: undefined, facets: {}, cursor: 'old', sort: 'rating' };
  expect(searchSortHref('en', empty, 'relevance')).toBe('/en/search');
  expect(searchSortHref('en', { ...empty, sort: undefined }, 'rating')).toBe('/en/search?sort=rating');
});
