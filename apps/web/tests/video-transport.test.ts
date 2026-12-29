import { expect, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { VIDEO_TERRITORY_HINT } from '@rezics/definitions/video';
import { videoRequest } from '../src/video/transport/index.ts';
import type { VideoCache } from '../src/video/transport/playback.ts';

const env = {
  KERNEL_ORIGIN: 'https://kernel.test',
  LOCAL_MEDIA_ORIGIN: 'http://127.0.0.1:41234',
  LOCAL_MEDIA_TOKEN: 'fixture',
};
const id = '0192f3a0-6c1e-7b2a-9d4e-000000000021';
const name = 't1-1.m4s';
const key = 'v/' + id + '/' + name;
const payload = 'abcd';
const sha256 = createHash('sha256').update(payload).digest('hex');
const slot = { key, byteCount: 4, mediaType: 'video/iso.segment', sha256 };
const admission = { ...slot, etag: 'frozen', territories: [] as string[] };
const headers = { 'content-length': '4', etag: '"frozen"', 'x-amz-meta-sha256': sha256 };

test('withdrawal and country checks precede cache hits, ranges, HEAD and matching validators', async () => {
  let active = true;
  const calls: string[] = [];
  const lookup: Request[] = [];
  let stored: { body: ArrayBuffer; headers: Headers } | undefined;
  const writes: Promise<void>[] = [];
  const cache: VideoCache = {
    open: async () => ({
      async match(input) {
        lookup.push(new Request(input));
        return stored ? new Response(stored.body, { headers: stored.headers }) : undefined;
      },
      async put(_input, response) {
        stored = { body: await response.arrayBuffer(), headers: response.headers };
      },
    }),
    retain: (write) => writes.push(write),
  };
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    calls.push(pathname);
    if (pathname === '/v1/videos/playback-admission') {
      expect(request.headers.get('authorization')).toBe('Bearer reader');
      expect(request.headers.has('cookie')).toBe(false);
      expect(request.redirect).toBe('manual');
      expect(await request.json()).toEqual({ handle: 'opaque.grant', name });
      return active ? Response.json(admission) : Response.json({ code: 'not_found' }, { status: 404 });
    }
    expect(request.headers.has('authorization')).toBe(false);
    expect(request.headers.get('x-local-media-key')).toBe(env.LOCAL_MEDIA_TOKEN);
    expect(pathname).toBe('/_local/media/' + key);
    if (request.method === 'HEAD') return new Response(null, { headers });
    expect(request.headers.get('if-match')).toBe('"frozen"');
    if (request.headers.has('range')) {
      expect(request.headers.get('range')).toBe('bytes=2-3');
      return new Response('cd', {
        status: 206,
        headers: { ...headers, 'content-length': '2', 'content-range': 'bytes 2-3/4' },
      });
    }
    return new Response(payload, { headers });
  });
  const get = (extra: Record<string, string> = {}, method = 'GET') =>
    videoRequest(
      new Request('https://site.test/media/video/play/opaque.grant/' + name, {
        method,
        headers: { authorization: 'Bearer reader', cookie: 'private=1', ...extra },
      }),
      env,
      cache,
    );
  const condition = { 'if-none-match': 'W/"' + sha256 + '"' };
  try {
    const first = await get();
    expect(first.headers.get('cache-control')).toContain('no-store');
    expect(await first.text()).toBe(payload);
    await Promise.all(writes);
    expect(await (await get()).text()).toBe(payload);
    expect(lookup[1]!.url).not.toContain('opaque.grant');
    expect(lookup[1]!.headers.has('authorization')).toBe(false);
    expect(calls.filter((path) => path.startsWith('/_local'))).toHaveLength(1);
    const tail = await get({ range: 'bytes=-2', 'if-range': '"' + sha256 + '"' });
    expect(tail.status).toBe(206);
    expect(tail.headers.get('content-range')).toBe('bytes 2-3/4');
    expect(await tail.text()).toBe('cd');
    expect((await get({ range: 'bytes=4-' })).status).toBe(416);
    expect((await get({}, 'HEAD')).headers.get('content-length')).toBe('4');
    expect((await get(condition)).status).toBe(304);
    const cacheReads = lookup.length;
    const storageReads = calls.filter((path) => path.startsWith('/_local')).length;
    admission.territories = ['US'];
    expect((await get({ 'cf-ipcountry': 'US' })).status).toBe(404);
    admission.territories = [];
    active = false;
    expect((await get()).status).toBe(404);
    expect((await get({ range: 'bytes=0-1' })).status).toBe(404);
    expect((await get({}, 'HEAD')).status).toBe(404);
    expect((await get(condition)).status).toBe(404);
    expect(calls.filter((path) => path.endsWith('/playback-admission'))).toHaveLength(11);
    expect(calls.filter((path) => path.startsWith('/_local'))).toHaveLength(storageReads);
    expect(lookup).toHaveLength(cacheReads);
  } finally {
    admission.territories = [];
    fetch.mockRestore();
  }
});

test('a duplicate PUT confirms the original measured digest only, even if the store rejects before reading', async () => {
  const fixed = Object.getOwnPropertyDescriptor(globalThis, 'FixedLengthStream');
  Object.defineProperty(globalThis, 'FixedLengthStream', {
    configurable: true,
    value: class extends TransformStream {
      constructor(length: number) {
        super();
        expect(length).toBe(slot.byteCount);
      }
    },
  });
  const confirms: unknown[] = [];
  let digest = sha256;
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === '/v1/videos/upload-admission') return Response.json(slot);
    if (path === '/v1/videos/confirm') {
      confirms.push(JSON.parse(String(init?.body)));
      return Response.json({ confirmed: true });
    }
    if (init?.method === 'PUT') {
      expect(new Headers(init.headers).get('if-none-match')).toBe('*');
      expect(new Headers(init.headers).get('x-amz-content-sha256')).toBe(sha256);
      return new Response(null, { status: 412 });
    }
    expect(init?.method).toBe('HEAD');
    return new Response(null, { headers: { ...headers, 'x-amz-meta-sha256': digest } });
  });
  const upload = () =>
    videoRequest(
      new Request('https://site.test/media/video/upload/' + id + '/' + name, {
        method: 'PUT',
        body: payload,
        headers: { 'content-type': slot.mediaType, authorization: 'Bearer uploader' },
      }),
      env,
    );
  try {
    expect(await (await upload()).json()).toEqual({ confirmed: true });
    digest = '0'.repeat(64);
    expect((await upload()).status).toBe(409);
    expect(confirms).toEqual([{ packageRevisionId: id, name, sha256, byteCount: 4, etag: 'frozen' }]);
  } finally {
    fetch.mockRestore();
    if (fixed) Object.defineProperty(globalThis, 'FixedLengthStream', fixed);
    else Reflect.deleteProperty(globalThis, 'FixedLengthStream');
  }
});

test('only public video operations reach the Kernel proxy and mutations carry their exact structured key', async () => {
  const calls: Request[] = [];
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push(new Request(input, init));
    return Response.json({}, { headers: { 'set-cookie': 'upstream=private' } });
  });
  const post = (route: string, key?: string, country?: string) => {
    const request = new Request('https://site.test/media/video/api/' + route, {
      method: 'POST',
      body: '{}',
      headers: {
        'content-type': 'application/json',
        'cf-ipcountry': 'US',
        [VIDEO_TERRITORY_HINT]: 'US',
        ...(key ? { 'idempotency-key': key } : {}),
      },
    });
    if (country) Object.defineProperty(request, 'cf', { value: { country } });
    return videoRequest(request, env);
  };
  try {
    for (const route of ['confirm', 'upload-admission', 'playback-admission'])
      expect((await post(route, '"intent"')).status).toBe(404);
    expect((await post('reserve')).status).toBe(400);
    expect((await post('reserve', 'unquoted')).status).toBe(400);
    expect((await post('reserve', '"intent"')).headers.has('set-cookie')).toBe(false);
    expect((await post('resolve')).status).toBe(200);
    expect((await post('resolve', undefined, 'JP')).status).toBe(200);
    expect(calls).toHaveLength(3);
    expect(calls[1]!.headers.has(VIDEO_TERRITORY_HINT)).toBe(false);
    expect(calls[2]!.headers.get(VIDEO_TERRITORY_HINT)).toBe('JP');
    expect(calls[2]!.headers.has('cf-ipcountry')).toBe(false);
    expect(calls[0]!.headers.get('idempotency-key')).toBe('"intent"');
    expect(calls[1]!.headers.has('authorization')).toBe(false);
  } finally {
    fetch.mockRestore();
  }
});
