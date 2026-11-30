import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { headerSearchFields } from '../src/search/header-search/header-search';
import { HeaderSearchView } from '../src/search/header-search/header-search';
import { initialHeaderSearchState } from '../src/search/header-search/state';
import type { SearchScope } from '../src/search/header-search/types';
import {
  isGeneralSearchPath,
  readSearchOverlay,
  searchOverlayAt,
  searchOverlayHref,
} from '../src/search/search-overlay-address';

const id = '5a522c45-d94f-4d36-8b2a-3af80d988cff';
const predicate = { and: [{ type: 'schema:Book' }, { realm: { id } }] };

test('the shared scoped header keeps the route’s authored search defaults alongside the Realm predicate', () => {
  const params = new URLSearchParams([
    ['filter', JSON.stringify(predicate)],
    ['type', 'schema:Book'],
    ['sort', 'name'],
    ['language', 'ja'],
    ['language', 'en'],
    ['kinds', 'subject'],
    ['q', 'must not replace the explicit query input'],
    ['cursor', 'must not carry an old result window'],
  ]);
  const action = '/en/search?' + params;
  const scope: SearchScope = { kind: 'Realm', id, name: 'Books', searchAction: action };
  const fields = new URLSearchParams(headerSearchFields([['sort', 'rating']], scope, action));
  expect(JSON.parse(fields.get('filter')!)).toEqual(predicate);
  expect(fields.get('type')).toBe('schema:Book');
  expect(fields.getAll('sort')).toEqual(['rating']);
  expect(fields.getAll('language')).toEqual(['ja', 'en']);
  expect(fields.getAll('kinds')).toEqual(['subject']);
  expect(fields.has('q')).toBe(false);
  expect(fields.has('cursor')).toBe(false);
});

test('defaults are shared by scoped destinations without implicitly retaining them on explicit scope removal', () => {
  const action = '/en/library?tag=read&tag=owned';
  const scope: SearchScope = { kind: 'Library', id: 'me', name: 'Library', searchAction: action };
  expect(headerSearchFields(undefined, scope, action)).toEqual([
    ['tag', 'read'],
    ['tag', 'owned'],
  ]);
  expect(headerSearchFields(undefined, undefined, action)).toEqual([]);
});

test('fresh Realm facets can accompany the scope before the native filter leaf is serialized', () => {
  const action = '/en/search';
  const scope: SearchScope = { kind: 'Realm', id, name: 'Books', searchAction: action };
  const fields = headerSearchFields([['f.schema:genre', 'fiction']], scope, action);
  expect(fields).toContainEqual(['f.schema:genre', 'fiction']);
  expect(fields).toContainEqual(['filter', JSON.stringify({ realm: { id } })]);
  expect(headerSearchFields(fields, undefined, action)).toEqual([]);
});

test('overlay addresses preserve the host query, repeated Search operands and encoded text across filter edits', () => {
  const host = '/en/zones/archive?cursor=host%2Btoken&node=boards#chapter';
  const query = 'A + B & C # %23';
  const fields = new URLSearchParams([
    ['q', query],
    ['language', 'en'],
    ['language', 'zh-Hant'],
    ['condition', JSON.stringify(predicate)],
  ]);
  const href = searchOverlayHref(host, fields, true, 'archive');
  expect(href).toStartWith('/en/zones/archive?cursor=host%2Btoken&node=boards#search-filters;zone=archive?');
  const view = searchOverlayAt(href)!;
  expect(view).toMatchObject({ filters: true, zone: 'archive' });
  expect([...new URLSearchParams(view.search)]).toEqual([...fields]);
  expect(searchOverlayAt(searchOverlayHref(href, fields))).toEqual({
    search: `?${fields}`,
    filters: false,
    zone: 'archive',
  });
  expect(searchOverlayAt(searchOverlayHref(href, fields, false, null))).toEqual({
    search: `?${fields}`,
    filters: false,
  });
  expect(readSearchOverlay('#search-results')).toBeUndefined();
  expect(isGeneralSearchPath('/zh-Hant/search')).toBe(true);
  for (const path of ['/en/search/list', '/en/search/releases', '/en/search/characters'])
    expect(isGeneralSearchPath(path)).toBe(false);
});

test('the result panel and existing Filters form follow a single header query form as siblings', () => {
  const markup = renderToStaticMarkup(
    createElement(HeaderSearchView, {
      id: 'only',
      state: initialHeaderSearchState(undefined, 'maps'),
      locale: 'en',
      region: { activeCount: 2, open() {} },
      results: createElement('form', { id: 'only-filters' }, 'Filters'),
      showSuggestions: false,
    }),
  );
  expect(markup.match(/name="q"/gu)).toHaveLength(1);
  expect(markup.match(/role="search"/gu)).toHaveLength(1);
  expect(markup.match(/role="dialog"/gu)).toHaveLength(1);
  expect(markup).toMatch(/<\/form><div data-search-overlay-results[\s\S]*<form id="only-filters"/u);
});
