import { expect, test } from 'bun:test';
import { parseFilter } from '@rezics/filter';
import { parseSearch } from '../src/router-search';
import { createSavedQueryHandoffStore, searchSavedQuerySelection } from '../src/search/saved-query-selection';
import { discoverySearchHref, searchUrlIntake } from '../src/search/search-params';
import { searchRequiresCurrentReader } from '../src/search/scoped-search-lifetime';

test('property Search saves its exact catalogue predicate without adding a private presence filter', () => {
  const selection = searchSavedQuerySelection({
    query: '',
    type: 'schema:Book',
    facets: { 'schema:keywords': ['space opera'] },
    ranges: {},
    cursor: undefined,
    sort: undefined,
  });
  expect(selection).toEqual({
    state: 'admitted',
    filter: parseFilter({
      and: [{ type: { in: ['schema:Book'] } }, { statement: { property: 'schema:keywords', in: ['space opera'] } }],
    }),
    sort: 'id',
    source: { kind: 'catalogue' },
  });
});

test('text ranking cannot be saved as a property-only dynamic rule', () => {
  expect(
    searchSavedQuerySelection({
      query: 'space opera',
      type: undefined,
      facets: { 'schema:keywords': ['space opera'] },
      cursor: undefined,
      sort: undefined,
    }).state,
  ).toBe('invalid');
});

test('a distance visit reopens with the same private geography and carries it into a Geo-only saved query', () => {
  const geo = { window: { kind: 'radius' as const, center: [139.76, 35.68] as [number, number], radiusMeters: 1500 } };
  const url = new URL('https://rezics.example/en/search');
  url.searchParams.set('geo', JSON.stringify(geo));
  url.searchParams.set('sort', 'distance');
  url.searchParams.set('cursor', 'opaque-next');
  const visit = searchUrlIntake(parseSearch(url.search), url.search, url.href);
  if (visit.kind !== 'ready') throw new Error('Expected a ready Geo visit');
  expect(searchRequiresCurrentReader(visit.request)).toBe(true);
  expect(visit.request).toMatchObject({ geo, sort: 'distance', cursor: 'opaque-next' });
  const reopened = new URL(discoverySearchHref('en', visit.request), url.origin);
  expect(searchUrlIntake(parseSearch(reopened.search), reopened.search)).toMatchObject({
    kind: 'ready',
    request: visit.request,
  });

  const selection = searchSavedQuerySelection(visit.request);
  expect(selection).toEqual({ state: 'admitted', geo, sort: 'distance', source: { kind: 'catalogue' } });
  if (selection.state !== 'admitted') throw new Error('Expected admitted saved query');
  const { state: _state, ...basis } = selection;
  const handoff = createSavedQueryHandoffStore();
  expect(handoff.write({ ...basis, viewerId: 'reader-a' })).toBe(true);
  expect(handoff.take('reader-b')).toBeNull();
  expect(handoff.take('reader-a')).toBeNull();
  expect(handoff.write({ ...basis, viewerId: 'reader-a' })).toBe(true);
  expect(handoff.take('reader-a')).toEqual({ ...basis, viewerId: 'reader-a' });
});

test('distance order requires a valid radius and a repeated Geo operand cannot replace it', () => {
  const input = new URLSearchParams({
    sort: 'distance',
    geo: '{"window":{"kind":"viewport","bbox":[170,29,-160,46]}}',
  });
  expect(searchUrlIntake(parseSearch(input.toString()), input.toString())).toMatchObject({
    kind: 'invalid',
    issues: [{ key: 'sort', reason: 'invalid-order' }],
  });
  input.append('geo', '{"window":{"kind":"radius","center":[0,0],"radiusMeters":100}}');
  const repeated = searchUrlIntake(parseSearch(input.toString()), input.toString());
  expect(repeated.kind === 'invalid' && repeated.issues.filter(({ key }) => key === 'geo')).toMatchObject([
    { occurrence: 0, reason: 'repeated-scalar' },
    { occurrence: 1, reason: 'repeated-scalar' },
  ]);
});
