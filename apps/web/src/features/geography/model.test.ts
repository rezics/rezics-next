import { expect, test } from 'bun:test';
import { parseSearch } from '../../router-search';
import { changeGeoFilters, geoAddress, geoSearch, queryForSearch, withoutGeoCursor, worldBounds } from './model';

const subject = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const selected = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const zone = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const camera = { lon: 0, lat: 0, z: 0 };
const bounds = '170,-10,-170,10';
const cursor = 'opaque/+==';

test('a camera move or pin selection preserves the query and only the original address retains its cursor', () => {
  const previous = geoSearch({ q: 'coast', layer: 'places', bounds, cursor });
  const visit = { ...previous, ...camera, selected };
  const query = queryForSearch(visit);
  expect(query).toStrictEqual(queryForSearch(previous));
  expect(query).toStrictEqual({
    search: { q: 'coast', layer: 'places' },
    window: { kind: 'viewport', bbox: [170, -10, -170, 10] },
    cursor,
  });
  const shared = withoutGeoCursor(visit);
  expect(shared).not.toHaveProperty('cursor');
  const address = new URL(geoAddress(shared, 'en'), 'https://rezics.example');
  expect(geoSearch(parseSearch(address.search))).toStrictEqual({
    ...camera,
    selected,
    q: 'coast',
    layer: 'places',
    bounds,
  });
  expect(visit.cursor).toBe(cursor);
});

test('filter changes restart the page, preserve the camera and omit cleared operands', () => {
  const visit = geoSearch({ ...camera, q: 'coast', layer: 'places', bounds, cursor, selected });
  expect(changeGeoFilters(visit, { q: '  port  ' }, false)).toStrictEqual({
    ...camera,
    q: 'port',
    layer: 'places',
    bounds,
  });
  expect(changeGeoFilters(visit, { layer: 'all' }, false)).toStrictEqual({ ...camera, q: 'coast', bounds });
  expect(changeGeoFilters(visit, 'clear', false)).toStrictEqual(camera);
  expect(queryForSearch(camera)).toStrictEqual({ search: {}, window: { kind: 'viewport', bbox: worldBounds } });
  expect(changeGeoFilters(visit, { area: subject }, false)).toStrictEqual({ area: subject });
  expect(changeGeoFilters({ ...visit, area: subject }, { bounds }, false)).toStrictEqual({
    ...camera,
    q: 'coast',
    layer: 'places',
    bounds,
  });
});

test('a Zone cannot leave its Subject and committed Search criteria cannot mix with ordinary filters', () => {
  const visit = geoSearch({ ...camera, zone, subject, q: 'coast', layer: 'places', selected });
  expect(changeGeoFilters(visit, 'clear', true)).toStrictEqual({ ...camera, zone, subject });
  expect(changeGeoFilters(visit, { area: subject }, true)).toBeUndefined();
  expect(changeGeoFilters(visit, { bounds }, true)).toBeUndefined();
  expect(changeGeoFilters({ searchVisit: 'q=coast' }, { q: 'land' }, false)).toBeUndefined();
});
