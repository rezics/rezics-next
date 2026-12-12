import {
  GEO_INTERSECTION_VERTEX_LIMIT,
  GEO_RADIUS_LIMIT_METERS,
  parseGeoSearchCriteria,
  type GeoSearchCriteria,
} from '@rezics/geo-contract';
import type { TSchema } from 'typebox/type';
import * as Type from './schema-builders.ts';

type CatalogueTypeListSort = 'name' | 'collections';
export type GeoTypeListOptions = {
  geo: GeoSearchCriteria;
  sort: CatalogueTypeListSort | 'distance';
};
export type TypeListSearchOptions = { geo?: never; sort: CatalogueTypeListSort } | GeoTypeListOptions;

export type TypeListGeoMatch = { versionId: string; distanceMeters?: number };
const versionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Read only the version witness and optional distance released with an authorized Geo list row. */
export function typeListGeoMatch(value: unknown): TypeListGeoMatch | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
  const match = value as Record<string, unknown>;
  const { versionId, distanceMeters } = match;
  if (
    typeof versionId !== 'string' ||
    !versionIdPattern.test(versionId) ||
    (Object.hasOwn(match, 'distanceMeters') &&
      (typeof distanceMeters !== 'number' || !Number.isFinite(distanceMeters) || distanceMeters < 0)) ||
    Object.keys(match).some((key) => key !== 'versionId' && key !== 'distanceMeters')
  )
    return;
  return { versionId, ...(typeof distanceMeters === 'number' ? { distanceMeters } : {}) };
}

const closedObject = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required: Object.keys(properties),
});
const tuple = (...prefixItems: object[]) => ({
  type: 'array',
  prefixItems,
  minItems: prefixItems.length,
  maxItems: prefixItems.length,
  items: false,
});
const boundedArray = (items: object, minItems: number, maxItems: number) => ({
  type: 'array',
  items,
  minItems,
  maxItems,
});
const literal = (value: string) => ({ type: 'string', const: value });
const longitude = { type: 'number', minimum: -180, maximum: 180 };
const latitude = { type: 'number', minimum: -90, maximum: 90 };
const position = tuple(longitude, latitude);
const ring = boundedArray(position, 4, GEO_INTERSECTION_VERTEX_LIMIT);
const polygon = boundedArray(ring, 1, Math.floor(GEO_INTERSECTION_VERTEX_LIMIT / 4));
const geometry = {
  anyOf: [
    closedObject({ type: literal('Polygon'), coordinates: polygon }),
    closedObject({
      type: literal('MultiPolygon'),
      coordinates: boundedArray(polygon, 1, Math.floor(GEO_INTERSECTION_VERTEX_LIMIT / 4)),
    }),
  ],
};

/** Structural JSON Schema for authors. The shared parser also enforces coordinates and aggregate limits. */
export const geoTypeListProp = Type.Optional({
  '~kind': 'GeoSearch',
  ...closedObject({
    window: {
      anyOf: [
        closedObject({ kind: literal('viewport'), bbox: tuple(longitude, latitude, longitude, latitude) }),
        closedObject({
          kind: literal('radius'),
          center: position,
          radiusMeters: { type: 'number', minimum: 1, maximum: GEO_RADIUS_LIMIT_METERS },
        }),
        closedObject({ kind: literal('contains'), point: position }),
        closedObject({ kind: literal('intersects'), geometry }),
        closedObject({
          kind: literal('administrativeArea'),
          subjectId: {
            type: 'string',
            pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[78][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$',
          },
        }),
      ],
    },
  }),
} as TSchema);

/** Geographic criteria select the population. Only a radius supplies a distance origin. */
export function typeListSearchOptions(sort: unknown, geo: unknown): TypeListSearchOptions {
  if (sort !== 'name' && sort !== 'collections' && sort !== 'distance') throw new TypeError('Invalid TypeList sort');
  if (geo === undefined) {
    if (sort === 'distance') throw new TypeError('Distance ordering requires a Geo radius');
    return { sort };
  }
  const criteria = parseGeoSearchCriteria(geo);
  if (sort === 'distance' && criteria.window.kind !== 'radius')
    throw new TypeError('Distance ordering requires a Geo radius');
  return { sort, geo: criteria };
}
