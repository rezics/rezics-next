import { expect, test } from 'bun:test';
import { loadGeoBasemap } from '../src/geo/geo-basemap.ts';

const manifestUrl = 'https://web.example/geo-basemap/manifest.json';

function region(version: string, id: string, bounds: number[], maxZoom: number) {
  const prefix = 'versions/' + version + '/regions/' + id;
  return { id, title: id, bounds, minZoom: 0, maxZoom, path: prefix + '.pmtiles', stylePath: prefix + '.style.json' };
}

function release(version: string) {
  return {
    schemaVersion: 1,
    version,
    regions: [region(version, 'tokyo', [139.2, 35.5, 139.9, 35.8], 14)],
  };
}

function baseStyle(id = 'tokyo') {
  return {
    version: 8,
    glyphs: '../fonts/{fontstack}/{range}.pbf',
    layers: [],
    sources: {
      basemap: { type: 'vector', url: 'pmtiles://./' + id + '.pmtiles', attribution: '© OpenStreetMap contributors' },
    },
  };
}

test('loads each manifest version and reuses its matching style, archive, and glyph URLs', async () => {
  let current = 'first';
  const requests: { url: string; cache: string | undefined; credentials: string | undefined }[] = [];
  const fetcher = (async (input: URL, request?: RequestInit) => {
    requests.push({ url: input.href, cache: request?.cache, credentials: request?.credentials });
    return Response.json(input.href === manifestUrl ? release(current) : baseStyle());
  }) as typeof fetch;
  const older = await loadGeoBasemap(manifestUrl, 'tokyo', { fetch: fetcher });
  current = 'second';
  const newer = await loadGeoBasemap(manifestUrl, 'tokyo', { fetch: fetcher });
  expect(older.style.sources.basemap).toMatchObject({
    url: 'pmtiles://https://web.example/geo-basemap/versions/first/regions/tokyo.pmtiles',
    attribution: '© OpenStreetMap contributors',
  });
  expect(newer.style.sources.basemap).toMatchObject({
    url: 'pmtiles://https://web.example/geo-basemap/versions/second/regions/tokyo.pmtiles',
  });
  expect(newer.style.glyphs).toBe('https://web.example/geo-basemap/versions/second/fonts/{fontstack}/{range}.pbf');
  expect(requests.map(({ url, cache }) => [url, cache])).toEqual([
    [manifestUrl, 'no-cache'],
    ['https://web.example/geo-basemap/versions/first/regions/tokyo.style.json', 'default'],
    [manifestUrl, 'no-cache'],
    ['https://web.example/geo-basemap/versions/second/regions/tokyo.style.json', 'default'],
  ]);
  expect(requests.every(({ credentials }) => credentials === 'omit')).toBeTrue();
});

test('fails closed when a style references an archive outside the selected release', async () => {
  const fetcher = (async (input: URL) => {
    if (input.href === manifestUrl) return Response.json(release('first'));
    const style = baseStyle();
    style.sources.basemap.url = 'pmtiles://https://other.example/another.pmtiles';
    return Response.json(style);
  }) as typeof fetch;
  await expect(loadGeoBasemap(manifestUrl, 'tokyo', { fetch: fetcher })).rejects.toThrow('Invalid style');
});

test('picks a published archive for the requested zoom and geographic viewport', async () => {
  const manifest = release('first');
  manifest.regions.push(
    region('first', 'japan', [122.85, 20.3, 154.05, 45.65], 7),
    region('first', 'taipei', [121.42, 24.96, 121.66, 25.19], 14),
  );
  const loaded: string[] = [];
  const fetcher = (async (url: URL) => {
    if (url.href === manifestUrl) return Response.json(manifest);
    const selected = manifest.regions.find(({ stylePath }) => new URL(stylePath, manifestUrl).href === url.href)!;
    loaded.push(selected.id);
    return Response.json(baseStyle(selected.id));
  }) as typeof fetch;
  const options = { fetch: fetcher };

  const broad = await loadGeoBasemap(
    manifestUrl,
    { center: [139.5, 35.7], zoom: 6, bounds: [130, 30, 145, 40] },
    options,
  );
  const dense = await loadGeoBasemap(manifestUrl, { center: [139.5, 35.7], zoom: 14 }, options);
  const taipei = await loadGeoBasemap(manifestUrl, { center: [121.52, 25.03], zoom: 14 }, options);
  expect(broad.region.id).toBe('japan');
  expect(dense.region.id).toBe('tokyo');
  expect(taipei.region.id).toBe('taipei');
  expect(taipei.style.sources.basemap).toMatchObject({
    url: 'pmtiles://https://web.example/geo-basemap/versions/first/regions/taipei.pmtiles',
  });
  await expect(loadGeoBasemap(manifestUrl, { center: [0, 0], zoom: 6 }, options)).rejects.toThrow(
    'No basemap covers this viewport',
  );
  expect(loaded).toEqual(['japan', 'tokyo', 'taipei']);
});

test('compares coverage on both sides of an antimeridian viewport', async () => {
  const manifest = release('first');
  manifest.regions.push(
    region('first', 'east', [177, -22, 180, -12], 11),
    region('first', 'west', [-180, -22, -174, -12], 11),
  );
  const fetcher = (async (url: URL) =>
    Response.json(url.href === manifestUrl ? manifest : baseStyle('west'))) as typeof fetch;
  const result = await loadGeoBasemap(
    manifestUrl,
    { center: [180, -17], zoom: 6, bounds: [179, -20, -176, -14] },
    { fetch: fetcher },
  );
  expect(result.region.id).toBe('west');
});
