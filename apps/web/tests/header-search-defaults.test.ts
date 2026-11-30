import { expect, test } from 'bun:test';
import { headerSearchFields } from '../src/search/header-search/header-search';
import type { SearchScope } from '../src/search/header-search/types';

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
