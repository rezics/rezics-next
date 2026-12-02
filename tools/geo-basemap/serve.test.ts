import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { serveGeoBasemap } from './serve.ts';

let directory: string;
let listener: ReturnType<typeof Bun.serve>;

beforeEach(async () => {
  const parent = join(import.meta.dir, '../../.temp');
  await mkdir(parent, { recursive: true });
  directory = await mkdtemp(join(parent, 'basemap-downstream-'));
  listener = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: serveGeoBasemap(directory) });
});

afterEach(async () => {
  await listener.stop(true);
  await rm(directory, { recursive: true });
});

function get(path: string, init?: RequestInit) {
  return fetch(new URL(path, listener.url), init);
}

async function install(version: string, bytes: string) {
  const path = 'versions/' + version + '/regions/tokyo.pmtiles';
  await Bun.write(join(directory, path), bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const body = JSON.stringify({ schemaVersion: 1, version, assets: [{ path, sha256, bytes: bytes.length }] });
  await Bun.write(join(directory, 'versions', version, 'manifest.json'), body);
  return { path, body, tag: '"' + sha256 + '"' };
}

async function activate(body: string) {
  await Bun.write(join(directory, 'manifest.next'), body);
  await rename(join(directory, 'manifest.next'), join(directory, 'manifest.json'));
}

test('serves HTTP single and suffix ranges with strong validators', async () => {
  const release = await install('first', '0123456789');
  const head = await get(release.path, { method: 'HEAD' });
  expect(head.status).toBe(200);
  expect(head.headers.get('Content-Length')).toBe('10');
  expect(head.headers.get('Accept-Ranges')).toBe('bytes');
  expect(head.headers.get('ETag')).toBe(release.tag);
  expect(head.headers.get('Cache-Control')).toContain('immutable');
  const bytes = await get(release.path, { headers: { Range: 'bytes=2-5', 'If-Range': release.tag } });
  expect(bytes.status).toBe(206);
  expect(bytes.headers.get('Content-Range')).toBe('bytes 2-5/10');
  expect(bytes.headers.get('Content-Length')).toBe('4');
  expect(await bytes.text()).toBe('2345');

  const suffix = await get(release.path, { headers: { Range: 'bytes=-2' } });
  expect(suffix.status).toBe(206);
  expect(await suffix.text()).toBe('89');
  const unsatisfiable = await get(release.path, { headers: { Range: 'bytes=999-' } });
  expect(unsatisfiable.status).toBe(416);
  expect(unsatisfiable.headers.get('Content-Range')).toBe('bytes */10');
  expect(unsatisfiable.headers.get('Cache-Control')).toBe('no-store');

  const full = await get(release.path, { headers: { Range: 'bytes=2-5', 'If-Range': '"stale"' } });
  expect(full.status).toBe(200);
  expect(await full.text()).toBe('0123456789');
  expect((await get(release.path, { headers: { 'If-Match': '"stale"' } })).status).toBe(412);
});

test('switches the active manifest while previous range URLs stay pinned', async () => {
  const previous = await install('first', '12345');
  const current = await install('second', '54321');
  await activate(previous.body);
  const active = await get('manifest.json');
  const previousTag = active.headers.get('ETag')!;
  expect(await active.text()).toBe(previous.body);
  expect(active.headers.get('Cache-Control')).toContain('no-cache');
  expect((await get('manifest.json', { headers: { 'If-None-Match': 'W/' + previousTag } })).status).toBe(304);

  await activate(current.body);
  const switched = await get('manifest.json', { headers: { 'If-None-Match': previousTag } });
  expect(switched.status).toBe(200);
  expect(switched.headers.get('ETag')).not.toBe(previousTag);
  expect(await switched.text()).toBe(current.body);
  const previousPointer = await get('versions/first/manifest.json');
  expect(previousPointer.headers.get('ETag')).toBe(previousTag);
  expect(previousPointer.headers.get('Cache-Control')).toContain('immutable');
  expect(await previousPointer.text()).toBe(previous.body);
  expect(await (await get(previous.path, { headers: { Range: 'bytes=1-2' } })).text()).toBe('23');
  expect(await (await get(current.path, { headers: { Range: 'bytes=1-2' } })).text()).toBe('43');

  await activate(JSON.stringify({ schemaVersion: 1, version: 'unpublished', assets: [] }));
  const unavailable = await get('manifest.json');
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.get('Cache-Control')).toBe('no-store');
});

test('serves only documented assets and exposes byte range response metadata', async () => {
  const release = await install('first', '12345');
  await Bun.write(join(directory, 'versions', 'first', 'notes.txt'), 'unlisted');
  const options = await get(release.path, { method: 'OPTIONS' });
  expect(options.status).toBe(204);
  expect(options.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(options.headers.get('Access-Control-Allow-Headers')).toContain('Range');
  for (const path of [
    'versions/first/notes.txt',
    'versions/first/regions%2Ftokyo.pmtiles',
    'versions/missing/manifest.json',
  ]) {
    const response = await get(path);
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  }
  expect((await get(release.path, { method: 'POST' })).status).toBe(405);
});
