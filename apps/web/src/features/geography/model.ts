import type {
  BoundingBox,
  EarthGeometry,
  GeoWindow as NativeGeoWindow,
  GeoScopedClusterRequest,
  Position,
} from '@rezics/geo-contract';
import type { GeoBasemapViewport } from '../../geo/geo-basemap';
import type { GeoMapCamera, MapCanvasProps } from './map-canvas';
import type { GeoClusterReply } from './use-scoped-geo-clusters';

export const geoLayers = ['all', 'cities', 'areas', 'places', 'events', 'other'] as const;
export type GeoLayer = (typeof geoLayers)[number];
export type GeoPoint = Position;
export type GeoBox = BoundingBox;

export const geographySearchCursorLimit = 4864;
export const geoAreaCursorLimit = 32768;
export const geoQueryLimit = 120;

export type GeoSearch = {
  searchVisit?: string;
  q?: string;
  subject?: string;
  area?: string;
  zone?: string;
  layer?: GeoLayer;
  bounds?: string;
  lon?: number;
  lat?: number;
  z?: number;
  selected?: string;
  cursor?: string;
};
export type GeoWindow = Extract<NativeGeoWindow, { kind: 'viewport' | 'radius' }>;
export type GeoQuery = {
  searchVisit?: string;
  search: Pick<GeoSearch, 'q' | 'subject' | 'area' | 'zone' | 'layer'>;
  window: GeoWindow;
  cursor?: string;
};
export function hasAreaBoundary(type: string, geometry: EarthGeometry) {
  return type === 'schema:AdministrativeArea' && (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon');
}

export type GeoRow = {
  areaBoundary?: boolean;
  id: string;
  subjectId: string;
  label: string;
  kind: Exclude<GeoLayer, 'all'>;
  geometry: EarthGeometry;
  accuracyMeters: number | null;
  distanceMeters?: number;
};
export type GeoPage = { items: readonly GeoRow[]; next: string | null };
export type GeoArea = { subjectId: string; label: string; description?: string };
export type GeoSource = { label: string; href?: string; citation?: string };
export type GeoDetails = {
  address?: readonly string[];
  areas: readonly GeoArea[];
  nextAreaCursor?: string;
  sources: readonly GeoSource[];
};
export type GeoReply<T> = { state: 'ready'; data: T } | { state: 'denied' | 'unavailable'; restart?: true };

export type GeoReaderPort = {
  query: (query: GeoQuery, signal: AbortSignal) => Promise<GeoReply<GeoPage>>;
  clusters?: (query: GeoQuery, criteria: GeoScopedClusterRequest, signal: AbortSignal) => Promise<GeoClusterReply>;
  details: (row: GeoRow, signal: AbortSignal, zone?: string, areaCursor?: string) => Promise<GeoReply<GeoDetails>>;
  basemap: (signal: AbortSignal, selection?: GeoBasemapViewport) => Promise<Exclude<MapCanvasProps['style'], string>>;
};

export const worldBounds: GeoBox = [-180, -90, 180, 90];
export const defaultGeoCamera = { longitude: 0, latitude: 24, zoom: 1 } as const;

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

function identity(value: unknown): string | undefined {
  return typeof value === 'string' && uuid.test(value) ? value.toLowerCase() : undefined;
}

function boundedNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  if (typeof value === 'string' && !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(value)) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
}

export function parseGeoBox(value: unknown): GeoBox | undefined {
  if (typeof value !== 'string' || value.length > 100) return undefined;
  const parts = value.split(',');
  if (parts.length !== 4) return undefined;
  const west = boundedNumber(parts[0], -180, 180);
  const south = boundedNumber(parts[1], -90, 90);
  const east = boundedNumber(parts[2], -180, 180);
  const north = boundedNumber(parts[3], -90, 90);
  if (west === undefined || south === undefined || east === undefined || north === undefined || south >= north)
    return undefined;
  return west !== east && west - east !== 360 ? [west, south, east, north] : undefined;
}

export function geoSearch(raw: Record<string, unknown>): GeoSearch {
  const search: GeoSearch = {};
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, geoQueryLimit) : '';
  if (q) search.q = q;
  if (typeof raw.searchVisit === 'string' && raw.searchVisit) search.searchVisit = raw.searchVisit;
  for (const key of ['subject', 'area', 'zone', 'selected'] as const) {
    const id = identity(raw[key]);
    if (id) search[key] = id;
  }
  const layer = geoLayers.find((value) => value === raw.layer);
  if (layer && layer !== 'all') search.layer = layer;
  const cursorLimit = search.searchVisit || search.q || search.area || search.layer ? geographySearchCursorLimit : 4096;
  if (typeof raw.cursor === 'string' && raw.cursor.length > 0 && raw.cursor.length <= cursorLimit)
    search.cursor = raw.cursor;
  const bounds = parseGeoBox(raw.bounds);
  if (bounds) search.bounds = encodeGeoBox(bounds);
  const lon = boundedNumber(raw.lon, -180, 180);
  const lat = boundedNumber(raw.lat, -85, 85);
  const z = boundedNumber(raw.z, 0, 22);
  if (lon !== undefined && lat !== undefined && z !== undefined) Object.assign(search, { lon, lat, z });
  return search;
}

export function encodeGeoBox(bbox: GeoBox): string {
  return bbox.map((value) => Number(value.toFixed(6))).join(',');
}

export function geoAddress(search: GeoSearch, locale: string): string {
  const address = geoSearch(search);
  const params = new URLSearchParams(address.searchVisit);
  if (address.searchVisit) {
    params.set('searchVisit', '1');
    for (const key of ['lon', 'lat', 'z', 'selected'] as const) {
      if (address[key] !== undefined) params.set(key, String(address[key]));
    }
    if (address.cursor) params.set('mapCursor', address.cursor);
  } else {
    for (const [key, value] of Object.entries(address)) params.set(key, String(value));
  }
  const query = params.toString();
  return `/${locale}/geography${query ? `?${query}` : ''}`;
}

export function subjectMap(row: GeoRow, zone?: string): GeoSearch {
  return { subject: row.subjectId, selected: row.id, ...(zone ? { zone } : {}) };
}

export function withoutGeoCursor({ cursor: _cursor, ...address }: GeoSearch): GeoSearch {
  return address;
}

export type GeoFilterChange = 'clear' | { q: string } | { layer: GeoLayer } | { bounds: string } | { area: string };

/** Changing the search retires selection and continuation. Only an area jump also resets the camera. */
export function changeGeoFilters(
  search: GeoSearch,
  change: GeoFilterChange,
  fixedScope: boolean,
): GeoSearch | undefined {
  if (search.searchVisit) return;
  const { lon, lat, z, subject, zone, q, layer } = search;
  const pinned = fixedScope || zone !== undefined;
  if (change === 'clear') return geoSearch({ lon, lat, z, zone, subject: pinned ? subject : undefined });
  if ('q' in change || 'layer' in change) {
    const { selected: _selected, cursor: _cursor, ...criteria } = search;
    const next = geoSearch({ ...criteria, ...change });
    // A pan is not a geographic filter. Only an explicit window or fixed scope limits a new place search.
    if (next.q && next.q !== q && !pinned && !subject && !next.bounds) {
      delete next.lon;
      delete next.lat;
      delete next.z;
    }
    return next;
  }
  if (pinned) return;
  if ('area' in change) return geoSearch({ area: change.area });
  return geoSearch({ lon, lat, z, q, layer, bounds: change.bounds });
}

export function queryForSearch(search: GeoSearch): GeoQuery {
  const { q, subject, area, zone, layer } = search;
  const filters: GeoQuery['search'] = {};
  if (!search.searchVisit) {
    if (q !== undefined) filters.q = q;
    if (subject !== undefined) filters.subject = subject;
    if (area !== undefined) filters.area = area;
    if (zone !== undefined) filters.zone = zone;
    if (layer !== undefined) filters.layer = layer;
  }
  return {
    search: filters,
    ...(search.searchVisit ? { searchVisit: search.searchVisit } : {}),
    window: { kind: 'viewport', bbox: parseGeoBox(search.bounds) ?? worldBounds },
    ...(search.cursor ? { cursor: search.cursor } : {}),
  };
}

export function pointForDirections(geometry: EarthGeometry): GeoPoint | undefined {
  if (geometry.type !== 'Point') return undefined;
  const [lon, lat] = geometry.coordinates;
  return typeof lon === 'number' && typeof lat === 'number' ? [lon, lat] : undefined;
}

export function externalGeoHref(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

export function internalGeoHref(value: string): string | undefined {
  return value.startsWith('/') && !value.startsWith('//') && !/[\\\u0000-\u0020\u007f]/u.test(value)
    ? value
    : undefined;
}

function positions(geometry: EarthGeometry): readonly Position[] {
  switch (geometry.type) {
    case 'Point':
      return [geometry.coordinates];
    case 'MultiPolygon':
      return geometry.coordinates.flat(2);
    case 'Polygon':
    case 'MultiLineString':
      return geometry.coordinates.flat();
    default:
      return geometry.coordinates;
  }
}

export function cameraForGeometry(geometries: readonly EarthGeometry[]): GeoMapCamera {
  const longitudes = new Set<number>();
  let south = 90;
  let north = -90;
  for (const geometry of geometries) {
    for (const [longitude, latitude] of positions(geometry)) {
      longitudes.add(longitude < 0 ? longitude + 360 : longitude);
      south = Math.min(south, latitude);
      north = Math.max(north, latitude);
    }
  }
  const sorted = [...longitudes].sort((a, b) => a - b);
  const first = sorted[0];
  if (first === undefined) return defaultGeoCamera;

  // Frame the shorter arc even when this page straddles the antimeridian.
  let west = first;
  let largestGap = 0;
  for (const [index, current] of sorted.entries()) {
    const next = sorted[index + 1] ?? first + 360;
    if (next - current <= largestGap) continue;
    largestGap = next - current;
    west = next;
  }
  const width = 360 - largestGap;
  const longitude = ((west + width / 2 + 180) % 360) - 180;
  const latitude = Math.max(-85, Math.min(85, (south + north) / 2));
  const height = (north - south) / Math.cos((latitude * Math.PI) / 180);
  const zoom = Math.max(0, Math.min(11, Math.log2(145 / Math.max(width, height))));
  return { longitude, latitude, zoom };
}
