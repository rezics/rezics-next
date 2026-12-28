import { t } from 'elysia';
import type { GeoQuery, GeoScopedClusterRequest } from '@rezics/geo-contract';
import {
  GEO_BATCH_LIMIT,
  GEO_INTERSECTION_VERTEX_LIMIT,
  GEO_MAX_ZOOM,
  GEO_PAGE_LIMIT,
  GEO_RADIUS_LIMIT_METERS,
} from '@rezics/geo-contract/limits';
import { ProblemError, type FieldErrorCode } from '../http/problem-error.ts';

const closed = { additionalProperties: false };
const id = t.String({ format: 'uuid' });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const longitude = t.Number({ minimum: -180, maximum: 180 });
const latitude = t.Number({ minimum: -90, maximum: 90 });
const position = t.Tuple([longitude, latitude]);
const bbox = t.Tuple([longitude, latitude, longitude, latitude]);
const line = t.Array(position, { minItems: 2, maxItems: GEO_INTERSECTION_VERTEX_LIMIT });
const linearRing = t.Array(position, { minItems: 4, maxItems: GEO_INTERSECTION_VERTEX_LIMIT });
const polygonCoordinates = t.Array(linearRing, {
  minItems: 1,
  maxItems: Math.floor(GEO_INTERSECTION_VERTEX_LIMIT / 4),
});
const polygon = t.Object({ type: t.Literal('Polygon'), coordinates: polygonCoordinates }, closed);
const multiPolygon = t.Object(
  {
    type: t.Literal('MultiPolygon'),
    coordinates: t.Array(polygonCoordinates, {
      minItems: 1,
      maxItems: Math.floor(GEO_INTERSECTION_VERTEX_LIMIT / 4),
    }),
  },
  closed,
);

const earthGeometry = t.Union([
  t.Object({ type: t.Literal('Point'), coordinates: position }, closed),
  t.Object(
    {
      type: t.Literal('MultiPoint'),
      coordinates: t.Array(position, { minItems: 1, maxItems: GEO_INTERSECTION_VERTEX_LIMIT }),
    },
    closed,
  ),
  t.Object({ type: t.Literal('LineString'), coordinates: line }, closed),
  t.Object(
    {
      type: t.Literal('MultiLineString'),
      coordinates: t.Array(line, { minItems: 1, maxItems: Math.floor(GEO_INTERSECTION_VERTEX_LIMIT / 2) }),
    },
    closed,
  ),
  polygon,
  multiPolygon,
]);

export const geoQueryBody = t.Object(
  {
    window: t.Union([
      t.Object({ kind: t.Literal('viewport'), bbox }, closed),
      t.Object(
        {
          kind: t.Literal('radius'),
          center: position,
          radiusMeters: t.Number({ minimum: 1, maximum: GEO_RADIUS_LIMIT_METERS }),
        },
        closed,
      ),
      t.Object({ kind: t.Literal('contains'), point: position }, closed),
      t.Object({ kind: t.Literal('intersects'), geometry: t.Union([polygon, multiPolygon]) }, closed),
    ]),
    mode: t.Optional(t.Union([t.Literal('features'), t.Literal('clusters')])),
    zoom: t.Optional(t.Number({ minimum: 0, maximum: GEO_MAX_ZOOM })),
    limit: t.Optional(t.Integer({ minimum: 1, maximum: GEO_PAGE_LIMIT })),
    cursor: t.Optional(cursor),
  },
  closed,
);

const location = t.Object(
  {
    subjectId: id,
    versionId: id,
    space: t.Literal('earth'),
    geometry: earthGeometry,
    accuracyMeters: t.Union([t.Number({ minimum: 0 }), t.Null()]),
    subject: t.Optional(t.Object({ label: t.Union([t.String(), t.Null()]), type: t.String() }, closed)),
  },
  closed,
);

const cluster = t.Object(
  {
    kind: t.Literal('cluster'),
    cellId: t.String({ minLength: 1, maxLength: 256 }),
    center: position,
    count: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
  },
  closed,
);

export const geoScopedClusterRequestSchema = t.Object(
  {
    viewport: bbox,
    zoom: t.Integer({ minimum: 0, maximum: GEO_MAX_ZOOM }),
    limit: t.Optional(t.Integer({ minimum: 1, maximum: GEO_PAGE_LIMIT })),
    cursor: t.Optional(cursor),
  },
  closed,
);

export const geoClusterPageSchema = t.Object(
  {
    items: t.Array(cluster, { maxItems: GEO_PAGE_LIMIT }),
    next: t.Union([cursor, t.Null()]),
  },
  closed,
);

export function validateGeoScopedClusterRequest({ viewport }: GeoScopedClusterRequest): void {
  validateViewport(viewport, '/geoClusters/viewport');
}

export const geoQueryResponse = t.Object(
  {
    items: t.Array(
      t.Union([
        t.Object(
          { kind: t.Literal('feature'), location, distanceMeters: t.Optional(t.Number({ minimum: 0 })) },
          closed,
        ),
        cluster,
      ]),
      { maxItems: GEO_PAGE_LIMIT },
    ),
    next: t.Union([cursor, t.Null()]),
  },
  closed,
);

export const geoBatchBody = t.Object({ subjectIds: t.Array(id, { maxItems: GEO_BATCH_LIMIT }) }, closed);
export const geoBatchResponse = t.Object({ locations: t.Array(location, { maxItems: GEO_BATCH_LIMIT }) }, closed);

function invalidQuery(pointer: string, code: FieldErrorCode): never {
  throw new ProblemError('invalid_request', { errors: [{ pointer, code }], effectStatus: 'not_applicable' });
}

function validateViewport([west, south, east, north]: GeoScopedClusterRequest['viewport'], pointer: string) {
  if (south >= north || west === east || (west === 180 && east === -180)) invalidQuery(pointer, 'out_of_range');
}

/** Validate constraints that span JSON Schema fields or coordinate arrays. */
export function validateGeoQuery({ window, mode, zoom }: GeoQuery): void {
  if (mode === 'clusters') {
    if (window.kind !== 'viewport') invalidQuery('/window/kind', 'unsupported');
    if (zoom === undefined) invalidQuery('/zoom', 'required');
    if (!Number.isInteger(zoom)) invalidQuery('/zoom', 'invalid_format');
  }

  if (window.kind === 'viewport') validateViewport(window.bbox, '/window/bbox');

  if (window.kind === 'intersects') {
    const { geometry } = window;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    let vertices = 0;
    for (const rings of polygons) {
      for (const ring of rings) {
        vertices += ring.length;
        if (vertices > GEO_INTERSECTION_VERTEX_LIMIT) invalidQuery('/window/geometry/coordinates', 'out_of_range');
      }
    }
  }
}
