import type { Map as MapLibreMap } from 'maplibre-gl';

export const geoBasemapManifestPath = '/geo-basemap/manifest.json';
export const defaultGeoBasemapRegion = 'tokyo';
export type GeoBasemapStyle = ReturnType<MapLibreMap['getStyle']>;

const versionPattern = /^[a-z0-9][a-z0-9_-]{0,95}$/u;
const regionPattern = /^[a-z0-9][a-z0-9-]{0,63}$/u;

export type GeoBasemapRegion = {
  id: string;
  title: string;
  bounds: [west: number, south: number, east: number, north: number];
  minZoom: number;
  maxZoom: number;
  path: string;
  stylePath: string;
};

export type GeoBasemapViewport = {
  center: readonly [longitude: number, latitude: number];
  zoom: number;
  bounds?: Readonly<GeoBasemapRegion['bounds']>;
};

type GeoBasemapManifest = {
  version: string;
  regions: GeoBasemapRegion[];
};

type FetchOptions = { signal?: AbortSignal; fetch?: typeof fetch };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validRegion(version: string, region: unknown): region is GeoBasemapRegion {
  if (
    !record(region) ||
    typeof region.id !== 'string' ||
    !regionPattern.test(region.id) ||
    typeof region.title !== 'string' ||
    !region.title.trim() ||
    !Array.isArray(region.bounds) ||
    region.bounds.length !== 4 ||
    !region.bounds.every((coordinate) => Number.isFinite(coordinate)) ||
    typeof region.minZoom !== 'number' ||
    typeof region.maxZoom !== 'number' ||
    !Number.isInteger(region.minZoom) ||
    !Number.isInteger(region.maxZoom) ||
    region.minZoom < 0 ||
    region.maxZoom > 24 ||
    region.minZoom > region.maxZoom
  ) {
    return false;
  }
  const [west, south, east, north] = region.bounds as GeoBasemapRegion['bounds'];
  const prefix = 'versions/' + version + '/regions/' + region.id;
  return (
    west >= -180 &&
    east <= 180 &&
    west < east &&
    south >= -90 &&
    north <= 90 &&
    south < north &&
    region.path === prefix + '.pmtiles' &&
    region.stylePath === prefix + '.style.json'
  );
}

async function jsonFrom(url: URL, options: FetchOptions, cache: RequestCache): Promise<unknown> {
  const request = options.fetch ?? fetch;
  const response = await request(url, {
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    credentials: 'omit',
    redirect: 'error',
    cache,
  });
  if (!response.ok) throw new Error('Basemap asset is unavailable (' + response.status + ')');
  return response.json();
}

export async function loadGeoBasemapManifest(
  manifestUrl: string | URL,
  options: FetchOptions = {},
): Promise<GeoBasemapManifest> {
  const url = new URL(manifestUrl, globalThis.location?.origin);
  const manifest = await jsonFrom(url, options, 'no-cache');
  if (
    !record(manifest) ||
    manifest.schemaVersion !== 1 ||
    typeof manifest.version !== 'string' ||
    !versionPattern.test(manifest.version) ||
    !Array.isArray(manifest.regions) ||
    manifest.regions.length === 0
  ) {
    throw new Error('Invalid basemap manifest');
  }
  const { version } = manifest;
  const regions: GeoBasemapRegion[] = [];
  for (const region of manifest.regions as unknown[]) {
    if (!validRegion(version, region) || regions.some(({ id }) => id === region.id)) {
      throw new Error('Invalid or duplicate basemap region');
    }
    regions.push(region);
  }
  return { version, regions };
}

function overlap(start: number, end: number, otherStart: number, otherEnd: number) {
  return Math.max(0, Math.min(end, otherEnd) - Math.max(start, otherStart));
}

function coverage(region: GeoBasemapRegion, viewport: GeoBasemapViewport) {
  const [west, south, east, north] = region.bounds;
  if (!viewport.bounds) return (east - west) * (north - south);
  const [viewWest, viewSouth, viewEast, viewNorth] = viewport.bounds;
  const longitude =
    viewWest <= viewEast
      ? overlap(west, east, viewWest, viewEast)
      : overlap(west, east, viewWest, 180) + overlap(west, east, -180, viewEast);
  return longitude * overlap(south, north, viewSouth, viewNorth);
}

function selectRegion(
  regions: readonly GeoBasemapRegion[],
  viewport: GeoBasemapViewport,
): GeoBasemapRegion | undefined {
  const [longitude, latitude] = viewport.center;
  if (
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom < 0 ||
    (viewport.bounds && !viewport.bounds.every(Number.isFinite))
  )
    return undefined;

  const zoom = Math.floor(viewport.zoom);
  const covering = regions.filter(({ bounds: [west, south, east, north] }) => {
    const sameMeridian = (longitude === -180 && east === 180) || (longitude === 180 && west === -180);
    return latitude >= south && latitude <= north && (sameMeridian || (longitude >= west && longitude <= east));
  });
  const zoomGap = ({ minZoom, maxZoom }: GeoBasemapRegion) => Math.max(0, minZoom - zoom, zoom - maxZoom);
  return covering.sort((a, b) => zoomGap(a) - zoomGap(b) || coverage(b, viewport) - coverage(a, viewport))[0];
}

export async function loadGeoBasemap(
  manifestUrl: string | URL,
  selection: string | GeoBasemapViewport = defaultGeoBasemapRegion,
  options: FetchOptions = {},
): Promise<{ version: string; region: GeoBasemapRegion; style: GeoBasemapStyle }> {
  const manifest = await loadGeoBasemapManifest(manifestUrl, options);
  const region =
    typeof selection === 'string'
      ? manifest.regions.find(({ id }) => id === selection)
      : selectRegion(manifest.regions, selection);
  if (!region) {
    throw new Error(
      typeof selection === 'string' ? 'Unknown basemap region ' + selection : 'No basemap covers this viewport',
    );
  }

  const baseUrl = new URL(manifestUrl, globalThis.location?.origin);
  const styleUrl = new URL(region.stylePath, baseUrl);
  const style = await jsonFrom(styleUrl, options, 'default');
  const glyphTemplate = '../fonts/{fontstack}/{range}.pbf';
  if (
    !record(style) ||
    style.version !== 8 ||
    !Array.isArray(style.layers) ||
    style.glyphs !== glyphTemplate ||
    style.sprite !== undefined ||
    !record(style.sources) ||
    Object.keys(style.sources).length !== 1 ||
    !record(style.sources.basemap) ||
    style.sources.basemap.type !== 'vector' ||
    style.sources.basemap.url !== 'pmtiles://./' + region.id + '.pmtiles' ||
    style.sources.basemap.tiles !== undefined ||
    typeof style.sources.basemap.attribution !== 'string' ||
    !style.sources.basemap.attribution.trim()
  ) {
    throw new Error('Invalid style for basemap region ' + region.id);
  }

  const source = {
    ...style.sources.basemap,
    url: 'pmtiles://' + new URL(region.path, baseUrl).href,
  };
  return {
    version: manifest.version,
    region,
    style: {
      ...style,
      sources: { basemap: source },
      glyphs: new URL('../fonts/', styleUrl).href + '{fontstack}/{range}.pbf',
    } as unknown as GeoBasemapStyle,
  };
}
