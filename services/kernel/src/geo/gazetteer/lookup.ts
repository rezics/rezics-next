import { canonicalLanguageKey, chooseLabel } from '@rezics/definitions/language';
import { ProblemError, type FieldError } from '../../http/problem-error.ts';
import { routeOf } from '../../route/contract.ts';
import { normalizePlaceKey, type PlaceAddress, type PlaceKind, type PlaceVersion } from './contract.ts';

export { normalizePlaceKey as normalizePlaceLookupKey };

export const PLACE_LOOKUP_MAX_LIMIT = 100;
export const PLACE_LOOKUP_MAX_RADIUS_METERS = 100_000;
const DEFAULT_LIMIT = 20;
const QUERY_BYTES = 512;
const POSTAL_CODE_BYTES = 64;

export type PlaceCoordinate = readonly [longitude: number, latitude: number];

export type PlaceSearchInput = {
  query: string;
  postalCode?: string;
  parentSubjectId?: string;
  limit?: number;
  language?: string;
};

export type ReversePlaceInput = {
  coordinate: PlaceCoordinate;
  radiusMeters: number;
  limit?: number;
  language?: string;
};

export type LookupWindow<T> = { items: readonly T[]; partial: boolean };

export type TextPlaceMatch = {
  subjectId: string;
  versionId: string;
  match: 'name' | 'alias' | 'address' | 'postalCode';
  exact: boolean;
};

export type NearbyPlaceMatch = {
  subjectId: string;
  geometryVersionId: string;
  distanceMeters: number;
};

export type PlaceLookupPorts = {
  /** Seek adopted directory keys in exactness, match and Subject order. */
  findText(input: {
    key: string;
    postalCode?: string;
    parentSubjectId?: string;
    limit: number;
  }): Promise<LookupWindow<TextPlaceMatch>>;
  /** Seek currently selected geometry in distance and Subject order. */
  findNearby(input: {
    coordinate: PlaceCoordinate;
    radiusMeters: number;
    limit: number;
  }): Promise<LookupWindow<NearbyPlaceMatch>>;
  /** Read an adopted version only for a current, authorized Semantic identity. */
  readCurrent(subjectId: string): Promise<PlaceVersion | null>;
  /** Check the parent's current Semantic identity without needing an adopted place version. */
  canReadSubject(subjectId: string): Promise<boolean>;
};

export type PlaceLookupItem = {
  subjectId: string;
  versionId: string;
  kind: PlaceKind;
  name: string;
  parents: string[];
  address?: PlaceAddress;
  distanceMeters?: number;
};

export type PlaceLookupResult = {
  status: 'none' | 'matches' | 'ambiguous';
  items: PlaceLookupItem[];
  partial: boolean;
};

function invalid(pointer: string, code: FieldError['code']): never {
  throw new ProblemError('invalid_request', { errors: [{ pointer, code }] });
}

function lookupKey(value: string, pointer: string, bytes: number): string {
  if (typeof value !== 'string' || !value.isWellFormed()) invalid(pointer, 'invalid_format');
  if (value.length > bytes || Buffer.byteLength(value) > bytes) invalid(pointer, 'out_of_range');
  const key = normalizePlaceKey(value);
  if (/\p{Cc}/u.test(key)) invalid(pointer, 'invalid_format');
  if (Buffer.byteLength(key) > bytes) invalid(pointer, 'out_of_range');
  return key;
}

function lookupOptions(input: { limit?: number; language?: string }) {
  const limit = input.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > PLACE_LOOKUP_MAX_LIMIT) invalid('/limit', 'out_of_range');
  const language = input.language === undefined ? undefined : canonicalLanguageKey(input.language);
  if (language === null) invalid('/language', 'invalid_format');
  return { limit, language, scanLimit: Math.min(PLACE_LOOKUP_MAX_LIMIT, 4 * limit) };
}

function displayName(version: PlaceVersion, language: string | undefined): string | undefined {
  const primary = version.names.filter((name) => name.kind === 'primary');
  const names = primary.length ? primary : version.names;
  const labels = Object.create(null) as Record<string, string>;
  for (const { language, value } of names) labels[language] ??= value;
  return chooseLabel(labels, language === undefined ? [] : [language])?.value;
}

function lookupResult(items: PlaceLookupItem[], partial: boolean, approximate = false): PlaceLookupResult {
  const status = partial || approximate || items.length > 1 ? 'ambiguous' : items.length ? 'matches' : 'none';
  return { status, items, partial };
}

type LookupOptions = ReturnType<typeof lookupOptions>;
type PlaceMatch = TextPlaceMatch | NearbyPlaceMatch;
const matchOrder: Record<TextPlaceMatch['match'], number> = { address: 0, name: 1, alias: 2, postalCode: 3 };

function compareSubjects(first: PlaceMatch, second: PlaceMatch): number {
  return first.subjectId < second.subjectId ? -1 : first.subjectId === second.subjectId ? 0 : 1;
}

function compareText(first: TextPlaceMatch, second: TextPlaceMatch): number {
  return (
    Number(second.exact) - Number(first.exact) ||
    matchOrder[first.match] - matchOrder[second.match] ||
    compareSubjects(first, second)
  );
}

function compareDistance(first: NearbyPlaceMatch, second: NearbyPlaceMatch): number {
  return first.distanceMeters - second.distanceMeters || compareSubjects(first, second);
}

async function resolveMatches<T extends PlaceMatch>(
  ports: PlaceLookupPorts,
  window: LookupWindow<T>,
  compare: (first: T, second: T) => number,
  options: LookupOptions,
  parentSubjectId?: string,
): Promise<PlaceLookupResult> {
  if (window.items.length > options.scanLimit) throw new Error('Place lookup producer exceeded its read bound');

  const versions = new Map<string, PlaceVersion | null>();
  const visibleParents = new Map<string, boolean>();
  const emitted = new Set<string>();
  const items: PlaceLookupItem[] = [];
  let partial = window.partial;
  let approximate = false;

  for (const match of [...window.items].sort(compare)) {
    if (emitted.has(match.subjectId)) continue;
    if (!versions.has(match.subjectId)) versions.set(match.subjectId, await ports.readCurrent(match.subjectId));
    const version = versions.get(match.subjectId);
    if (!version || version.subjectId !== match.subjectId) continue;
    const versionMatches =
      'versionId' in match
        ? version.versionId === match.versionId
        : version.geometryVersionId === match.geometryVersionId;
    if (!versionMatches) {
      partial = true;
      continue;
    }
    if (parentSubjectId !== undefined && !version.parents.includes(parentSubjectId)) continue;
    if (items.length === options.limit) {
      partial = true;
      break;
    }
    const name = displayName(version, options.language);
    if (name === undefined) throw new Error('Adopted place has no display name');

    const parents: string[] = [];
    for (const parent of version.parents) {
      if (!visibleParents.has(parent)) visibleParents.set(parent, await ports.canReadSubject(parent));
      if (visibleParents.get(parent)) parents.push(parent);
    }
    if (parentSubjectId !== undefined && !parents.includes(parentSubjectId)) return lookupResult([], false);

    const distanceMeters = 'distanceMeters' in match ? match.distanceMeters : undefined;
    items.push({
      subjectId: version.subjectId,
      versionId: version.versionId,
      kind: version.kind,
      name,
      parents,
      ...(version.address === undefined ? {} : { address: version.address }),
      ...(distanceMeters === undefined ? {} : { distanceMeters }),
    });
    emitted.add(match.subjectId);
    approximate ||= 'exact' in match ? !match.exact : match.distanceMeters !== 0;
  }
  if (parentSubjectId !== undefined && !(await ports.canReadSubject(parentSubjectId))) return lookupResult([], false);
  return lookupResult(items, partial, approximate);
}

export async function searchPlaces(ports: PlaceLookupPorts, input: PlaceSearchInput): Promise<PlaceLookupResult> {
  const options = lookupOptions(input);
  const key = lookupKey(input.query, '/query', QUERY_BYTES);
  const postalCode =
    input.postalCode === undefined ? undefined : lookupKey(input.postalCode, '/postalCode', POSTAL_CODE_BYTES);
  if (postalCode === '') invalid('/postalCode', 'invalid_format');
  if (!key && postalCode === undefined) invalid('/query', 'required');

  const { parentSubjectId } = input;
  if (parentSubjectId !== undefined) {
    if (routeOf(parentSubjectId) === null) invalid('/parentSubjectId', 'invalid_format');
    if (!(await ports.canReadSubject(parentSubjectId))) return lookupResult([], false);
  }

  const window = await ports.findText({
    key,
    limit: options.scanLimit,
    ...(postalCode === undefined ? {} : { postalCode }),
    ...(parentSubjectId === undefined ? {} : { parentSubjectId }),
  });
  return resolveMatches(ports, window, compareText, options, parentSubjectId);
}

export async function reversePlaces(ports: PlaceLookupPorts, input: ReversePlaceInput): Promise<PlaceLookupResult> {
  const options = lookupOptions(input);
  const { coordinate, radiusMeters } = input;
  if (!Array.isArray(coordinate) || coordinate.length !== 2) invalid('/coordinate', 'invalid_format');
  const [longitude, latitude] = coordinate;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) invalid('/coordinate/0', 'out_of_range');
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) invalid('/coordinate/1', 'out_of_range');
  if (!Number.isFinite(radiusMeters) || radiusMeters < 1 || radiusMeters > PLACE_LOOKUP_MAX_RADIUS_METERS)
    invalid('/radiusMeters', 'out_of_range');

  const window = await ports.findNearby({ coordinate, radiusMeters, limit: options.scanLimit });
  if (window.items.length > options.scanLimit) throw new Error('Place lookup producer exceeded its read bound');
  const items = window.items.filter(
    ({ distanceMeters }) => Number.isFinite(distanceMeters) && distanceMeters >= 0 && distanceMeters <= radiusMeters,
  );
  return resolveMatches(ports, { ...window, items }, compareDistance, options);
}
