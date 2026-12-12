import { expect, test } from 'bun:test';
import { parseSearch } from '../../router-search';
import { searchUrlIntake } from '../../search/search-params';
import { realmSearchRequest } from '../../search/search-request';
import { geoAddress, queryForSearch, withoutGeoCursor, worldBounds } from './model';
import { geoSearchVisitFromAddress, geoSearchVisitHref, readGeoSearchVisit } from './search-handoff';

const origin = 'https://rezics.example';
const searchCursor = 'search/+opaque==';
const mapCursor = 'map/+opaque==';
const venue = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const otherVenue = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const performer = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const fixedRadius = { window: { kind: 'radius', center: [139.76, 35.68], radiusMeters: 1500 } };

function authoredVisit() {
  const fields = new URLSearchParams([
    ['q', '"live jazz" OR orchestra'],
    ['syntax', 'advanced'],
    ['type', 'schema:MusicEvent'],
    ['geo', JSON.stringify(fixedRadius)],
    ['sort', 'distance'],
    ['filter', JSON.stringify({ statement: { property: 'schema:performer', in: [performer] } })],
    ['condition', JSON.stringify({ not: { statement: { property: 'schema:location', in: [otherVenue] } } })],
    ['f.schema:location', venue],
    ['f.schema:location', otherVenue],
    ['r.schema:startDate', JSON.stringify({ type: 'time', gte: '2024', lte: '2026' })],
    ['kinds', 'schema:MusicEvent'],
    ['kinds', 'schema:Event'],
    ['language', 'ja'],
    ['language', 'en'],
    ['cursor', searchCursor],
  ]);
  const raw = fields.toString();
  const intake = searchUrlIntake(parseSearch(raw), raw);
  if (intake.kind !== 'ready') throw new Error('Expected valid authored Search criteria');
  return intake.request;
}

function mapVisit() {
  const state = authoredVisit();
  const href = geoSearchVisitHref(state, 'en');
  if (!href) throw new Error('Expected the geographic Search to have a map destination');
  const url = new URL(href, origin);
  const address = parseSearch(url.search);
  const view = geoSearchVisitFromAddress(address);
  if (!view?.searchVisit) throw new Error('Expected a canonical Search visit in the map address');
  return { state, url, address, view, searchVisit: view.searchVisit };
}

test('the map hands the complete authored geographic visit to ordinary Subject Search', () => {
  const { state, url, view } = mapVisit();
  expect(state.cursor).toBe(searchCursor);
  expect(url.pathname).toBe('/en/geography');
  expect(url.searchParams.getAll('language')).toEqual(['ja', 'en']);
  expect(url.searchParams.has('cursor')).toBe(false);
  expect(url.searchParams.has('mapCursor')).toBe(false);

  const reopened = readGeoSearchVisit(view.searchVisit);
  if (!reopened) throw new Error('Expected the map read to recover the canonical Search criteria');
  const request = realmSearchRequest(reopened, ['fr']);
  expect(request).toEqual(realmSearchRequest({ ...state, cursor: undefined }, ['fr']));
  expect(request).toMatchObject({ geo: fixedRadius, sort: 'distance', languages: ['ja', 'en'] });
  expect(request).not.toHaveProperty('representation');
  expect(request).not.toHaveProperty('cursor');
});

test('Back restores the map camera and independent cursor, and sharing drops the cursor', () => {
  const { view, searchVisit } = mapVisit();
  const position = { lon: 139.75, lat: 35.67, z: 12.5, selected: venue };
  const href = geoAddress({ ...view, ...position, cursor: mapCursor }, 'en');
  const address = new URL(href, origin);
  const reopened = geoSearchVisitFromAddress(parseSearch(address.search));
  expect(reopened).toEqual({ ...view, ...position, cursor: mapCursor });
  expect(address.searchParams.get('mapCursor')).toBe(mapCursor);
  expect(address.searchParams.has('cursor')).toBe(false);

  if (!reopened) throw new Error('Expected the exact map window to reopen');
  expect(queryForSearch(reopened)).toEqual({
    search: {},
    searchVisit,
    window: { kind: 'viewport', bbox: worldBounds },
    cursor: mapCursor,
  });
  const shared = new URL(geoAddress(withoutGeoCursor(reopened), 'en'), origin);
  expect(shared.searchParams.has('mapCursor')).toBe(false);
  expect(geoSearchVisitFromAddress(parseSearch(shared.search))).toEqual({ ...view, ...position });
});

test('mixed map scopes, additional device coordinates, rating, and Realm visits fail the handoff', () => {
  const { state, address, view } = mapVisit();
  const deviceRadius = JSON.stringify({ window: { kind: 'radius', center: [121.51, 25.04], radiusMeters: 500 } });
  expect(geoSearchVisitFromAddress({ ...address, layer: 'places' })).toBeUndefined();
  expect(geoSearchVisitFromAddress({ ...address, cursor: searchCursor })).toBeUndefined();
  expect(geoSearchVisitFromAddress({ ...address, geo: [JSON.stringify(fixedRadius), deviceRadius] })).toBeUndefined();
  expect(readGeoSearchVisit(`${view.searchVisit}&device=${encodeURIComponent(deviceRadius)}`)).toBeUndefined();

  const realm = { kind: 'realm', id: venue } as const;
  expect(geoSearchVisitHref({ ...state, sort: 'rating' }, 'en')).toBeUndefined();
  expect(geoSearchVisitHref({ ...state, resourceScope: realm }, 'en')).toBeUndefined();
  expect(geoSearchVisitFromAddress({ ...address, sort: 'rating' })).toBeUndefined();
  expect(
    geoSearchVisitFromAddress({ ...address, filter: JSON.stringify({ realm: { id: realm.id } }) }),
  ).toBeUndefined();
});
