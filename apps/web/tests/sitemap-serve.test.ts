import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { agentGuideResponse } from '../src/sitemap/agent-guides.ts';
import { robotsResponse } from '../src/sitemap/robots.ts';
import { sitemapResponse } from '../src/sitemap/serve.ts';
import { startDevServer } from './support/dev-server.ts';

const app = join(import.meta.dir, '..');
const origin = 'https://www.rezics.test';
const locales: string[] = JSON.parse(readFileSync(join(app, 'project.inlang/settings.json'), 'utf8')).locales;
const digest = 'a1b2c3d4e5f60718293a4b5c';
const indexXml = '<?xml version="1.0"?><sitemapindex/>';
const gzipBytes = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xff, 0xfe, 0x00, 0x01, 0x80, 0x7f]);

type Stored = { bytes: Uint8Array; etag: string };
// A bucket that records every operation and answers `onlyIf` the way R2 does for If-None-Match.
class FakeBucket {
  objects = new Map<string, Stored>();
  operations: string[] = [];
  put(key: string, bytes: Uint8Array | string, etag: string) {
    this.objects.set(key, { bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, etag });
  }
  async get(key: string, options?: { onlyIf?: Headers }) {
    this.operations.push(`get ${key}`);
    const stored = this.objects.get(key);
    if (!stored) return null;
    const meta = { key, size: stored.bytes.length, etag: stored.etag, httpEtag: `"${stored.etag}"` };
    const none = options?.onlyIf?.get('if-none-match');
    if (none && none.split(',').some((tag) => tag.trim() === meta.httpEtag || tag.trim() === '*')) return meta;
    const bytes = stored.bytes;
    return { ...meta, body: new Response(bytes).body! };
  }
  head(key: string) {
    this.operations.push(`head ${key}`);
    return null;
  }
  list() {
    this.operations.push('list');
    return { objects: [], truncated: false };
  }
  delete() {
    this.operations.push('delete');
  }
}
const env = (bucket: FakeBucket) => ({ SITEMAPS: bucket as unknown as R2Bucket });
const call = (path: string, bucket: FakeBucket, init?: RequestInit) =>
  sitemapResponse(new Request(`${origin}${path}`, init), env(bucket));

test('GET /sitemap.xml streams the stored index as application/xml with Cache-Control public, max-age=300, its ETag and 304 on a match, and answers 503 with Retry-After and no-store while no index exists', async () => {
  const empty = new FakeBucket();
  const missing = (await call('/sitemap.xml', empty))!;
  expect(missing.status).toBe(503);
  expect(missing.headers.get('retry-after')).toBe('3600');
  expect(missing.headers.get('cache-control')).toBe('no-store');
  expect(missing.headers.get('set-cookie')).toBeNull();
  await missing.arrayBuffer();
  expect(empty.operations).toEqual(['get index.xml']);

  const bucket = new FakeBucket();
  bucket.put('index.xml', indexXml, 'index-etag');
  bucket.put('shards/other.xml.gz', gzipBytes, 'other');
  const response = (await call('/sitemap.xml', bucket))!;
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
  expect(response.headers.get('cache-control')).toBe('public, max-age=300');
  expect(response.headers.get('etag')).toBe('"index-etag"');
  expect(response.headers.get('content-encoding')).toBeNull();
  expect(await response.text()).toBe(indexXml);

  const revalidated = (await call('/sitemap.xml', bucket, { headers: { 'if-none-match': '"index-etag"' } }))!;
  expect(revalidated.status).toBe(304);
  expect(revalidated.headers.get('etag')).toBe('"index-etag"');
  expect(revalidated.headers.get('cache-control')).toBe('public, max-age=300');
  expect(await revalidated.text()).toBe('');
  const stale = (await call('/sitemap.xml', bucket, { headers: { 'if-none-match': '"older"' } }))!;
  expect(stale.status).toBe(200);
  await stale.arrayBuffer();

  const head = (await call('/sitemap.xml', bucket, { method: 'HEAD' }))!;
  expect(head.status).toBe(200);
  expect(head.headers.get('etag')).toBe('"index-etag"');
  expect(await head.text()).toBe('');

  const post = (await call('/sitemap.xml', bucket, { method: 'POST' }))!;
  expect(post.status).toBe(405);
  expect(post.headers.get('allow')).toBe('GET, HEAD');
  await post.arrayBuffer();
});

test('GET /sitemap-{type}-{digest}.xml.gz streams the stored file as application/gzip with no Content-Encoding, Cache-Control public, max-age=86400, immutable and its ETag, and an unknown or malformed name answers 404', async () => {
  const bucket = new FakeBucket();
  bucket.put(`shards/subjects-${digest}.xml.gz`, gzipBytes, 'shard-etag');
  bucket.put('private/state.json', '{}', 'private');
  bucket.put('manifest.json', '{}', 'manifest');
  const path = `/sitemap-subjects-${digest}.xml.gz`;

  const response = (await call(path, bucket))!;
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('application/gzip');
  expect(response.headers.get('content-encoding')).toBeNull();
  expect(response.headers.get('cache-control')).toBe('public, max-age=86400, immutable');
  expect(response.headers.get('etag')).toBe('"shard-etag"');
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(gzipBytes);

  const revalidated = (await call(path, bucket, { headers: { 'if-none-match': '"shard-etag"' } }))!;
  expect(revalidated.status).toBe(304);
  expect(revalidated.headers.get('etag')).toBe('"shard-etag"');
  expect(revalidated.headers.get('cache-control')).toBe('public, max-age=86400, immutable');
  expect(await revalidated.text()).toBe('');

  const head = (await call(path, bucket, { method: 'HEAD' }))!;
  expect(head.status).toBe(200);
  expect(await head.text()).toBe('');

  const malformed = [
    `/sitemap-subjects-${digest.slice(1)}.xml.gz`,
    `/sitemap-subjects-${digest}0.xml.gz`,
    `/sitemap-subjects-${digest.toUpperCase()}.xml.gz`,
    `/sitemap-Subjects-${digest}.xml.gz`,
    `/sitemap-subj3cts-${digest}.xml.gz`,
    `/sitemap--${digest}.xml.gz`,
    `/sitemap-subjects-${digest}.xml`,
    `/sitemap-subjects-${digest}.xml.gz/`,
    `/sitemap-../private/state-${digest}.xml.gz`,
    `/sitemap-subjects-${digest}.xml.gz.bak`,
    '/sitemap-.xml.gz',
  ];
  for (const name of [...malformed, `/sitemap-boards-${digest}.xml.gz`]) {
    const refused = (await call(name, bucket))!;
    expect(refused.status, name).toBe(404);
    expect(refused.headers.get('cache-control'), name).toBe('no-store');
    await refused.arrayBuffer();
  }
  // A malformed name never reaches the bucket; an unknown well-formed one costs one get.
  expect(bucket.operations.filter((operation) => operation.includes('private'))).toEqual([]);

  for (const key of ['index.xml', 'private/state.json', 'manifest.json']) {
    const served = (await call(`/sitemap-${key}`, bucket))!;
    expect(served.status).toBe(404);
    await served.arrayBuffer();
  }
});

test('requests outside the sitemap paths are not handled', async () => {
  const bucket = new FakeBucket();
  for (const path of [
    '/',
    '/en',
    '/en/sitemap.xml',
    '/sitemap.xml/',
    '/robots.txt',
    '/sitemaps.xml',
    '/media/sitemap-x',
  ]) {
    expect(await call(path, bucket), path).toBeUndefined();
  }
  expect(bucket.operations).toEqual([]);
});

test('sitemap and robots responses read no session, set no cookie and make no kernel request', async () => {
  const touched: string[] = [];
  const trap = (name: string) =>
    new Proxy(
      {},
      {
        get(_target, property) {
          touched.push(`${name}.${String(property)}`);
          throw new Error(`${name} must not be used`);
        },
      },
    );
  const fetched: string[] = [];
  const previous = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    fetched.push(String(input instanceof Request ? input.url : input));
    throw new Error('no network request is allowed');
  }) as typeof fetch;
  try {
    const bucket = new FakeBucket();
    bucket.put('index.xml', indexXml, 'index-etag');
    bucket.put(`shards/subjects-${digest}.xml.gz`, gzipBytes, 'shard-etag');
    const sessionHeaders = { cookie: '__Host-rezics_session=' + 'a'.repeat(43), authorization: 'Bearer x' };
    const responses = [
      await sitemapResponse(new Request(`${origin}/sitemap.xml`, { headers: sessionHeaders }), {
        ...env(bucket),
        SESSIONS: trap('SESSIONS'),
        MEDIA: trap('MEDIA'),
        KERNEL_ORIGIN: 'https://kernel.invalid',
      } as never),
      await sitemapResponse(new Request(`${origin}/sitemap-subjects-${digest}.xml.gz`, { headers: sessionHeaders }), {
        ...env(bucket),
        SESSIONS: trap('SESSIONS'),
      } as never),
      await sitemapResponse(new Request(`${origin}/sitemap-bad.xml.gz`), env(new FakeBucket())),
      await sitemapResponse(new Request(`${origin}/sitemap.xml`), env(new FakeBucket())),
      robotsResponse(new Request(`${origin}/robots.txt`, { headers: sessionHeaders }), { origin, locales }),
    ];
    for (const response of responses) {
      expect(response).toBeDefined();
      expect(response!.headers.get('set-cookie')).toBeNull();
      await response!.arrayBuffer();
    }
  } finally {
    globalThis.fetch = previous;
  }
  expect(touched).toEqual([]);
  expect(fetched).toEqual([]);
});

test('sitemap requests make exactly one R2 get whatever the number of stored files', async () => {
  for (const files of [1, 10, 100]) {
    const bucket = new FakeBucket();
    bucket.put('index.xml', indexXml, 'index-etag');
    for (let n = 0; n < files; n += 1)
      bucket.put(`shards/subjects-${n.toString(16).padStart(24, '0')}.xml.gz`, gzipBytes, `shard-${n}`);
    const target = `shards/subjects-${(files - 1).toString(16).padStart(24, '0')}.xml.gz`;
    const requests: [string, string, RequestInit?][] = [
      ['/sitemap.xml', 'index.xml'],
      ['/sitemap.xml', 'index.xml', { headers: { 'if-none-match': '"index-etag"' } }],
      ['/sitemap.xml', 'index.xml', { method: 'HEAD' }],
      [`/sitemap-${target.slice('shards/'.length)}`, target],
      [`/sitemap-${target.slice('shards/'.length)}`, target, { headers: { 'if-none-match': `"shard-${files - 1}"` } }],
      [`/sitemap-subjects-${'f'.repeat(24)}.xml.gz`, `shards/subjects-${'f'.repeat(24)}.xml.gz`],
    ];
    for (const [path, key, init] of requests) {
      bucket.operations.length = 0;
      const response = (await call(path, bucket, init))!;
      await response.arrayBuffer();
      expect(bucket.operations, `${files} files: ${path}`).toEqual([`get ${key}`]);
    }
  }
});

// Disallow matching as crawlers apply it: prefix match, `*` for any run, `$` for the end.
function disallowed(robots: string, path: string): boolean {
  return robots
    .split('\n')
    .filter((line) => line.startsWith('Disallow:'))
    .map((line) => line.slice('Disallow:'.length).trim())
    .filter(Boolean)
    .some((rule) =>
      new RegExp(
        '^' +
          rule
            .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
            .replace(/\*/g, '.*')
            .replace(/\$$/, '$'),
      ).test(path),
    );
}

test('GET /robots.txt permits public pages and images, blocks private workspaces and names the configured sitemap', async () => {
  const response = robotsResponse(new Request(`${origin}/robots.txt`), { origin: `${origin}/`, locales })!;
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toMatch(/^text\/plain/);
  expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
  const robots = await response.text();
  const lines = robots.split('\n');
  expect(lines[0]).toBe('User-agent: *');
  expect(lines.at(-2)).toBe(`Sitemap: ${origin}/sitemap.xml`);
  expect(lines.at(-1)).toBe('');

  for (const locale of locales) {
    for (const path of [
      '/accounts/profile',
      '/access/example',
      '/settings',
      '/library/export',
      '/orders/example',
      '/moderation/reports',
      '/collections/new',
      '/curate/presentation',
      '/subjects/example/title/edit',
      '/subjects/example/title/statement-consent',
    ]) {
      const localized = `/${locale}${path}`;
      expect(disallowed(robots, localized), localized).toBe(true);
    }
    for (const path of [
      '/subjects/example/title',
      '/subjects/example/title/editions',
      '/@reader',
      '/collections/example',
      '/discussions',
      '/threads/example/topic',
      '/realms/example',
      '/realms/by-address/example',
      '/search',
      '/cards/00000000-0000-4000-8000-000000000000.png',
      '/cards/00000000-0000-4000-8000-000000000000.poster.png',
    ]) {
      const localized = `/${locale}${path}`;
      expect(disallowed(robots, localized), localized).toBe(false);
    }
  }

  for (const path of [
    '/auth/sign-in',
    '/auth/callback',
    '/auth/sign-out',
    '/api/search/suggestions',
    '/_serverFn/abc',
    '/checkout',
    '/orders/abc/status',
  ])
    expect(disallowed(robots, path), path).toBe(true);
  for (const path of ['/', '/sitemap.xml', '/robots.txt', `/sitemap-subjects-${digest}.xml.gz`, '/media/abc/thumb'])
    expect(disallowed(robots, path), path).toBe(false);
  for (const locale of locales) expect(disallowed(robots, `/${locale}`), locale).toBe(false);

  expect(
    await robotsResponse(new Request(`${origin}/robots.txt`, { method: 'HEAD' }), { origin, locales })!.text(),
  ).toBe('');
  expect(robotsResponse(new Request(`${origin}/robots.txt`, { method: 'POST' }), { origin, locales })!.status).toBe(
    405,
  );
});

const kernelRequests: string[] = [];
const kernel = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(request) {
    kernelRequests.push(`${request.method} ${new URL(request.url).pathname}`);
    return new Response('unavailable', { status: 503 });
  },
});
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
afterAll(async () => {
  kernel.stop(true);
  await server?.stop();
});

test('Worker-first agent guide reads discard visitor state and refuse non-document requests', async () => {
  const requests: Request[] = [];
  const env = {
    PUBLIC_ORIGIN: origin,
    ASSETS: {
      async fetch(request: Request) {
        requests.push(request);
        return new Response('skill text', { headers: { 'set-cookie': 'example=true' } });
      },
    },
  };
  const path = '/agents/skills/rezics-api/SKILL.md';
  const request = new Request('https://untrusted.example' + path + '?private=data', {
    headers: { cookie: 'session=private', authorization: 'Bearer private', 'accept-language': 'ja' },
  });
  const result = await agentGuideResponse(request, path, env);
  expect(result?.headers.get('content-type')).toMatch(/^text\/markdown/);
  expect(result?.headers.get('set-cookie')).toBeNull();
  expect(await result?.text()).toBe('skill text');
  expect(requests[0]?.url).toBe(origin + path);
  expect(requests[0]?.headers.has('cookie')).toBe(false);
  expect(requests[0]?.headers.has('authorization')).toBe(false);
  const head = await agentGuideResponse(new Request(request.url, { method: 'HEAD' }), path, env);
  expect(head?.status).toBe(200);
  expect(head?.body).toBeNull();
  const post = await agentGuideResponse(new Request(request.url, { method: 'POST' }), path, env);
  expect(post?.status).toBe(405);
  expect(await agentGuideResponse(request, '/agents/skills/private.json', env)).toBeUndefined();
  expect(requests).toHaveLength(2);
});

test('the Worker answers crawler files and agent guides before session and kernel', async () => {
  server = await startDevServer({
    env: { KERNEL_ORIGIN: kernel.url.origin, PUBLIC_ORIGIN: origin },
    warmUpPaths: [],
    firstPath: '/robots.txt',
  });
  const base = server.origin;
  kernelRequests.length = 0;
  const session = { cookie: '__Host-rezics_session=' + 'a'.repeat(43) };
  const robots = await fetch(`${base}/robots.txt`, { headers: session, redirect: 'manual' });
  expect(robots.status).toBe(200);
  expect(robots.headers.get('set-cookie')).toBeNull();
  expect(robots.headers.get('cache-control')).toBe('public, max-age=3600');
  const text = await robots.text();
  expect(text).toContain('Disallow: /en/settings');
  expect(text).toContain(`Sitemap: ${origin}/sitemap.xml`);

  // A missing static guide must not turn into an HTML page via the locale redirect.
  const guide = async (path: string) => {
    const response = await fetch(base + path, {
      headers: { ...session, 'accept-language': 'zh-Hant' },
      redirect: 'manual',
    });
    expect(response.status, path).toBe(200);
    expect(response.headers.get('content-type'), path).not.toContain('text/html');
    expect(response.headers.get('set-cookie'), path).toBeNull();
    return response.text();
  };
  const entry = await guide('/llms.txt');
  expect(entry).toContain('/agents/index.json');
  const manifest: { guide: string; skills: { href: string; name: string }[] } = JSON.parse(
    await guide('/agents/index.json'),
  );
  const setup = await guide(manifest.guide);
  expect(manifest.skills.length).toBeGreaterThan(0);
  for (const { href, name } of manifest.skills) {
    expect(disallowed(text, href)).toBe(false);
    expect(entry).toContain(href);
    expect(setup).toContain(href);
    expect(await guide(href)).toContain('name: ' + name);
  }

  const index = await fetch(`${base}/sitemap.xml`, { headers: session, redirect: 'manual' });
  expect(index.status).toBe(503);
  expect(index.headers.get('retry-after')).toBe('3600');
  expect(index.headers.get('cache-control')).toBe('no-store');
  expect(index.headers.get('set-cookie')).toBeNull();
  await index.arrayBuffer();

  const file = await fetch(`${base}/sitemap-subjects-${digest}.xml.gz`, { headers: session, redirect: 'manual' });
  expect(file.status).toBe(404);
  expect(file.headers.get('set-cookie')).toBeNull();
  await file.arrayBuffer();
  const malformed = await fetch(`${base}/sitemap-nope.xml.gz`, { redirect: 'manual' });
  expect(malformed.status).toBe(404);
  await malformed.arrayBuffer();

  expect(kernelRequests).toEqual([]);
}, 300_000);

test('HEAD errors have the same status and headers as GET, with no body and at most one bucket get', async () => {
  const valid = `/sitemap-subjects-${digest}.xml.gz`;
  for (const path of ['/sitemap.xml', valid, '/sitemap-malformed.xml.gz']) {
    for (const mode of ['missing', 'unbound', 'failed'] as const) {
      let gets = 0;
      const bucket = {
        get: async () => {
          gets += 1;
          if (mode === 'failed') throw new Error('unavailable');
          return null;
        },
      };
      const binding = mode === 'unbound' ? {} : { SITEMAPS: bucket as unknown as R2Bucket };
      const get = (await sitemapResponse(new Request(`${origin}${path}`), binding))!;
      const head = (await sitemapResponse(new Request(`${origin}${path}`, { method: 'HEAD' }), binding))!;
      expect(head.status).toBe(get.status);
      expect([...head.headers]).toEqual([...get.headers]);
      expect(head.body).toBeNull();
      expect(await head.text()).toBe('');
      expect(get.status).toBe(
        path.includes('malformed') ? 404 : mode !== 'missing' || path === '/sitemap.xml' ? 503 : 404,
      );
      expect(gets).toBe(mode === 'unbound' || path.includes('malformed') ? 0 : 2);
      await get.arrayBuffer();
    }
  }
});

test('native bodyless preconditions preserve 412 versus 304 and ignore superseded date validators', async () => {
  const uploaded = new Date('2026-10-20T03:00:00Z');
  const older = new Date(uploaded.valueOf() - 1_000).toUTCString();
  const later = new Date(uploaded.valueOf() + 1_000).toUTCString();
  const cases: { headers: Record<string, string>; status: number }[] = [
    { headers: { 'if-match': '"other"' }, status: 412 },
    { headers: { 'if-match': 'W/"etag"' }, status: 412 },
    { headers: { 'if-match': '"other"', 'if-none-match': '"etag"' }, status: 412 },
    { headers: { 'if-unmodified-since': older }, status: 412 },
    { headers: { 'if-none-match': 'W/"etag"' }, status: 304 },
    { headers: { 'if-none-match': '*' }, status: 304 },
    { headers: { 'if-modified-since': uploaded.toUTCString() }, status: 304 },
    { headers: { 'if-modified-since': later }, status: 304 },
    { headers: { 'if-match': '*', 'if-unmodified-since': older }, status: 200 },
    { headers: { 'if-none-match': '"other"', 'if-modified-since': later }, status: 200 },
  ];
  for (const path of ['/sitemap.xml', `/sitemap-subjects-${digest}.xml.gz`]) {
    for (const { headers, status } of cases) {
      for (const method of ['GET', 'HEAD']) {
        let gets = 0;
        const bucket = {
          async get(_key: string, { onlyIf }: { onlyIf: Headers }) {
            gets += 1;
            if ('if-match' in headers) expect(onlyIf.has('if-unmodified-since')).toBe(false);
            if ('if-none-match' in headers) expect(onlyIf.has('if-modified-since')).toBe(false);
            const meta = { key: _key, etag: 'etag', httpEtag: '"etag"', uploaded, size: 4 };
            // R2 supplies metadata alone when a native precondition fails.
            return status === 200 ? { ...meta, body: new Response('file').body! } : meta;
          },
        };
        const response = (await sitemapResponse(new Request(`${origin}${path}`, { method, headers }), {
          SITEMAPS: bucket as unknown as R2Bucket,
        }))!;
        expect(response.status).toBe(status);
        expect(response.headers.get('etag')).toBe('"etag"');
        expect(response.headers.get('cache-control')).toBe(
          path === '/sitemap.xml' ? 'public, max-age=300' : 'public, max-age=86400, immutable',
        );
        expect(await response.text()).toBe(status === 200 && method === 'GET' ? 'file' : '');
        expect(gets).toBe(1);
      }
    }
  }
});
