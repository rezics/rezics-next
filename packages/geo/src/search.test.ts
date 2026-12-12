import { expect, test } from 'bun:test';
import { type GeoSearchCriteria, GeoSearchCriteriaError, parseGeoSearchCriteria } from './index.ts';

test('normalizes a bound Search window without changing coordinate order', () => {
  const crossing: GeoSearchCriteria = { window: { kind: 'viewport', bbox: [170, -10, -170, 15] } };
  expect(parseGeoSearchCriteria(crossing)).toEqual(crossing);
  expect(parseGeoSearchCriteria({ window: { kind: 'radius', center: [0, -0], radiusMeters: 100_000 } })).toEqual({
    window: { kind: 'radius', center: [0, 0], radiusMeters: 100_000 },
  });
  expect(
    parseGeoSearchCriteria({
      window: { kind: 'administrativeArea', subjectId: '0188A2CB-887E-7887-8C4C-41A179FDA891' },
    }),
  ).toEqual({
    window: { kind: 'administrativeArea', subjectId: '0188a2cb-887e-7887-8c4c-41a179fda891' },
  });
});

test('rejects oversize radius, unknown selector and incomplete GeoJSON rings', () => {
  expect(() =>
    parseGeoSearchCriteria({
      window: { kind: 'radius', center: [0, 0], radiusMeters: 100_001 },
    }),
  ).toThrow(GeoSearchCriteriaError);
  expect(() =>
    parseGeoSearchCriteria({
      window: { kind: 'radius', center: [0, 0], radiusMeters: 100, order: 'distance' },
    }),
  ).toThrow(GeoSearchCriteriaError);
  expect(() =>
    parseGeoSearchCriteria({
      window: {
        kind: 'intersects',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [0, 5],
              [5, 5],
              [5, 0],
            ],
          ],
        },
      },
    }),
  ).toThrow(GeoSearchCriteriaError);
});

test('rejects a geometry that cannot fit in the reopenable Search operand', () => {
  const positions = Array.from({ length: 1000 }, (_, index) => [0.123456789012345 + index / 1000, 0.123456789012345]);
  const ring = [...positions, positions[0]];
  expect(() =>
    parseGeoSearchCriteria({
      window: { kind: 'intersects', geometry: { type: 'Polygon', coordinates: [ring] } },
    }),
  ).toThrow(GeoSearchCriteriaError);
});
