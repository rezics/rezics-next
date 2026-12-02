import { expect, test } from 'bun:test';
import { loadGeoBasemap } from '../src/geo/geo-basemap.ts';

const manifestUrl = 'https://web.example/geo-basemap/manifest.json';

function release(version: string) {
  const prefix = 'versions/' + version + '/regions/tokyo';
  return {
    schemaVersion: 1,
    version,
    regions: [
      {
        id: 'tokyo',
        title: 'Tokyo',
        bounds: [139.2, 35.5, 139.9, 35.8],
        minZoom: 0,
        maxZoom: 14,
        path: prefix + '.pmtiles',
        stylePath: prefix + '.style.json',
      },
    ],
  };
}

function baseStyle() {
  return {
    version: 8,
    glyphs: '../fonts/{fontstack}/{range}.pbf',
    layers: [],
    sources: {
      basemap: { type: 'vector', url: 'pmtiles://./tokyo.pmtiles', attribution: '© OpenStreetMap contributors' },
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
