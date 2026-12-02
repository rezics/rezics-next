import { createHash } from 'node:crypto';
import { isDeepStrictEqual, parseArgs } from 'node:util';

const pmtilesPackage = 'pmtiles@4.5.0';
const maxLatitude = 85.05112878;
const tilePixels = 512;
const headerBytes = 127;
const archiveDigestTimeoutMs = 120_000;
const glyphTemplate = '../fonts/{fontstack}/{range}.pbf';
const sampleGlyphRanges = ['0-255', '19968-20223'];

interface Asset {
  path: string;
  bytes: number;
  sha256: string;
}

interface Region extends Asset {
  id: string;
  bounds: [west: number, south: number, east: number, north: number];
  minZoom: number;
  maxZoom: number;
  stylePath: string;
}

interface Viewport {
  label: string;
  longitude: number;
  latitude: number;
  zoom: number;
}

interface Source {
  getKey(): string;
  getBytes(
    offset: number,
    length: number,
    signal?: AbortSignal,
    etag?: string,
  ): Promise<{ data: ArrayBuffer; etag: string; cacheControl: string }>;
}

interface Archive {
  getHeader(): Promise<{ minZoom: number; maxZoom: number; tileType: number }>;
  getZxy(z: number, x: number, y: number): Promise<{ data: ArrayBuffer } | undefined>;
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function object(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object');
  return value as Record<string, unknown>;
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]*$/i.test(value);
}

function zoom(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 26;
}

function regionRecord(value: unknown, version: string): Region {
  const { id, bounds, minZoom, maxZoom, path, stylePath, bytes, sha256 } = object(value);
  check(identifier(id), 'Invalid region ID');
  check(Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite), 'Invalid region bounds');
  const [west, south, east, north] = bounds as Region['bounds'];
  check(
    west >= -180 && east <= 180 && west < east && south >= -maxLatitude && north <= maxLatitude && south < north,
    'Invalid region extent',
  );
  check(zoom(minZoom) && zoom(maxZoom) && minZoom <= maxZoom, 'Invalid region zoom range');
  check(path === `versions/${version}/regions/${id}.pmtiles`, 'Invalid immutable archive path');
  check(stylePath === `versions/${version}/regions/${id}.style.json`, 'Invalid immutable style path');
  check(typeof bytes === 'number' && Number.isSafeInteger(bytes) && bytes >= headerBytes, 'Invalid archive length');
  check(typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256), 'Invalid archive SHA-256');
  return { id, bounds: [west, south, east, north], minZoom, maxZoom, path, stylePath, bytes, sha256 };
}

function cacheControl(response: Response, immutable: boolean): string {
  const header = response.headers.get('cache-control') ?? '';
  const directives = header
    .toLowerCase()
    .split(',')
    .map((value) => value.trim());
  const required = immutable ? ['public', 'max-age=31536000', 'immutable'] : ['no-cache'];
  const forbidden = immutable ? ['private', 'no-cache', 'no-store', 's-maxage'] : ['immutable', 's-maxage'];
  check(
    required.every((value) => directives.includes(value)) &&
      forbidden.every((value) => !directives.some((directive) => directive.split('=')[0] === value)),
    `Unexpected Cache-Control at ${response.url}: ${header}`,
  );
  return header;
}

function strongEtag(response: Response): string {
  const etag = response.headers.get('etag');
  check(etag && /^"[^"]+"$/.test(etag), `Expected a strong ETag at ${response.url}`);
  return etag;
}

async function request(url: URL, expected: number, init: RequestInit = {}, timeoutMs = 15_000): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: init.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
  });
  if (response.status === expected) return response;
  await response.body?.cancel();
  throw new Error(`${response.status} at ${url}, expected ${expected}`);
}

async function readManifest(url: URL, expectedVersion?: string, immutable = false) {
  const response = await request(url, 200);
  cacheControl(response, immutable);
  const etag = strongEtag(response);
  const document: unknown = await response.json();
  const { schemaVersion, version, regions, assets, sources, attribution } = object(document);
  check(schemaVersion === 1 && identifier(version), `Invalid manifest at ${url}`);
  check(
    !expectedVersion || version === expectedVersion,
    `Manifest at ${url} names ${version}, expected ${expectedVersion}`,
  );
  check(Array.isArray(regions) && regions.length > 0, `No regions in manifest at ${url}`);
  const parsedRegions = regions.map((region) => regionRecord(region, version));
  check(
    new Set(parsedRegions.map(({ id }) => id)).size === parsedRegions.length,
    `Duplicate regions in manifest at ${url}`,
  );
  const prefix = `versions/${version}/`;
  check(Array.isArray(assets), `No assets in manifest at ${url}`);
  const listedAssets = new Map<string, Asset>();
  for (const value of assets as unknown[]) {
    const { path, bytes, sha256 } = object(value);
    check(
      typeof path === 'string' &&
        path.startsWith(prefix) &&
        !listedAssets.has(path) &&
        typeof bytes === 'number' &&
        Number.isSafeInteger(bytes) &&
        bytes >= 0 &&
        typeof sha256 === 'string' &&
        /^[a-f0-9]{64}$/u.test(sha256),
      `Invalid or duplicate asset in manifest at ${url}`,
    );
    listedAssets.set(path, { path, bytes, sha256 });
  }
  const { fontstack } = object(object(sources).glyphs);
  check(
    typeof fontstack === 'string' &&
      fontstack.trim() &&
      !/[\\/\u0000-\u001f\u007f]/u.test(fontstack) &&
      fontstack !== '.' &&
      fontstack !== '..',
    `Invalid glyph fontstack in manifest at ${url}`,
  );
  const { text, url: attributionUrl } = object(attribution);
  check(
    typeof text === 'string' &&
      text.trim() &&
      typeof attributionUrl === 'string' &&
      attributionUrl.startsWith('https://'),
    `Invalid attribution in manifest at ${url}`,
  );
  return {
    version,
    regions: parsedRegions,
    document,
    etag,
    prefix,
    assets: listedAssets,
    fontstack,
    text,
    attributionUrl,
  };
}

async function verifyNotModified(url: URL, etag: string, immutable: boolean): Promise<void> {
  const response = await request(url, 304, { headers: { 'If-None-Match': etag, 'Accept-Encoding': 'identity' } });
  cacheControl(response, immutable);
  check(strongEtag(response) === etag, `Conditional ETag changed at ${url}`);
}

async function verifyAsset(
  baseUrl: URL,
  manifest: Awaited<ReturnType<typeof readManifest>>,
  path: string,
  mime: string,
) {
  const asset = manifest.assets.get(path);
  check(asset && asset.bytes > 0, `Missing asset ${path} in manifest`);
  const url = new URL(path.split('/').map(encodeURIComponent).join('/'), baseUrl);
  const response = await request(url, 200, { headers: { 'Accept-Encoding': 'identity' } });
  try {
    const cache = cacheControl(response, true);
    const etag = strongEtag(response);
    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    check(contentType === mime, `Unexpected Content-Type at ${url}: ${contentType}`);
    const encoding = response.headers.get('content-encoding');
    check(!encoding || encoding.toLowerCase() === 'identity', `Unexpected wire encoding at ${url}`);
    const length = response.headers.get('content-length');
    check(!length || length === String(asset.bytes), `Asset length disagrees with the manifest at ${url}`);
    const body = await response.arrayBuffer();
    check(body.byteLength === asset.bytes, `Asset byte count disagrees with the manifest at ${url}`);
    check(
      createHash('sha256').update(new Uint8Array(body)).digest('hex') === asset.sha256,
      `Asset SHA-256 disagrees with the manifest at ${url}`,
    );
    await verifyNotModified(url, etag, true);
    return { body, evidence: { ...asset, etag, contentType, cacheControl: cache } };
  } catch (error) {
    if (!response.bodyUsed) await response.body?.cancel();
    throw error;
  }
}

async function verifyStyleAssets(baseUrl: URL, manifest: Awaited<ReturnType<typeof readManifest>>, regions: Region[]) {
  const styles = [];
  for (const region of regions) {
    const { body, evidence } = await verifyAsset(baseUrl, manifest, region.stylePath, 'application/json');
    const style = object(JSON.parse(new TextDecoder().decode(body)));
    const sources = object(style.sources);
    const source = object(sources.basemap);
    check(
      style.version === 8 &&
        style.glyphs === glyphTemplate &&
        style.sprite === undefined &&
        Object.keys(sources).length === 1 &&
        source.type === 'vector' &&
        source.url === `pmtiles://./${region.id}.pmtiles` &&
        source.tiles === undefined &&
        isDeepStrictEqual(source.bounds, region.bounds) &&
        source.minzoom === region.minZoom &&
        source.maxzoom === region.maxZoom &&
        typeof source.attribution === 'string' &&
        source.attribution.includes(manifest.text) &&
        source.attribution.includes(manifest.attributionUrl),
      `Style disagrees with the release manifest at ${region.stylePath}`,
    );
    const layers = style.layers;
    check(
      Array.isArray(layers) &&
        layers.some((layer: unknown) => {
          const { type, layout } = object(layer);
          if (type !== 'symbol' || !layout) return false;
          const fonts = object(layout)['text-font'];
          return Array.isArray(fonts) && fonts.includes(manifest.fontstack);
        }),
      `Style does not use the released ${manifest.fontstack} glyphs at ${region.stylePath}`,
    );
    styles.push({ region: region.id, ...evidence });
  }

  const glyphs = [];
  for (const range of sampleGlyphRanges) {
    const path = `${manifest.prefix}fonts/${manifest.fontstack}/${range}.pbf`;
    const { body, evidence } = await verifyAsset(baseUrl, manifest, path, 'application/x-protobuf');
    // The pinned MapLibre font files start with the Protobuf font-stack field.
    check(new Uint8Array(body)[0] === 0x0a, `Expected a glyph stack in ${path}`);
    glyphs.push({ range, ...evidence });
  }
  return { styles, glyphs };
}

async function readRange(
  url: URL,
  size: number,
  etag: string,
  start: number,
  end: number,
  options: { range?: string; ifRange?: string; signal?: AbortSignal | undefined } = {},
) {
  const range = options.range ?? `bytes=${start}-${end}`;
  const headers = new Headers({ Range: range, 'Accept-Encoding': 'identity' });
  if (options.ifRange) headers.set('If-Range', options.ifRange);
  const response = await request(url, 206, { headers, signal: options.signal ?? null });
  try {
    const immutableCache = cacheControl(response, true);
    check(strongEtag(response) === etag, `Partial response ETag changed at ${url}`);
    check(
      response.headers.get('content-range') === `bytes ${start}-${end}/${size}`,
      `Invalid Content-Range for ${range} at ${url}`,
    );
    const encoding = response.headers.get('content-encoding');
    check(!encoding || encoding.toLowerCase() === 'identity', `Unexpected wire encoding for ${range} at ${url}`);
    const length = end - start + 1;
    const declaredLength = response.headers.get('content-length');
    check(!declaredLength || declaredLength === String(length), `Incorrect Content-Length for ${range} at ${url}`);
    const data = await response.arrayBuffer();
    check(data.byteLength === length, `Incorrect byte count for ${range} at ${url}`);
    return { data, etag, cacheControl: immutableCache };
  } catch (error) {
    if (!response.bodyUsed) await response.body?.cancel();
    throw error;
  }
}

async function verifyArchive(url: URL, size: number, full = true): Promise<string> {
  const head = await request(url, 200, { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } });
  cacheControl(head, true);
  const etag = strongEtag(head);
  check(head.headers.get('accept-ranges')?.toLowerCase() === 'bytes', `Missing Accept-Ranges: bytes at ${url}`);
  check(head.headers.get('content-length') === String(size), `Archive length disagrees with the manifest at ${url}`);
  const { data } = await readRange(url, size, etag, 0, headerBytes - 1, { ifRange: etag });
  const signature = new TextDecoder().decode(data.slice(0, 7));
  check(signature === 'PMTiles' && new Uint8Array(data)[7] === 3, `Expected a PMTiles v3 archive at ${url}`);

  if (full) {
    await verifyNotModified(url, etag, true);
    const suffix = await readRange(url, size, etag, size - 1, size - 1, { range: 'bytes=-1' });
    const open = await readRange(url, size, etag, size - 1, size - 1, { range: `bytes=${size - 1}-` });
    check(isDeepStrictEqual(suffix.data, open.data), `Suffix and open byte ranges disagree at ${url}`);
    const unsatisfiable = await request(url, 416, { headers: { Range: `bytes=${size}-` } });
    await unsatisfiable.body?.cancel();
    check(unsatisfiable.headers.get('content-range') === `bytes */${size}`, `Invalid 416 Content-Range at ${url}`);
    const staleEtag = etag.replace(/"$/, '.stale"');
    const stale = await request(url, 200, {
      headers: { Range: 'bytes=0-0', 'If-Range': staleEtag, 'Accept-Encoding': 'identity' },
    });
    await stale.body?.cancel();
    cacheControl(stale, true);
    check(
      !stale.headers.has('content-range') &&
        stale.headers.get('content-length') === String(size) &&
        strongEtag(stale) === etag,
      `Invalid full response to stale If-Range at ${url}`,
    );
    const rejected = await request(url, 412, { method: 'HEAD', headers: { 'If-Match': staleEtag } });
    check(strongEtag(rejected) === etag, `Invalid current ETag on failed precondition at ${url}`);
  }
  return etag;
}

async function verifyArchiveDigests(
  baseUrl: URL,
  manifest: Awaited<ReturnType<typeof readManifest>>,
  archives: Iterable<{ region: Region; etag: string }>,
) {
  const results = [];
  for (const { region, etag } of archives) {
    const { id, path } = region;
    const expected = manifest.assets.get(path);
    check(
      expected?.bytes === region.bytes && expected.sha256 === region.sha256,
      `Archive disagrees with the release asset list at ${path}`,
    );
    const url = new URL(path, baseUrl);
    const response = await request(
      url,
      200,
      { headers: { 'Accept-Encoding': 'identity', 'If-Match': etag } },
      archiveDigestTimeoutMs,
    );
    try {
      const cache = cacheControl(response, true);
      const encoding = response.headers.get('content-encoding');
      const length = response.headers.get('content-length');
      check(strongEtag(response) === etag, `Archive ETag changed during digest verification at ${url}`);
      check(!response.headers.has('content-range'), `Expected a complete archive at ${url}`);
      check(!encoding || encoding.toLowerCase() === 'identity', `Unexpected archive encoding at ${url}`);
      check(!length || length === String(region.bytes), `Archive Content-Length disagrees with manifest at ${url}`);
      const body = response.body;
      check(body, `Missing archive body at ${url}`);
      const digest = createHash('sha256');
      let bytes = 0;
      for await (const chunk of body) {
        bytes += chunk.byteLength;
        check(bytes <= region.bytes, `Archive body exceeds the manifest length at ${url}`);
        digest.update(chunk);
      }
      check(bytes === region.bytes, `Archive body length disagrees with manifest at ${url}`);
      const sha256 = digest.digest('hex');
      check(sha256 === region.sha256, `Archive SHA-256 disagrees with manifest at ${url}`);
      results.push({ id, path, bytes, sha256, etag, cacheControl: cache });
    } catch (error) {
      if (!response.bodyUsed) await response.body?.cancel();
      throw error;
    }
  }
  return results;
}

function viewportTiles(viewport: Viewport, width: number, height: number) {
  const tileCount = 2 ** viewport.zoom;
  const latitude = (viewport.latitude * Math.PI) / 180;
  const centerX = ((viewport.longitude + 180) / 360) * tileCount;
  const centerY = ((1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2) * tileCount;
  const halfWidth = width / (2 * tilePixels);
  const halfHeight = height / (2 * tilePixels);
  const startX = Math.floor(centerX - halfWidth);
  const endX = Math.min(tileCount + startX - 1, Math.ceil(centerX + halfWidth) - 1);
  const startY = Math.max(0, Math.floor(centerY - halfHeight));
  const endY = Math.min(tileCount - 1, Math.ceil(centerY + halfHeight) - 1);
  const tiles = [];
  for (let y = startY; y <= endY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      tiles.push({ x: ((x % tileCount) + tileCount) % tileCount, y });
    }
  }
  return tiles;
}

function defaultViewports(region: Region): Viewport[] {
  const [west, south, east, north] = region.bounds;
  const center = { longitude: (west + east) / 2, latitude: (south + north) / 2 };
  const denseCenters: Record<string, { longitude: number; latitude: number }> = {
    taipei: { longitude: 121.517, latitude: 25.047 },
    tokyo: { longitude: 139.701, latitude: 35.659 },
  };
  const dense = denseCenters[region.id];
  const denseIsInRegion =
    dense && dense.longitude >= west && dense.longitude <= east && dense.latitude >= south && dense.latitude <= north;
  const zoomSpan = region.maxZoom - region.minZoom;
  const zoomAt = (fraction: number) => region.minZoom + Math.round(zoomSpan * fraction);
  return [
    { ...center, label: 'overview', zoom: zoomAt(0.5) },
    { ...center, label: 'regional', zoom: zoomAt(0.8) },
    { ...(denseIsInRegion ? dense : center), label: denseIsInRegion ? 'dense-city' : 'detail', zoom: region.maxZoom },
  ];
}

function latency(samples: number[]) {
  if (!samples.length) return null;
  const sorted = samples.toSorted((left, right) => left - right);
  const percentile = (fraction: number) => Number(sorted[Math.ceil(sorted.length * fraction) - 1]!.toFixed(3));
  return { p50: percentile(0.5), p95: percentile(0.95) };
}

async function measureViewport(
  PMTiles: new (source: Source) => Archive,
  archiveUrl: URL,
  region: Region,
  etag: string,
  viewport: Viewport,
  width: number,
  height: number,
) {
  check(
    viewport.zoom >= region.minZoom && viewport.zoom <= region.maxZoom,
    `Viewport ${viewport.label} is outside archive zooms`,
  );
  const requestedTiles = viewportTiles(viewport, width, height);
  const ranges: Array<{ bytes: number; ms: number }> = [];
  const archive = new PMTiles({
    getKey: () => archiveUrl.href,
    async getBytes(offset, length, signal, readerEtag) {
      check(!readerEtag || readerEtag === etag, `PMTiles reader saw a different ETag at ${archiveUrl}`);
      const start = performance.now();
      const end = Math.min(offset + length, region.bytes) - 1;
      check(offset <= end, `PMTiles reader requested beyond EOF at ${archiveUrl}`);
      const result = await readRange(archiveUrl, region.bytes, etag, offset, end, { signal });
      ranges.push({ bytes: result.data.byteLength, ms: performance.now() - start });
      return result;
    },
  });

  async function visit(readHeader: boolean) {
    ranges.length = 0;
    const start = performance.now();
    if (readHeader) {
      const header = await archive.getHeader();
      check(header.tileType === 1, `Expected MVT data at ${archiveUrl}`);
      check(
        header.minZoom === region.minZoom && header.maxZoom === region.maxZoom,
        `PMTiles header zooms disagree with the manifest at ${archiveUrl}`,
      );
    }
    const tileMs: number[] = [];
    let tileHits = 0;
    let decodedTileBytes = 0;
    for (const { x, y } of requestedTiles) {
      const tileStart = performance.now();
      const tile = await archive.getZxy(viewport.zoom, x, y);
      tileMs.push(performance.now() - tileStart);
      if (tile) {
        tileHits += 1;
        decodedTileBytes += tile.data.byteLength;
      }
    }
    return {
      totalMs: Number((performance.now() - start).toFixed(3)),
      rangeRequests: ranges.length,
      rangeBytes: ranges.reduce((sum, sample) => sum + sample.bytes, 0),
      rangeMs: latency(ranges.map((sample) => sample.ms)),
      tileMs: latency(tileMs),
      tileHits,
      tileMisses: requestedTiles.length - tileHits,
      decodedTileBytes,
    };
  }

  const coldDirectory = await visit(true);
  check(coldDirectory.tileHits > 0, `No tiles for viewport ${viewport.label} in region ${region.id}`);
  const warmDirectory = await visit(false);
  check(
    warmDirectory.tileHits === coldDirectory.tileHits &&
      warmDirectory.decodedTileBytes === coldDirectory.decodedTileBytes,
    `Repeated reads disagreed for viewport ${viewport.label} in region ${region.id}`,
  );
  return { ...viewport, width, height, requestedTiles: requestedTiles.length, coldDirectory, warmDirectory };
}

interface Options {
  url: URL;
  regionIds: string[];
  expectedVersion: string | undefined;
  previousVersion: string | undefined;
  viewports: Viewport[];
  width: number;
  height: number;
  verifyArchiveDigests: boolean;
}

async function run(options: Options) {
  const activeUrl = new URL('manifest.json', options.url);
  const active = await readManifest(activeUrl, options.expectedVersion);
  const pinned = await readManifest(
    new URL(`versions/${active.version}/manifest.json`, options.url),
    active.version,
    true,
  );
  check(isDeepStrictEqual(active.document, pinned.document), 'Active and pinned manifests disagree');
  await verifyNotModified(activeUrl, active.etag, false);

  const regions = active.regions.filter((region) => !options.regionIds.length || options.regionIds.includes(region.id));
  for (const id of options.regionIds) {
    check(
      regions.some((region) => region.id === id),
      `Unknown active region ${id}`,
    );
  }
  check(!options.viewports.length || regions.length === 1, 'Custom viewports require exactly one region');
  check(options.previousVersion !== active.version, 'Previous and active versions must differ');
  const previous = options.previousVersion
    ? await readManifest(
        new URL(`versions/${options.previousVersion}/manifest.json`, options.url),
        options.previousVersion,
        true,
      )
    : undefined;
  if (previous) {
    check(previous.etag !== active.etag, 'Active manifest reused the previous ETag');
    const afterSwitch = await request(activeUrl, 200, { headers: { 'If-None-Match': previous.etag } });
    cacheControl(afterSwitch, false);
    check(
      strongEtag(afterSwitch) === active.etag && isDeepStrictEqual(await afterSwitch.json(), active.document),
      'Conditional request with the previous ETag did not resolve to the active manifest',
    );
  }
  const priorArchives = new Map<string, { etag: string; region: Region }>();
  const styleAssets = await verifyStyleAssets(options.url, active, regions);
  const previousStyleAssets = previous ? await verifyStyleAssets(options.url, previous, previous.regions) : null;
  for (const region of previous?.regions ?? []) {
    const etag = await verifyArchive(new URL(region.path, options.url), region.bytes, false);
    priorArchives.set(region.id, { etag, region });
  }

  const { PMTiles }: { PMTiles: new (source: Source) => Archive } = await import(pmtilesPackage);
  const reports = [];
  for (const region of regions) {
    const archiveUrl = new URL(region.path, options.url);
    const etag = await verifyArchive(archiveUrl, region.bytes);
    const prior = priorArchives.get(region.id);
    if (prior && prior.region.sha256 !== region.sha256) {
      check(prior.etag !== etag, `Changed archive ${region.id} reused ETag ${etag}`);
    }
    const viewports = [];
    for (const viewport of options.viewports.length ? options.viewports : defaultViewports(region)) {
      viewports.push(await measureViewport(PMTiles, archiveUrl, region, etag, viewport, options.width, options.height));
    }
    reports.push({ region, etag, viewports });
  }
  const archiveDigests = options.verifyArchiveDigests
    ? {
        active: await verifyArchiveDigests(options.url, active, reports),
        previous: previous ? await verifyArchiveDigests(options.url, previous, priorArchives.values()) : [],
      }
    : undefined;
  await verifyNotModified(activeUrl, active.etag, false);

  return {
    url: options.url.href,
    version: active.version,
    previousVersion: previous?.version ?? null,
    styleAssets,
    previousStyleAssets,
    priorArchives: [...priorArchives.values()].map(({ region, etag }) => ({ id: region.id, path: region.path, etag })),
    regions: reports.map(({ region: { id, path, bytes }, etag, viewports }) => ({ id, path, bytes, etag, viewports })),
    ...(archiveDigests === undefined ? {} : { archiveDigests }),
  };
}

function readViewport(value: string): Viewport {
  const [label, lon, lat, z, ...extra] = value.split(',');
  check(label && lon?.trim() && lat?.trim() && z?.trim() && !extra.length, `Invalid viewport ${value}`);
  const [longitude, latitude, viewportZoom] = [Number(lon), Number(lat), Number(z)];
  check(
    Math.abs(longitude) <= 180 && Math.abs(latitude) <= maxLatitude && zoom(viewportZoom),
    `Invalid viewport coordinates or zoom for ${label}`,
  );
  return { label, longitude, latitude, zoom: viewportZoom };
}

function dimension(value: string): number {
  const pixels = Number(value);
  check(
    Number.isInteger(pixels) && pixels > 0 && pixels <= 4096,
    'Viewport dimensions must be integers from 1 to 4096',
  );
  return pixels;
}

const help = `Usage: bun -i tools/geo-basemap/measure.ts --url BASE_URL [options]

  --region ID                 Measure only this region. Repeat to select more.
  --expected-version VERSION  Require the active manifest to name this version.
  --previous-version VERSION  Verify the prior immutable manifest, archives, styles and glyphs after a switch.
  --verify-archive-digests     Stream the selected active and all prior archives to verify their SHA-256.
  --viewport LABEL,LON,LAT,Z  Measure a custom center and integer zoom. Requires one region.
  --width PIXELS              Viewport width (default 1024).
  --height PIXELS             Viewport height (default 768).
  --help                      Show this usage text.`;

async function main() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      url: { type: 'string' },
      region: { type: 'string', multiple: true },
      'expected-version': { type: 'string' },
      'previous-version': { type: 'string' },
      'verify-archive-digests': { type: 'boolean' },
      viewport: { type: 'string', multiple: true },
      width: { type: 'string', default: '1024' },
      height: { type: 'string', default: '768' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  check(values.url, '--url is required. Run with --help for usage.');
  const url = new URL(values.url);
  check(
    ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash,
    '--url must be an HTTP(S) bundle root without credentials, query or fragment',
  );
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  const expectedVersion = values['expected-version'];
  const previousVersion = values['previous-version'];
  for (const version of [expectedVersion, previousVersion]) {
    check(version === undefined || identifier(version), 'Invalid expected or previous version');
  }

  const report = await run({
    url,
    expectedVersion,
    previousVersion,
    regionIds: values.region ?? [],
    viewports: (values.viewport ?? []).map(readViewport),
    width: dimension(values.width),
    height: dimension(values.height),
    verifyArchiveDigests: values['verify-archive-digests'] ?? false,
  });
  console.log(JSON.stringify(report, null, 2));
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
