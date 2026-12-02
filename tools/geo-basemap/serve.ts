import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const versionPattern = /^[a-z0-9][a-z0-9_-]{0,95}$/u;
const digestPattern = /^[a-f0-9]{64}$/u;
const immutable = 'public, max-age=31536000, immutable, no-transform';
const contentTypes = new Map([
  ['.json', 'application/json; charset=utf-8'],
  ['.pbf', 'application/x-protobuf'],
  ['.png', 'image/png'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.md', 'text/plain; charset=utf-8'],
]);
type Asset = { path: string; bytes: number; sha256: string };
type Release = { version: string; body: Uint8Array<ArrayBuffer>; assets: Map<string, Asset>; etag: string };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function segment(name: string) {
  return name.length > 0 && name !== '.' && name !== '..' && !/[\\/\u0000-\u001f\u007f]/u.test(name);
}

async function readRelease(path: string): Promise<Release | undefined> {
  const file = Bun.file(path);
  if (!(await file.exists())) return undefined;
  const body = await file.bytes();
  const manifest: unknown = JSON.parse(new TextDecoder().decode(body));
  if (
    !record(manifest) ||
    manifest.schemaVersion !== 1 ||
    typeof manifest.version !== 'string' ||
    !versionPattern.test(manifest.version) ||
    !Array.isArray(manifest.assets)
  ) {
    throw new Error('Invalid basemap release manifest');
  }
  const { version } = manifest;
  const prefix = 'versions/' + version + '/';
  const assets = new Map<string, Asset>();
  for (const asset of manifest.assets as unknown[]) {
    if (
      !record(asset) ||
      typeof asset.path !== 'string' ||
      !asset.path.startsWith(prefix) ||
      asset.path === prefix + 'manifest.json' ||
      !asset.path.split('/').every(segment) ||
      typeof asset.bytes !== 'number' ||
      !Number.isSafeInteger(asset.bytes) ||
      asset.bytes < 0 ||
      typeof asset.sha256 !== 'string' ||
      !digestPattern.test(asset.sha256) ||
      assets.has(asset.path)
    ) {
      throw new Error('Invalid basemap asset entry');
    }
    assets.set(asset.path, { path: asset.path, bytes: asset.bytes, sha256: asset.sha256 });
  }
  const etag = '"' + createHash('sha256').update(body).digest('hex') + '"';
  return { version, body, assets, etag };
}

function requestPath(pathname: string): string[] | undefined {
  try {
    const parts = pathname.slice(1).split('/').map(decodeURIComponent);
    return parts.every(segment) ? parts : undefined;
  } catch {
    return undefined;
  }
}

function sameTag(list: string, tag: string, weak: boolean) {
  return (
    list === '*' ||
    list.split(',').some((value) => {
      const candidate = value.trim();
      return tag === (weak && candidate.startsWith('W/') ? candidate.slice(2) : candidate);
    })
  );
}

type ByteRange = { start: number; end: number };

function parseRange(value: string, size: number): ByteRange | 'unsatisfied' | undefined {
  const match = /^bytes=(\d*)-(\d*)$/iu.exec(value);
  if (!match) return undefined;
  const [, from, to] = match;
  if (!from && !to) return undefined;
  if (from && to && Number(to) < Number(from)) return undefined;
  if (size === 0) return 'unsatisfied';
  if (!from) {
    const suffix = Number(to);
    return suffix === 0 ? 'unsatisfied' : { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(from);
  if (start >= size) return 'unsatisfied';
  return { start, end: to ? Math.min(Number(to), size - 1) : size - 1 };
}

function headers(cacheControl: string) {
  return new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range, ETag',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
}

function fail(status: number, extra?: Record<string, string>) {
  const result = headers('no-store');
  for (const [name, value] of Object.entries(extra ?? {})) result.set(name, value);
  return new Response(null, { status, headers: result });
}

function respond(
  request: Request,
  body: Blob | Uint8Array<ArrayBuffer>,
  bytes: number,
  etag: string,
  path: string,
  cacheControl: string,
) {
  const result = headers(cacheControl);
  result.set('ETag', etag);
  result.set('Content-Type', contentTypes.get(extname(path)) ?? 'application/octet-stream');
  result.set('Accept-Ranges', 'bytes');

  const ifMatch = request.headers.get('If-Match');
  if (ifMatch && !sameTag(ifMatch, etag, false)) return fail(412, { ETag: etag });
  const ifNoneMatch = request.headers.get('If-None-Match');
  if (ifNoneMatch && sameTag(ifNoneMatch, etag, true)) return new Response(null, { status: 304, headers: result });

  const rangeHeader = request.headers.get('Range');
  const ifRange = request.headers.get('If-Range');
  if (request.method === 'GET' && rangeHeader && (!ifRange || ifRange === etag)) {
    const range = parseRange(rangeHeader, bytes);
    if (range === 'unsatisfied') {
      return fail(416, { 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes */' + bytes, ETag: etag });
    }
    if (range) {
      const { start, end } = range;
      result.set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes);
      result.set('Content-Length', String(end - start + 1));
      return new Response(body.slice(start, end + 1), { status: 206, headers: result });
    }
  }
  result.set('Content-Length', String(bytes));
  return new Response(request.method === 'HEAD' ? null : body, { headers: result });
}

export function serveGeoBasemap(directory: string) {
  const root = resolve(directory);
  const releases = new Map<string, Release>();
  async function published(version: string) {
    const cached = releases.get(version);
    if (cached) return cached;
    const release = await readRelease(join(root, 'versions', version, 'manifest.json'));
    if (!release) return undefined;
    if (release.version !== version) throw new Error('Basemap release version differs from its directory');
    releases.set(version, release);
    return release;
  }

  return async function fetch(request: Request): Promise<Response> {
    const parts = requestPath(new URL(request.url).pathname);
    if (!parts) return fail(404);
    const active = parts.length === 1 && parts[0] === 'manifest.json';
    const version = parts[0] === 'versions' && parts.length >= 3 ? parts[1] : undefined;
    if (!active && (!version || !versionPattern.test(version))) return fail(404);
    if (request.method === 'OPTIONS') {
      return fail(204, {
        'Access-Control-Allow-Headers': 'If-Match, If-None-Match, If-Range, Range',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, { Allow: 'GET, HEAD, OPTIONS' });

    const path = parts.join('/');
    try {
      if (active) {
        const release = await readRelease(join(root, path));
        if (!release) return fail(404);
        if ((await published(release.version))?.etag !== release.etag) return fail(503);
        return respond(request, release.body, release.body.byteLength, release.etag, path, 'no-cache, no-transform');
      }
      const release = await published(version!);
      if (!release) return fail(404);
      if (parts.length === 3 && parts[2] === 'manifest.json') {
        return respond(request, release.body, release.body.byteLength, release.etag, path, immutable);
      }
      const entry = release.assets.get(path);
      if (!entry) return fail(404);
      const filePath = join(root, path);
      const metadata = statSync(filePath, { throwIfNoEntry: false });
      if (!metadata?.isFile() || metadata.size !== entry.bytes) return fail(503);
      return respond(request, Bun.file(filePath), entry.bytes, '"' + entry.sha256 + '"', path, immutable);
    } catch (reason) {
      console.error('Could not read a basemap release:', reason);
      return fail(503);
    }
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      directory: { type: 'string', default: '.temp/geo-basemap' },
      port: { type: 'string', default: '4127' },
      help: { type: 'boolean' },
    },
    args: Bun.argv.slice(2),
  });
  if (values.help) {
    console.log('Usage: bun tools/geo-basemap/serve.ts [--directory .temp/geo-basemap] [--port 4127]');
  } else {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
    const server = Bun.serve({ hostname: '127.0.0.1', port, fetch: serveGeoBasemap(values.directory) });
    console.log('Geo basemap serving', resolve(values.directory), 'at', server.url.href);
  }
}
