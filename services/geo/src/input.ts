import { GeoInputError } from './contract';
import type {
  GeoArea,
  GeoBbox,
  GeoEvaluation,
  GeoGeometry,
  GeoInvalidation,
  GeoPosition,
  GeoProjectionMarker,
  GeoSelection,
  GeoWindow,
} from './contract';

const MAX_POSITIONS = 4_096;
const MAX_BIGINT = 9_223_372_036_854_775_807n;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export type ValidQuery = {
  window: GeoWindow;
  mode: 'features' | 'clusters';
  zoom: number | null;
  limit: number;
  cursor: string | null;
};

function object(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new GeoInputError(`Expected an object for ${field}.`);
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, min: number, max: number, field: string): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new GeoInputError(`Invalid array length for ${field}.`);
  }
  return value;
}

function numeric(value: unknown, min: number, max: number, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new GeoInputError(`${field} is outside its admitted range.`);
  }
  return value === 0 ? 0 : value;
}

function integer(value: unknown, min: number, max: number, field: string): number {
  const number = numeric(value, min, max, field);
  if (!Number.isInteger(number)) throw new GeoInputError(`${field} must be an integer.`);
  return number;
}

export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new GeoInputError('Expected a UUID.');
  return value.toLowerCase();
}

function sequence(value: unknown, allowZero = false): string {
  if (
    typeof value !== 'string' ||
    !/^(?:0|[1-9][0-9]{0,18})$/.test(value) ||
    (!allowZero && value === '0') ||
    BigInt(value) > MAX_BIGINT
  ) {
    throw new GeoInputError('Invalid projection sequence.');
  }
  return value;
}

function string(value: unknown, max: number, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max || value.includes('\0')) {
    throw new GeoInputError(`Invalid ${field}.`);
  }
  return value;
}

function instant(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UTC_INSTANT.test(value) || value.startsWith('0000')) {
    throw new GeoInputError(`${field} must be a UTC timestamp.`);
  }
  const time = new Date(value);
  if (!Number.isFinite(time.getTime()) || time.toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new GeoInputError(`Invalid ${field}.`);
  }
  return time.toISOString();
}

function position(value: unknown): GeoPosition {
  const [longitude, latitude] = array(value, 2, 2, 'coordinates');
  return [numeric(longitude, -180, 180, 'longitude'), numeric(latitude, -90, 90, 'latitude')];
}

function bbox(value: unknown): GeoBbox {
  const [w, s, e, n] = array(value, 4, 4, 'bbox');
  const [west, south] = position([w, s]);
  const [east, north] = position([e, n]);
  if (south >= north || west === east || (west === 180 && east === -180)) {
    throw new GeoInputError('Viewport must have positive width and height.');
  }
  return [west, south, east, north];
}

export function parseGeometry(value: unknown, allowPoint: false): GeoArea;
export function parseGeometry(value: unknown, allowPoint: true): GeoGeometry;
export function parseGeometry(value: unknown, allowPoint: boolean): GeoGeometry {
  const { type, coordinates } = object(value, 'geometry');
  if (allowPoint && type === 'Point') return { type, coordinates: position(coordinates) };

  let positions = 0;
  const coordinatesList = (value: unknown, min: number, field: string) => {
    const list = array(value, min, MAX_POSITIONS, field);
    positions += list.length;
    if (positions > MAX_POSITIONS) throw new GeoInputError('Geometry has too many positions.');
    return Array.from(list, position);
  };
  const line = (value: unknown, min = 2) => {
    const points = coordinatesList(value, min, 'line');
    if (points.some(([lon], i) => i > 0 && Math.abs(lon - points[i - 1]![0]) > 180)) {
      throw new GeoInputError('Cut antimeridian-crossing edges at ±180°.');
    }
    return points;
  };
  const polygon = (value: unknown) =>
    Array.from(array(value, 1, MAX_POSITIONS / 4, 'polygon'), (value) => {
      const points = line(value, 4);
      const first = points[0]!;
      const last = points[points.length - 1]!;
      if (first[0] !== last[0] || first[1] !== last[1]) throw new GeoInputError('Linear ring must be closed.');
      return points;
    });
  if (allowPoint && type === 'MultiPoint') return { type, coordinates: coordinatesList(coordinates, 1, type) };
  if (allowPoint && type === 'LineString') return { type, coordinates: line(coordinates) };
  if (allowPoint && type === 'MultiLineString') {
    return { type, coordinates: Array.from(array(coordinates, 1, MAX_POSITIONS / 2, type), (value) => line(value)) };
  }
  if (type === 'Polygon') return { type, coordinates: polygon(coordinates) };
  if (type === 'MultiPolygon') {
    return { type, coordinates: Array.from(array(coordinates, 1, MAX_POSITIONS / 4, 'multi-polygon'), polygon) };
  }
  throw new GeoInputError('Unsupported Earth geometry.');
}

function windowInput(value: unknown): GeoWindow {
  const window = object(value, 'query window');
  switch (window.kind) {
    case 'viewport':
      return { kind: 'viewport', bbox: bbox(window.bbox) };
    case 'radius':
      return {
        kind: 'radius',
        center: position(window.center),
        radiusMeters: numeric(window.radiusMeters, 1, 100_000, 'radiusMeters'),
      };
    case 'contains':
      return { kind: 'contains', point: position(window.point) };
    case 'intersects':
      return { kind: 'intersects', geometry: parseGeometry(window.geometry, false) };
    default:
      throw new GeoInputError('Unsupported Earth query window.');
  }
}

export function parseQuery(value: unknown): ValidQuery {
  const input = object(value, 'query');
  const window = windowInput(input.window);
  const mode = input.mode === undefined ? 'features' : input.mode;
  if (mode !== 'features' && mode !== 'clusters') throw new GeoInputError('Unsupported Geo query mode.');
  const zoom = input.zoom === undefined ? null : integer(input.zoom, 0, 22, 'zoom');
  if (mode === 'clusters' && (window.kind !== 'viewport' || zoom === null)) {
    throw new GeoInputError('Clusters require a viewport and zoom.');
  }
  return {
    window,
    mode,
    zoom,
    limit: input.limit === undefined ? 50 : integer(input.limit, 1, 100, 'limit'),
    cursor: input.cursor === undefined ? null : string(input.cursor, 1_024, 'cursor'),
  };
}

export function parseScope(value: unknown, max: number) {
  const scope = object(value, 'Subject scope');
  const ids = array(scope.subjectIds, 0, max, 'Subject IDs');
  const subjectIds = Array.from(new Set(Array.from(ids, identifier)));
  if (scope.versions === undefined) return { subjectIds, versions: null };
  const allowlist = new Set(subjectIds);
  const seen = new Set<string>();
  const versions = Array.from(array(scope.versions, 0, max, 'Approved versions'), (value) => {
    const input = object(value, 'Approved version');
    const subject_id = identifier(input.subjectId);
    const version_id = identifier(input.versionId);
    if (!allowlist.has(subject_id) || seen.has(subject_id)) {
      throw new GeoInputError('Approved versions must give at most one version per allowed Subject.');
    }
    seen.add(subject_id);
    return { subject_id, version_id };
  });
  return { subjectIds, versions };
}

export function parseSelection(value: unknown): GeoSelection {
  const input = object(value, 'selection');
  if (input.space !== 'earth') throw new GeoInputError('Selection must use the Earth coordinate space.');
  const source = object(input.source, 'source');
  const validFrom = input.validFrom === undefined ? undefined : instant(input.validFrom, 'validFrom');
  const validUntil = input.validUntil === undefined ? undefined : instant(input.validUntil, 'validUntil');
  if (validFrom !== undefined && validUntil !== undefined && validFrom >= validUntil) {
    throw new GeoInputError('Selection validity must have a positive duration.');
  }
  return {
    subjectId: identifier(input.subjectId),
    versionId: identifier(input.versionId),
    space: 'earth',
    geometry: parseGeometry(input.geometry, true),
    accuracyMeters:
      input.accuracyMeters === null ? null : numeric(input.accuracyMeters, 0, 40_100_000, 'accuracyMeters'),
    source: {
      provider: string(source.provider, 128, 'source provider'),
      recordId: string(source.recordId, 512, 'source record ID'),
      revision: string(source.revision, 256, 'source revision'),
    },
    observedAt: instant(input.observedAt, 'observedAt'),
    ...(validFrom === undefined ? {} : { validFrom }),
    ...(validUntil === undefined ? {} : { validUntil }),
    revision: sequence(input.revision),
  };
}

export function parseInvalidation(value: unknown): GeoInvalidation {
  const input = object(value, 'invalidation');
  return { subjectId: identifier(input.subjectId), revision: sequence(input.revision) };
}

export function parseMarker(value: unknown): GeoProjectionMarker {
  const input = object(value, 'projection marker');
  return { generation: sequence(input.generation, true), asOf: instant(input.asOf, 'asOf') };
}

export function parseChanges(value: unknown): { after: string; limit: number } {
  const input = object(value, 'change query');
  return {
    after: input.after === undefined ? '0' : sequence(input.after, true),
    limit: input.limit === undefined ? 100 : integer(input.limit, 1, 100, 'limit'),
  };
}

export function parseEvaluation(value: unknown): GeoEvaluation {
  const input = object(value, 'evaluation');
  const location = object(input.location, 'location');
  return { window: windowInput(input.window), location: { geometry: parseGeometry(location.geometry, true) } };
}
