import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

type Region = {
  id: string;
  title: string;
  bounds: [west: number, south: number, east: number, north: number];
  minZoom: number;
  maxZoom: number;
};

type Snapshot = { id: string; url: string; etag: string; bytes: number };
type BuildConfig = { snapshot: Snapshot; regions: Region[] };
type Asset = { path: string; bytes: number; sha256: string };

const pmtiles = {
  version: '1.30.0',
  commit: '39722fde57646c59c23e67a8cf739a59fc657590',
  url: 'https://github.com/protomaps/go-pmtiles/releases/tag/v1.30.0',
};
const glyphs = {
  fontstack: 'Noto Sans Regular',
  revision: '601ae60796ceceda2cbd2ed3d2ea92d17a84be4b',
  url: 'https://github.com/maplibre/demotiles/tree/601ae60796ceceda2cbd2ed3d2ea92d17a84be4b/font/Noto%20Sans%20Regular',
  license: 'OFL-1.1',
};
const glyphOrigin = `https://cdn.jsdelivr.net/gh/maplibre/demotiles@${glyphs.revision}/font/${encodeURIComponent(glyphs.fontstack)}`;
const attribution = {
  text: '© OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
};
const attributionHtml = `<a href="${attribution.url}">${attribution.text}</a> · <a href="https://protomaps.com/">Protomaps</a> · <a href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth</a>`;
const licenses = {
  glyphs: 'licenses/OFL-1.1.md',
  basemap: 'https://opendatacommons.org/licenses/odbl/1-0/',
};
const identifier = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const versionId = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{32}$/;
const worktree = resolve(import.meta.dir, '../..');
const sampleConfig = join(import.meta.dir, 'regions/sample.json');
const defaultOut = join(worktree, '.temp/geo-basemap');

function configFrom(value: unknown): BuildConfig {
  if (!value || typeof value !== 'object' || !('snapshot' in value) || !('regions' in value)) {
    throw new Error('Config must contain a snapshot and a list of regions');
  }
  const { snapshot, regions } = value as BuildConfig;
  if (
    !snapshot ||
    typeof snapshot.id !== 'string' ||
    snapshot.id.length > 48 ||
    !identifier.test(snapshot.id) ||
    typeof snapshot.url !== 'string' ||
    new URL(snapshot.url).protocol !== 'https:' ||
    typeof snapshot.etag !== 'string' ||
    !/^"[^"]+"$/.test(snapshot.etag) ||
    !Number.isSafeInteger(snapshot.bytes) ||
    snapshot.bytes < 127
  ) {
    throw new Error('Snapshot requires an ID, HTTPS URL, strong ETag and exact byte size');
  }
  if (!Array.isArray(regions) || !regions.length) throw new Error('Config requires at least one region');
  const ids = new Set<string>();
  for (const region of regions) {
    if (
      !region ||
      typeof region.id !== 'string' ||
      region.id.length > 48 ||
      !identifier.test(region.id) ||
      ids.has(region.id) ||
      typeof region.title !== 'string' ||
      !region.title.trim() ||
      !Array.isArray(region.bounds) ||
      region.bounds.length !== 4 ||
      !region.bounds.every(Number.isFinite) ||
      !Number.isInteger(region.minZoom) ||
      !Number.isInteger(region.maxZoom) ||
      region.minZoom < 0 ||
      region.maxZoom > 15 ||
      region.minZoom > region.maxZoom
    ) {
      throw new Error('Each region requires a unique ID, title, bounding box and zooms in 0–15');
    }
    const [west, south, east, north] = region.bounds;
    if (west < -180 || east > 180 || west >= east || south < -85.05112878 || north > 85.05112878 || south >= north) {
      throw new Error(`Invalid Web Mercator bounds for ${region.id}. Split antimeridian coverage into two regions.`);
    }
    ids.add(region.id);
  }
  return {
    snapshot: { id: snapshot.id, url: snapshot.url, etag: snapshot.etag, bytes: snapshot.bytes },
    regions: [...regions]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map(({ id, title, bounds, minZoom, maxZoom }) => ({ id, title, bounds, minZoom, maxZoom })),
  };
}

async function run(command: string[], capture = false): Promise<string> {
  const process = Bun.spawn(command, { stdout: capture ? 'pipe' : 'inherit', stderr: 'inherit' });
  const output = capture ? await new Response(process.stdout).text() : '';
  if ((await process.exited) !== 0) throw new Error(`Command failed: ${command.slice(0, 2).join(' ')}`);
  return output.trim();
}

class PermanentInputError extends Error {}

async function fetchInput<T>(url: string, read: (response: Response) => Promise<T>, init?: RequestInit): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
      if (response.ok) return await read(response);
      await response.body?.cancel();
      const message = `HTTP ${response.status} reading ${url}`;
      if (response.status < 500 && response.status !== 408 && response.status !== 429) {
        throw new PermanentInputError(message);
      }
      throw new Error(message);
    } catch (error) {
      if (attempt === 3 || error instanceof PermanentInputError) throw error;
      await Bun.sleep(250 * attempt);
    }
  }
}

async function checkSnapshot(snapshot: Snapshot) {
  const matches = await fetchInput(
    snapshot.url,
    async (response) => {
      const matches =
        response.status === 206 &&
        response.headers.get('ETag') === snapshot.etag &&
        response.headers.get('Content-Range') === `bytes 0-0/${snapshot.bytes}`;
      await response.body?.cancel();
      return matches;
    },
    { headers: { Range: 'bytes=0-0', 'If-Match': snapshot.etag } },
  );
  if (!matches) throw new Error(`Snapshot ${snapshot.id} does not match its pinned ETag and size`);
}

function getStyle(region: Region) {
  const [west, south, east, north] = region.bounds;
  const label = {
    'text-field': ['coalesce', ['get', 'name'], ['get', 'name:en'], ''],
    'text-font': [glyphs.fontstack],
    'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 14, 15],
  };
  const labelPaint = { 'text-color': '#252e37', 'text-halo-color': '#faf8f2', 'text-halo-width': 1.2 };
  return {
    version: 8,
    name: `REZICS · ${region.title}`,
    center: [(west + east) / 2, (south + north) / 2],
    zoom: Math.min(region.maxZoom, 10),
    glyphs: '../fonts/{fontstack}/{range}.pbf',
    sources: {
      basemap: {
        type: 'vector',
        url: `pmtiles://./${region.id}.pmtiles`,
        attribution: attributionHtml,
        bounds: region.bounds,
        minzoom: region.minZoom,
        maxzoom: region.maxZoom,
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#dce9f1' } },
      { id: 'land', type: 'fill', source: 'basemap', 'source-layer': 'earth', paint: { 'fill-color': '#f4f1e8' } },
      {
        id: 'green-space',
        type: 'fill',
        source: 'basemap',
        'source-layer': 'landuse',
        filter: [
          'in',
          ['get', 'kind'],
          ['literal', ['park', 'forest', 'garden', 'wood', 'nature_reserve', 'national_park']],
        ],
        paint: { 'fill-color': '#dfead9' },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'basemap',
        'source-layer': 'water',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#cbdfea' },
      },
      {
        id: 'waterways',
        type: 'line',
        source: 'basemap',
        'source-layer': 'water',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#b3cddd', 'line-width': 1 },
      },
      {
        id: 'buildings',
        type: 'fill',
        source: 'basemap',
        'source-layer': 'buildings',
        minzoom: 12,
        paint: { 'fill-color': '#e7dfd5', 'fill-outline-color': '#d8ccc0' },
      },
      {
        id: 'roads',
        type: 'line',
        source: 'basemap',
        'source-layer': 'roads',
        filter: [
          'in',
          ['get', 'kind'],
          ['literal', ['highway', 'major_road', 'medium_road', 'minor_road', 'path', 'link']],
        ],
        paint: {
          'line-color': ['match', ['get', 'kind'], 'highway', '#cf936b', 'major_road', '#d3ad84', '#fbfaf5'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 11, 1.4, 17, 5],
        },
      },
      {
        id: 'boundaries',
        type: 'line',
        source: 'basemap',
        'source-layer': 'boundaries',
        paint: { 'line-color': '#958b9f', 'line-width': 0.9, 'line-dasharray': [4, 3] },
      },
      {
        id: 'place-labels',
        type: 'symbol',
        source: 'basemap',
        'source-layer': 'places',
        filter: ['has', 'name'],
        layout: { ...label, 'symbol-sort-key': ['coalesce', ['get', 'sort_rank'], 999] },
        paint: labelPaint,
      },
      {
        id: 'road-labels',
        type: 'symbol',
        source: 'basemap',
        'source-layer': 'roads',
        minzoom: 12,
        filter: ['has', 'name'],
        layout: { ...label, 'symbol-placement': 'line', 'text-size': 11 },
        paint: labelPaint,
      },
    ],
  };
}

async function extractRegions(directory: string, config: BuildConfig, binary: string) {
  await mkdir(join(directory, 'regions'));
  for (const region of config.regions) {
    const target = join(directory, 'regions', `${region.id}.pmtiles`);
    console.log(`Extracting ${region.id} at zooms ${region.minZoom}–${region.maxZoom}`);
    await run([
      binary,
      'extract',
      config.snapshot.url,
      target,
      '--bbox',
      region.bounds.join(','),
      '--minzoom',
      String(region.minZoom),
      '--maxzoom',
      String(region.maxZoom),
      '--download-threads=2',
      '--quiet',
    ]);
    await run([binary, 'verify', target]);
    const header = await Bun.file(target).slice(0, 127).arrayBuffer();
    const bytes = new Uint8Array(header);
    if (
      new TextDecoder().decode(bytes.subarray(0, 7)) !== 'PMTiles' ||
      bytes[7] !== 3 ||
      bytes[99] !== 1 ||
      bytes[100] !== region.minZoom ||
      bytes[101] !== region.maxZoom
    ) {
      throw new Error(`Unexpected PMTiles format or zooms in ${region.id}`);
    }
    const metadata = JSON.parse(await run([binary, 'show', '--metadata', target], true));
    const sourceLayers = new Set<string>(metadata.vector_layers?.map((layer: { id: string }) => layer.id));
    const style = getStyle(region);
    for (const layer of style.layers) {
      const sourceLayer = layer['source-layer'];
      if (sourceLayer && !sourceLayers.has(sourceLayer)) {
        throw new Error(`Missing Protomaps source layer ${sourceLayer} in ${region.id}`);
      }
    }
    await Bun.write(join(directory, 'regions', `${region.id}.style.json`), json(style));
  }
}

async function downloadGlyphs(directory: string) {
  const target = join(directory, 'fonts', glyphs.fontstack);
  await mkdir(target, { recursive: true });
  await mkdir(join(directory, 'licenses'));
  const readBytes = (response: Response) => response.arrayBuffer();
  const license = await fetchInput(`${glyphOrigin}/LICENSE.md`, readBytes);
  await Bun.write(join(directory, licenses.glyphs), license);
  let page = 0;
  let failed = false;
  const downloads = await Promise.allSettled(
    Array.from({ length: 8 }, async () => {
      while (page < 256 && !failed) {
        const start = 256 * page++;
        const file = `${start}-${start + 255}.pbf`;
        try {
          const bytes = new Uint8Array(await fetchInput(`${glyphOrigin}/${file}`, readBytes));
          if (bytes[0] !== 0x0a) throw new Error(`Invalid glyph page: ${file}`);
          await Bun.write(join(target, file), bytes);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
  const failure = downloads.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}

async function assetsIn(root: string, folder = ''): Promise<Asset[]> {
  const files = (await readdir(join(root, folder), { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1));
  const assets: Asset[] = [];
  for (const file of files) {
    const path = folder ? `${folder}/${file.name}` : file.name;
    if (file.isDirectory()) {
      assets.push(...(await assetsIn(root, path)));
      continue;
    }
    if (!file.isFile()) throw new Error(`Basemap asset must be a regular file: ${path}`);
    const fullPath = join(root, path);
    const sha256 = createHash('sha256');
    for await (const chunk of createReadStream(fullPath)) sha256.update(chunk);
    assets.push({ path, bytes: (await stat(fullPath)).size, sha256: sha256.digest('hex') });
  }
  return assets;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function activate(root: string, version: string) {
  if (!versionId.test(version)) throw new Error('Invalid basemap version');
  const directory = join(root, 'versions', version);
  const manifest = await readFile(join(directory, 'manifest.json'), 'utf8');
  const { schemaVersion, version: archivedVersion, assets } = JSON.parse(manifest);
  if (schemaVersion !== 1 || archivedVersion !== version || !Array.isArray(assets) || !assets.length) {
    throw new Error('Invalid version manifest');
  }
  const actual = (await assetsIn(directory))
    .filter((asset) => asset.path !== 'manifest.json')
    .map((asset) => ({ ...asset, path: `versions/${version}/${asset.path}` }));
  if (JSON.stringify(actual) !== JSON.stringify(assets)) {
    throw new Error(`Basemap assets do not match the archived manifest for ${version}`);
  }
  const staged = await mkdtemp(join(root, '.activate-'));
  try {
    const pointer = join(staged, 'manifest.json');
    await Bun.write(pointer, manifest);
    await rename(pointer, join(root, 'manifest.json'));
  } finally {
    await rm(staged, { recursive: true, force: true });
  }
  console.log(`Active basemap version: ${version}`);
}

async function build(root: string, config: BuildConfig, binary: string, stageOnly: boolean) {
  const reported = await run([binary, 'version'], true);
  if (!reported.startsWith(`pmtiles ${pmtiles.version}, commit ${pmtiles.commit},`)) {
    throw new Error(`Use go-pmtiles ${pmtiles.version} from ${pmtiles.url}. Found: ${reported}`);
  }
  await checkSnapshot(config.snapshot);
  const versions = join(root, 'versions');
  await mkdir(versions, { recursive: true });
  const staging = await mkdtemp(join(root, '.build-'));
  try {
    const archived = join(staging, 'release');
    await mkdir(archived);
    await extractRegions(archived, config, binary);
    await checkSnapshot(config.snapshot);
    await downloadGlyphs(archived);
    const assets = await assetsIn(archived);
    const sources = {
      snapshot: config.snapshot,
      pmtiles,
      glyphs,
      licenses,
      data: ['https://www.openstreetmap.org/copyright', 'https://www.naturalearthdata.com/about/terms-of-use/'],
    };
    const output = { sources, attribution, regions: config.regions, assets };
    const digest = createHash('sha256').update(json(output)).digest('hex').slice(0, 32);
    const version = `${config.snapshot.id}-${digest}`;
    const prefix = `versions/${version}/`;
    const byPath = new Map(assets.map((asset) => [asset.path, asset]));
    const manifest = json({
      schemaVersion: 1,
      version,
      regions: config.regions.map((region) => {
        const path = `regions/${region.id}.pmtiles`;
        const { bytes, sha256 } = byPath.get(path)!;
        return {
          ...region,
          path: prefix + path,
          stylePath: `${prefix}regions/${region.id}.style.json`,
          bytes,
          sha256,
        };
      }),
      assets: assets.map((asset) => ({ ...asset, path: prefix + asset.path })),
      attribution,
      sources,
    });
    await Bun.write(join(archived, 'manifest.json'), manifest);
    const destination = join(versions, version);
    try {
      await rename(archived, destination);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOTEMPTY' && (error as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw error;
      }
      if ((await readFile(join(destination, 'manifest.json'), 'utf8')) !== manifest) {
        throw new Error(`Version content collision: ${version}`);
      }
    }
    if (stageOnly) console.log(`Staged basemap version: ${version}`);
    else await activate(root, version);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      config: { type: 'string' },
      out: { type: 'string' },
      pmtiles: { type: 'string' },
      activate: { type: 'string' },
      'stage-only': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(`Usage: bun ${basename(import.meta.path)} [--config FILE] [--out DIR] [--pmtiles BINARY] [--stage-only]
       bun ${basename(import.meta.path)} --activate VERSION [--out DIR]

Defaults: --config tools/geo-basemap/regions/sample.json --out .temp/geo-basemap --pmtiles pmtiles`);
  } else {
    const root = resolve(values.out ?? defaultOut);
    if (values.activate) {
      if (values.config || values.pmtiles || values['stage-only']) throw new Error('--activate takes only --out');
      await activate(root, values.activate);
    } else {
      const config = configFrom(await Bun.file(values.config ?? sampleConfig).json());
      const binary = values.pmtiles?.includes('/') ? resolve(values.pmtiles) : (values.pmtiles ?? 'pmtiles');
      await build(root, config, binary, values['stage-only'] ?? false);
    }
  }
}
