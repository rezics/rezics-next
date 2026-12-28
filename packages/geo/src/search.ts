import type { AreaGeometry, GeoWindow, Position } from './index.ts';
import { GEO_INTERSECTION_VERTEX_LIMIT, GEO_RADIUS_LIMIT_METERS } from './limits.ts';

export type GeoSearchWindow = GeoWindow | { kind: 'administrativeArea'; subjectId: string };
export type GeoSearchCriteria = { window: GeoSearchWindow };

export const GEO_SEARCH_CRITERIA_MAX_BYTES = 16_384;

const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class GeoSearchCriteriaError extends Error {
  constructor() {
    super('Invalid geographic search criteria');
    this.name = 'GeoSearchCriteriaError';
  }
}

function invalid(): never {
  throw new GeoSearchCriteriaError();
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function fields(value: Record<string, unknown>, required: readonly string[]): void {
  if (Object.keys(value).length !== required.length || required.some((key) => !Object.hasOwn(value, key))) invalid();
}

function array(value: unknown, minimum: number, maximum: number): unknown[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) return invalid();
  return value;
}

function number(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) return invalid();
  return value === 0 ? 0 : value;
}

function position(value: unknown): Position {
  const [longitude, latitude] = array(value, 2, 2);
  return [number(longitude, -180, 180), number(latitude, -90, 90)];
}

function area(value: unknown): AreaGeometry {
  const geometry = object(value);
  fields(geometry, ['type', 'coordinates']);
  let remaining = GEO_INTERSECTION_VERTEX_LIMIT;
  const ring = (value: unknown) => {
    const points = array(value, 4, remaining);
    remaining -= points.length;
    const coordinates = Array.from(points, position);
    const first = coordinates[0]!;
    const last = coordinates.at(-1)!;
    if (first[0] !== last[0] || first[1] !== last[1]) invalid();
    if (coordinates.some(([longitude], index) => index > 0 && Math.abs(longitude - coordinates[index - 1]![0]) > 180))
      invalid();
    return coordinates;
  };
  const polygon = (value: unknown) => Array.from(array(value, 1, Math.floor(remaining / 4)), ring);
  if (geometry.type === 'Polygon') return { type: 'Polygon', coordinates: polygon(geometry.coordinates) };
  if (geometry.type === 'MultiPolygon') {
    const coordinates = Array.from(array(geometry.coordinates, 1, Math.floor(remaining / 4)), polygon);
    return { type: 'MultiPolygon', coordinates };
  }
  return invalid();
}

function searchWindow(value: unknown): GeoSearchWindow {
  const input = object(value);
  switch (input.kind) {
    case 'viewport': {
      fields(input, ['kind', 'bbox']);
      const [w, s, e, n] = array(input.bbox, 4, 4);
      const [west, south] = position([w, s]);
      const [east, north] = position([e, n]);
      if (south >= north || west === east || (west === 180 && east === -180)) return invalid();
      return { kind: 'viewport', bbox: [west, south, east, north] };
    }
    case 'radius':
      fields(input, ['kind', 'center', 'radiusMeters']);
      return {
        kind: 'radius',
        center: position(input.center),
        radiusMeters: number(input.radiusMeters, 1, GEO_RADIUS_LIMIT_METERS),
      };
    case 'contains':
      fields(input, ['kind', 'point']);
      return { kind: 'contains', point: position(input.point) };
    case 'intersects':
      fields(input, ['kind', 'geometry']);
      return { kind: 'intersects', geometry: area(input.geometry) };
    case 'administrativeArea':
      fields(input, ['kind', 'subjectId']);
      if (typeof input.subjectId !== 'string' || !subjectId.test(input.subjectId)) return invalid();
      return { kind: 'administrativeArea', subjectId: input.subjectId.toLowerCase() };
    default:
      return invalid();
  }
}

/** Own the closed operand and bound its canonical representation for Search visits and saved rules. */
export function parseGeoSearchCriteria(value: unknown): GeoSearchCriteria {
  const input = object(value);
  fields(input, ['window']);
  const parsed = { window: searchWindow(input.window) };
  // The closed tree contains only ASCII keys, UUIDs and numbers.
  if (JSON.stringify(parsed).length > GEO_SEARCH_CRITERIA_MAX_BYTES) invalid();
  return parsed;
}
