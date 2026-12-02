import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';

export const SPATIAL_POSITION_LIMIT = 512;

const frameLabelLimit = 160;
const unitLimit = 40;
const namespacePattern = '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$';
const timestampPattern =
  '^(\\d{4})-(\\d{2})-(\\d{2})T(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d{1,3})?(?:Z|[+-]\\d{2}:[0-5]\\d)$';
const namespaceExpression = new RegExp(namespacePattern);
const timestampExpression = new RegExp(timestampPattern);

export type SpatialFrameDefinition =
  | Readonly<{ kind: 'earth'; label: string; crs: 'OGC:CRS84'; dimensions: 2; unit: 'degree' }>
  | Readonly<{
      kind: 'cartesian';
      label: string;
      spaceId: string;
      epochId: string;
      dimensions: 2 | 3;
      unit: string;
    }>;

type Position = [number, number] | [number, number, number];
type PositionList = Position[];
type PolygonRings = PositionList[];

export type SpatialGeometry =
  | Readonly<{ type: 'Point'; coordinates: Position }>
  | Readonly<{ type: 'MultiPoint'; coordinates: PositionList }>
  | Readonly<{ type: 'LineString'; coordinates: PositionList }>
  | Readonly<{ type: 'MultiLineString'; coordinates: PositionList[] }>
  | Readonly<{ type: 'Polygon'; coordinates: PolygonRings }>
  | Readonly<{ type: 'MultiPolygon'; coordinates: PolygonRings[] }>;

export type SpatialValidity = Readonly<{ from?: string; until?: string }>;

export type SpatialSelector = Readonly<{
  geometry: SpatialGeometry;
  /** Earth distance in metres or Cartesian distance in the frame unit. Null records unknown uncertainty. */
  uncertainty: number | null;
  /** Inclusive lower bound and exclusive upper bound, where present. */
  validity?: SpatialValidity;
}>;

export class SpatialGeometryError extends Error {}

function invalid(message: string): never {
  throw new SpatialGeometryError(message);
}

function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid('Use a spatial object.');
  const prototype = Object.getPrototypeOf(value);
  if (
    (prototype !== Object.prototype && prototype !== null) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  ) {
    invalid('Use the declared spatial object properties.');
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number, name: string): string {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    value.trim() !== value ||
    value.length === 0 ||
    /[\p{Cc}\p{Cf}]/u.test(value)
  ) {
    invalid(`Provide a ${name} of 1 to ${max} characters.`);
  }
  return value;
}

function namespaceId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !namespaceExpression.test(value)) {
    invalid(`Provide a ${name} identifier of 1 to 128 characters.`);
  }
  return value;
}

export function validateSpatialFrameDefinition(value: unknown): SpatialFrameDefinition {
  const frame = object(value, ['kind', 'label', 'crs', 'spaceId', 'epochId', 'dimensions', 'unit']);
  const label = text(frame.label, frameLabelLimit, 'frame label');
  if (frame.kind === 'earth') {
    if (
      frame.crs !== 'OGC:CRS84' ||
      frame.dimensions !== 2 ||
      frame.unit !== 'degree' ||
      'spaceId' in frame ||
      'epochId' in frame
    ) {
      invalid('Use the two-dimensional Earth CRS84 frame in longitude and latitude degrees.');
    }
    return { kind: 'earth', label, crs: 'OGC:CRS84', dimensions: 2, unit: 'degree' };
  }
  if (frame.kind === 'cartesian') {
    if ((frame.dimensions !== 2 && frame.dimensions !== 3) || 'crs' in frame) {
      invalid('Declare a two- or three-dimensional Cartesian frame with its own space and epoch.');
    }
    return {
      kind: 'cartesian',
      label,
      spaceId: namespaceId(frame.spaceId, 'space'),
      epochId: namespaceId(frame.epochId, 'epoch'),
      dimensions: frame.dimensions,
      unit: text(frame.unit, unitLimit, 'frame unit'),
    };
  }
  return invalid('Choose an Earth or Cartesian frame.');
}

function coordinate(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) invalid('Use finite numeric coordinates.');
  return value;
}

function coordinates<T>(value: unknown, minimum: number, read: (value: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > SPATIAL_POSITION_LIMIT) {
    invalid('Use a coordinate array with the required shape and size.');
  }
  return Array.from(value, read);
}

function samePosition(first: Position, second: Position): boolean {
  return first[0] === second[0] && first[1] === second[1] && first[2] === second[2];
}

function orientation(a: Position, b: Position, c: Position): number {
  const determinant = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (!Number.isFinite(determinant)) invalid('Use polygon coordinates within a computable range.');
  return Math.sign(determinant);
}

function between(value: number, a: number, b: number): boolean {
  return Math.min(a, b) <= value && value <= Math.max(a, b);
}

function onSegment(point: Position, a: Position, b: Position): boolean {
  return between(point[0], a[0], b[0]) && between(point[1], a[1], b[1]);
}

function segmentsIntersect(a: Position, b: Position, c: Position, d: Position): boolean {
  const abc = orientation(a, b, c);
  const abd = orientation(a, b, d);
  const cda = orientation(c, d, a);
  const cdb = orientation(c, d, b);
  return (
    (abc * abd < 0 && cda * cdb < 0) ||
    (abc === 0 && onSegment(c, a, b)) ||
    (abd === 0 && onSegment(d, a, b)) ||
    (cda === 0 && onSegment(a, c, d)) ||
    (cdb === 0 && onSegment(b, c, d))
  );
}

function validateRing(ring: PositionList) {
  const edgeCount = ring.length - 1;
  if (!samePosition(ring[0]!, ring[edgeCount]!)) invalid('Close each polygon ring with its first position.');
  let area = false;
  for (let edge = 0; edge < edgeCount; edge += 1) {
    const start = ring[edge]!;
    const end = ring[edge + 1]!;
    const next = ring[(edge + 2) % edgeCount]!;
    const turn = orientation(start, end, next);
    if (samePosition(start, end) || (turn === 0 && (onSegment(start, end, next) || onSegment(next, start, end)))) {
      invalid('Use a continuous polygon boundary with distinct consecutive positions.');
    }
    area ||= turn !== 0;
    const endOfComparisons = edge === 0 ? edgeCount - 1 : edgeCount;
    for (let other = edge + 2; other < endOfComparisons; other += 1) {
      if (segmentsIntersect(start, end, ring[other]!, ring[other + 1]!)) {
        invalid('Use polygon rings whose edges meet only at consecutive positions.');
      }
    }
  }
  if (!area) invalid('Use polygon rings that enclose an area.');
}

/** The caller has already checked that the point is off the boundary. */
function insideRing(position: Position, ring: PositionList): boolean {
  let inside = false;
  for (let edge = 0; edge < ring.length - 1; edge += 1) {
    const start = ring[edge]!;
    const end = ring[edge + 1]!;
    const rises = start[1] <= position[1] && position[1] < end[1];
    const falls = end[1] <= position[1] && position[1] < start[1];
    if ((rises && orientation(start, end, position) > 0) || (falls && orientation(start, end, position) < 0)) {
      inside = !inside;
    }
  }
  return inside;
}

function ringsIntersect(first: PositionList, second: PositionList): boolean {
  for (let left = 0; left < first.length - 1; left += 1) {
    for (let right = 0; right < second.length - 1; right += 1) {
      if (segmentsIntersect(first[left]!, first[left + 1]!, second[right]!, second[right + 1]!)) return true;
    }
  }
  return false;
}

function validateHoles(rings: PolygonRings) {
  const outer = rings[0]!;
  for (let index = 1; index < rings.length; index += 1) {
    const hole = rings[index]!;
    if (ringsIntersect(outer, hole) || !insideRing(hole[0]!, outer)) {
      invalid('Place each polygon hole strictly inside its exterior ring.');
    }
    for (let prior = 1; prior < index; prior += 1) {
      const other = rings[prior]!;
      if (ringsIntersect(hole, other) || insideRing(hole[0]!, other) || insideRing(other[0]!, hole)) {
        invalid('Use separate polygon holes.');
      }
    }
  }
}

function validateGeometry(frame: SpatialFrameDefinition, value: unknown): SpatialGeometry {
  const geometry = object(value, ['type', 'coordinates']);
  let positionsRead = 0;

  function readPosition(raw: unknown): Position {
    positionsRead += 1;
    if (positionsRead > SPATIAL_POSITION_LIMIT) invalid(`Use at most ${SPATIAL_POSITION_LIMIT} coordinate positions.`);
    if (!Array.isArray(raw) || raw.length !== frame.dimensions)
      invalid('Match each position to the frame dimensionality.');
    const x = coordinate(raw[0]);
    const y = coordinate(raw[1]);
    if (frame.kind === 'earth' && (x < -180 || x > 180 || y < -90 || y > 90)) {
      invalid('Use longitude within ±180° and latitude within ±90°.');
    }
    return frame.dimensions === 2 ? [x, y] : [x, y, coordinate(raw[2])];
  }

  function readPath(raw: unknown, minimum: number): PositionList {
    const path = coordinates(raw, minimum, readPosition);
    if (!path.some((position) => !samePosition(position, path[0]!))) invalid('Use distinct positions for each path.');
    if (frame.kind === 'earth') {
      for (let index = 1; index < path.length; index += 1) {
        if (Math.abs(path[index]![0] - path[index - 1]![0]) > 180) {
          invalid('Split shapes crossing the antimeridian into separate parts.');
        }
      }
    }
    return path;
  }

  function readPolygon(raw: unknown): PolygonRings {
    if (frame.dimensions !== 2) invalid('Use a two-dimensional frame for polygon areas.');
    const rings = coordinates(raw, 1, (rawRing) => {
      const ring = readPath(rawRing, 4);
      validateRing(ring);
      return ring;
    });
    validateHoles(rings);
    return rings;
  }

  switch (geometry.type) {
    case 'Point':
      return { type: geometry.type, coordinates: readPosition(geometry.coordinates) };
    case 'MultiPoint':
      return { type: geometry.type, coordinates: coordinates(geometry.coordinates, 1, readPosition) };
    case 'LineString':
      return { type: geometry.type, coordinates: readPath(geometry.coordinates, 2) };
    case 'MultiLineString':
      return { type: geometry.type, coordinates: coordinates(geometry.coordinates, 1, (path) => readPath(path, 2)) };
    case 'Polygon':
      return { type: geometry.type, coordinates: readPolygon(geometry.coordinates) };
    case 'MultiPolygon':
      return { type: geometry.type, coordinates: coordinates(geometry.coordinates, 1, readPolygon) };
    default:
      return invalid('Use a supported point, line or polygon geometry.');
  }
}

function timestamp(value: unknown): string {
  const match = typeof value === 'string' ? timestampExpression.exec(value) : null;
  if (typeof value !== 'string' || !match || !Number.isFinite(Date.parse(value))) {
    invalid('Use a timestamp with a UTC offset and at most millisecond precision.');
  }
  const [, rawYear, rawMonth, rawDay] = match;
  const year = Number(rawYear);
  const month = Number(rawMonth);
  const day = Number(rawDay);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!daysInMonth || day < 1 || day > daysInMonth) invalid('Use an existing calendar date.');
  return value;
}

function validateValidity(value: unknown): SpatialValidity {
  const range = object(value, ['from', 'until']);
  const from = 'from' in range ? timestamp(range.from) : undefined;
  const until = 'until' in range ? timestamp(range.until) : undefined;
  if (!from && !until) invalid('Provide at least one time boundary.');
  if (from && until && Date.parse(from) >= Date.parse(until)) invalid('End spatial validity after it starts.');
  return { ...(from && { from }), ...(until && { until }) };
}

export function validateSpatialSelector(frame: SpatialFrameDefinition, value: unknown): SpatialSelector {
  const selector = object(value, ['geometry', 'uncertainty', 'validity']);
  const { uncertainty } = selector;
  if (uncertainty !== null && (typeof uncertainty !== 'number' || !Number.isFinite(uncertainty) || uncertainty < 0)) {
    invalid('Provide nonnegative uncertainty in the frame distance unit, or null when unknown.');
  }
  const geometry = validateGeometry(frame, selector.geometry);
  const validity = 'validity' in selector ? validateValidity(selector.validity) : undefined;
  return { geometry, uncertainty, ...(validity && { validity }) };
}

function describeGeometry(frame: SpatialFrameDefinition, geometry: SpatialGeometry): string {
  switch (geometry.type) {
    case 'Point': {
      const [x, y, z] = geometry.coordinates;
      return frame.kind === 'earth'
        ? `Longitude ${x}°, latitude ${y}°`
        : `x ${x}, y ${y}${z === undefined ? '' : `, z ${z}`} (${frame.unit})`;
    }
    case 'MultiPoint':
      return `Points (${geometry.coordinates.length} positions)`;
    case 'LineString':
      return `Line (${geometry.coordinates.length} positions)`;
    case 'MultiLineString':
      return `Lines (${geometry.coordinates.length} parts)`;
    case 'Polygon':
      return `Area (${geometry.coordinates[0]!.length - 1} exterior vertices)`;
    case 'MultiPolygon':
      return `Areas (${geometry.coordinates.length} parts)`;
  }
}

export function describeSpatialSelector(frame: SpatialFrameDefinition, selector: SpatialSelector): string {
  const uncertainty =
    selector.uncertainty === null
      ? 'uncertainty unknown'
      : `uncertainty ${selector.uncertainty} ${frame.kind === 'earth' ? 'm' : frame.unit}`;
  const details = [frame.label, describeGeometry(frame, selector.geometry), uncertainty];
  if (selector.validity?.from) details.push(`valid from ${selector.validity.from}`);
  if (selector.validity?.until) details.push(`valid until ${selector.validity.until}`);
  return details.join(' · ');
}

const closed = { additionalProperties: false } as const;

export function spatialFrameDefinitionSchema() {
  return memoizedValue(spatialFrameDefinitionSchema, () => {
    const label = t.String({ minLength: 1, maxLength: frameLabelLimit });
    const id = t.String({ pattern: namespacePattern });
    return t.Union([
      t.Object(
        {
          kind: t.Literal('earth'),
          label,
          crs: t.Literal('OGC:CRS84'),
          dimensions: t.Literal(2),
          unit: t.Literal('degree'),
        },
        closed,
      ),
      t.Object(
        {
          kind: t.Literal('cartesian'),
          label,
          spaceId: id,
          epochId: id,
          dimensions: t.Union([t.Literal(2), t.Literal(3)]),
          unit: t.String({ minLength: 1, maxLength: unitLimit }),
        },
        closed,
      ),
    ]);
  });
}

export function spatialSelectorSchema() {
  return memoizedValue(spatialSelectorSchema, () => {
    const number = t.Number();
    const position = t.Union([t.Tuple([number, number]), t.Tuple([number, number, number])]);
    const array = { maxItems: SPATIAL_POSITION_LIMIT };
    const nonempty = { minItems: 1, ...array };
    const points = t.Array(position, nonempty);
    const line = t.Array(position, { minItems: 2, ...array });
    const polygon = t.Array(t.Array(position, { minItems: 4, ...array }), nonempty);
    const time = t.String({ pattern: timestampPattern });
    return t.Object(
      {
        geometry: t.Union([
          t.Object({ type: t.Literal('Point'), coordinates: position }, closed),
          t.Object({ type: t.Literal('MultiPoint'), coordinates: points }, closed),
          t.Object({ type: t.Literal('LineString'), coordinates: line }, closed),
          t.Object({ type: t.Literal('MultiLineString'), coordinates: t.Array(line, nonempty) }, closed),
          t.Object({ type: t.Literal('Polygon'), coordinates: polygon }, closed),
          t.Object({ type: t.Literal('MultiPolygon'), coordinates: t.Array(polygon, nonempty) }, closed),
        ]),
        uncertainty: t.Union([t.Number({ minimum: 0 }), t.Null()]),
        validity: t.Optional(
          t.Object({ from: t.Optional(time), until: t.Optional(time) }, { minProperties: 1, ...closed }),
        ),
      },
      closed,
    );
  });
}
