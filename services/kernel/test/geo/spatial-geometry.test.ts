import { describe, expect, test } from 'bun:test';
import {
  describeSpatialSelector,
  SPATIAL_POSITION_LIMIT,
  SpatialGeometryError,
  type SpatialFrameDefinition,
  type SpatialGeometry,
  validateSpatialFrameDefinition,
  validateSpatialSelector,
} from '../../src/geo/spatial-geometry.ts';

const earth = {
  kind: 'earth',
  label: 'Earth',
  crs: 'OGC:CRS84',
  dimensions: 2,
  unit: 'degree',
} as const satisfies SpatialFrameDefinition;

const cartesian = {
  kind: 'cartesian',
  label: 'World archive',
  spaceId: 'archive:world',
  epochId: 'first-run',
  dimensions: 2,
  unit: 'blocks',
} as const satisfies SpatialFrameDefinition;

const point: SpatialGeometry = { type: 'Point', coordinates: [121.4917890434, 31.23809878432] };
const exterior: [number, number][] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
];
const hole: [number, number][] = [
  [1, 1],
  [1, 2],
  [2, 2],
  [2, 1],
  [1, 1],
];

describe('spatial frame definitions', () => {
  test('distinguishes Earth CRS84 from a local Cartesian namespace and epoch', () => {
    expect(validateSpatialFrameDefinition(earth)).toEqual(earth);
    expect(validateSpatialFrameDefinition(cartesian)).toEqual(cartesian);
    expect(() => validateSpatialFrameDefinition({ ...earth, crs: 'EPSG:4326' })).toThrow(SpatialGeometryError);
    expect(() => validateSpatialFrameDefinition({ ...earth, spaceId: cartesian.spaceId })).toThrow(
      SpatialGeometryError,
    );
    expect(() => validateSpatialFrameDefinition({ ...cartesian, epochId: undefined })).toThrow(SpatialGeometryError);
    expect(() => validateSpatialFrameDefinition({ ...cartesian, crs: earth.crs })).toThrow(SpatialGeometryError);
  });
});

describe('spatial selectors', () => {
  test('preserves numeric precision and describes equal coordinate pairs in their own frames', () => {
    const exact = validateSpatialSelector(earth, { geometry: point, uncertainty: 0.0123456789 });
    const unknown = validateSpatialSelector(cartesian, { geometry: point, uncertainty: null });
    expect(exact.geometry).toEqual(point);
    expect(unknown.geometry).toEqual(point);
    expect(describeSpatialSelector(earth, exact)).toBe(
      'Earth · Longitude 121.4917890434°, latitude 31.23809878432° · uncertainty 0.0123456789 m',
    );
    expect(describeSpatialSelector(cartesian, unknown)).toBe(
      'World archive · x 121.4917890434, y 31.23809878432 (blocks) · uncertainty unknown',
    );
  });

  test('uses longitude before latitude and enforces Earth ranges and coordinate dimensions', () => {
    const invalid = [
      [31.2, 121.4],
      [181, 0],
      [0, -91],
      [0, 0, 1],
      [0, Infinity],
      [0, '1'],
    ];
    for (const coordinates of invalid) {
      expect(() =>
        validateSpatialSelector(earth, { geometry: { type: 'Point', coordinates }, uncertainty: null }),
      ).toThrow(SpatialGeometryError);
    }
    const coordinates: [number, number, number] = [321, -512, 42];
    const threeDimensions = { ...cartesian, dimensions: 3 } as const;
    expect(
      validateSpatialSelector(threeDimensions, {
        geometry: { type: 'Point', coordinates },
        uncertainty: 1,
      }).geometry,
    ).toEqual({ type: 'Point', coordinates });
    expect(() => validateSpatialSelector(threeDimensions, { geometry: point, uncertainty: null })).toThrow(
      SpatialGeometryError,
    );
    expect(() =>
      validateSpatialSelector(threeDimensions, {
        geometry: { type: 'Polygon', coordinates: [exterior] },
        uncertainty: null,
      }),
    ).toThrow(SpatialGeometryError);
  });

  test('validates point sets, paths, polygon rings and multipart geometries', () => {
    const crossing: [number, number][] = [
      [170, 45],
      [-170, 45],
    ];
    const east: [number, number][] = [
      [170, 45],
      [180, 45],
    ];
    const west: [number, number][] = [
      [-180, 45],
      [-170, 45],
    ];
    const shapes: SpatialGeometry[] = [
      {
        type: 'MultiPoint',
        coordinates: [
          [10, 5],
          [12, 6],
        ],
      },
      { type: 'LineString', coordinates: east },
      { type: 'MultiLineString', coordinates: [east, west] },
      { type: 'Polygon', coordinates: [exterior, hole] },
      {
        type: 'MultiPolygon',
        coordinates: [
          [exterior, hole],
          [
            [
              [20, 20],
              [21, 20],
              [20, 21],
              [20, 20],
            ],
          ],
        ],
      },
    ];
    for (const geometry of shapes) {
      expect(validateSpatialSelector(earth, { geometry, uncertainty: null }).geometry).toEqual(geometry);
    }
    expect(() =>
      validateSpatialSelector(earth, {
        geometry: { type: 'LineString', coordinates: crossing },
        uncertainty: null,
      }),
    ).toThrow(SpatialGeometryError);
    expect(
      validateSpatialSelector(cartesian, {
        geometry: { type: 'LineString', coordinates: crossing },
        uncertainty: null,
      }).geometry,
    ).toEqual({ type: 'LineString', coordinates: crossing });
  });

  test('rejects mismatched nests, open or crossed rings, and holes outside their exterior', () => {
    const geometries = [
      {
        type: 'Point',
        coordinates: [
          [1, 2],
          [2, 3],
        ],
      },
      {
        type: 'LineString',
        coordinates: [
          [1, 2],
          [1, 2],
        ],
      },
      { type: 'Polygon', coordinates: [exterior.slice(0, 4)] },
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [3, 3],
            [0, 3],
            [3, 0],
            [0, 0],
          ],
        ],
      },
      {
        type: 'Polygon',
        coordinates: [
          exterior,
          [
            [
              [5, 5],
              [15, 5],
              [15, 6],
              [5, 5],
            ],
          ],
        ],
      },
      { type: 'Polygon', coordinates: [exterior, hole, hole] },
      { type: 'GeometryCollection', geometries: [point] },
    ];
    for (const geometry of geometries) {
      expect(() => validateSpatialSelector(earth, { geometry, uncertainty: null })).toThrow(SpatialGeometryError);
    }
  });

  test('bounds the combined number of points across multi-part components', () => {
    const line: [number, number][] = Array.from({ length: SPATIAL_POSITION_LIMIT / 2 }, (_, index) => [index, 0]);
    const geometry: SpatialGeometry = { type: 'MultiLineString', coordinates: [line, line] };
    expect(validateSpatialSelector(cartesian, { geometry, uncertainty: null }).geometry).toEqual(geometry);
    expect(() =>
      validateSpatialSelector(cartesian, {
        geometry: { ...geometry, coordinates: [line, [...line, [0, 0]]] },
        uncertainty: null,
      }),
    ).toThrow(SpatialGeometryError);
  });

  test('requires stated uncertainty and preserves an ordered window with explicit offsets', () => {
    const validity = { from: '2024-02-29T08:00:00.010+08:00', until: '2024-02-29T00:00:00.011Z' };
    const selector = validateSpatialSelector(earth, { geometry: point, uncertainty: 0, validity });
    expect(selector.validity).toEqual(validity);
    expect(describeSpatialSelector(earth, selector)).toContain(`valid until ${validity.until}`);
    for (const uncertainty of [undefined, -1, NaN, '3']) {
      expect(() => validateSpatialSelector(earth, { geometry: point, uncertainty })).toThrow(SpatialGeometryError);
    }
    for (const invalid of [
      {},
      { from: '2026-02-29T00:00:00Z' },
      { from: '2024-02-29T00:00:00' },
      { from: '2024-02-29T00:00:00.0001Z' },
      { ...validity, until: '2024-02-29T00:00:00.010Z' },
    ]) {
      expect(() => validateSpatialSelector(earth, { geometry: point, uncertainty: null, validity: invalid })).toThrow(
        SpatialGeometryError,
      );
    }
  });
});
