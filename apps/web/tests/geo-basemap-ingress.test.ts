import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { get, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { createServer, preview, type InlineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import { serveGeoBasemap } from '../../../tools/geo-basemap/serve.ts';
import { geoBasemapProxy } from '../scripts/geo-basemap-proxy.ts';

async function read(url: URL, headers: IncomingHttpHeaders) {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, { headers, signal: AbortSignal.timeout(10_000) }, resolve).on('error', reject);
  });
  const chunks: Buffer[] = [];
  for await (const chunk of response) chunks.push(Buffer.from(chunk));
  return { status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) };
}

function catchAll(request: IncomingMessage, response: ServerResponse) {
  response.end(JSON.stringify([request.url, request.headers.cookie, request.headers.authorization]));
}

const webFallback: Plugin = {
  name: 'geo-basemap-ingress-test-fallback',
  configureServer(server) {
    server.middlewares.use(catchAll);
  },
  configurePreviewServer(server) {
    server.middlewares.use(catchAll);
  },
};

// Run from the repository root with bun test apps/web/tests/geo-basemap-ingress.test.ts.
test.each(['dev', 'preview'] as const)(
  'Vite %s proxies only the public basemap paths ahead of the Web handler',
  async (mode) => {
    const scratch = resolve(import.meta.dir, '../../../.temp');
    await mkdir(scratch, { recursive: true });
    const directory = await mkdtemp(join(scratch, 'geo-basemap-ingress-'));
    let assets: ReturnType<typeof Bun.serve> | undefined;
    let web: PreviewServer | ViteDevServer | undefined;
    try {
      const origin = join(directory, 'origin');
      const version = 'test-release';
      const path = 'versions/test-release/regions/tokyo.pmtiles';
      const payload = Buffer.from([5, 8, 0, 133, 254, 42]);
      const sha256 = createHash('sha256').update(payload).digest('hex');
      const etag = '"' + sha256 + '"';
      await mkdir(join(origin, 'versions/test-release/regions'), { recursive: true });
      await writeFile(join(origin, path), payload);
      await writeFile(
        join(origin, 'versions/test-release/manifest.json'),
        JSON.stringify({ schemaVersion: 1, version, assets: [{ path, bytes: payload.length, sha256 }] }),
      );
      const upstream: Request[] = [];
      const serve = serveGeoBasemap(origin);
      assets = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch(request) {
          upstream.push(request);
          return serve(request);
        },
      });
      const loopback = { host: '127.0.0.1', port: 0, strictPort: true };
      const config: InlineConfig = {
        root: directory,
        cacheDir: join(directory, 'vite-cache'),
        configFile: false,
        envFile: false,
        appType: 'custom',
        publicDir: false,
        logLevel: 'silent',
        optimizeDeps: { noDiscovery: true, include: [] },
        // Put the catch-all first to exercise Vite's hook priority in both modes.
        plugins: [webFallback, ...geoBasemapProxy(String(assets.port))],
        server: { ...loopback, hmr: false, watch: null },
        preview: loopback,
      };
      if (mode === 'preview') {
        web = await preview(config);
      } else {
        const dev = await createServer(config);
        web = dev;
        await dev.listen();
      }
      const address = web.httpServer?.address();
      if (!address || typeof address === 'string') throw new Error('Vite did not start on a loopback port');
      const site = new URL('http://127.0.0.1:' + address.port);
      const asset = new URL('/geo-basemap/' + path + '?probe=range', site);
      const credentials = { cookie: 'session=reader-fixture', authorization: 'Bearer reader-fixture' };
      const partial = await read(asset, {
        ...credentials,
        'accept-encoding': 'br, gzip',
        range: 'bytes=1-4',
        'if-range': etag,
      });
      expect(partial.status).toBe(206);
      expect(partial.headers['accept-ranges']).toBe('bytes');
      expect(partial.headers['content-range']).toBe('bytes 1-4/6');
      expect(partial.headers['content-length']).toBe('4');
      expect(partial.headers['content-encoding']).toBeUndefined();
      expect(partial.headers['cache-control']).toContain('immutable');
      expect(partial.headers['cache-control']).toContain('no-transform');
      expect(partial.headers.etag).toBe(etag);
      expect(partial.body).toEqual(payload.subarray(1, 5));

      const unchanged = await read(asset, { ...credentials, 'if-none-match': etag });
      expect(unchanged.status).toBe(304);
      expect(unchanged.headers.etag).toBe(etag);
      expect(unchanged.body).toHaveLength(0);
      expect(upstream).toHaveLength(2);
      for (const request of upstream) {
        const forwardedUrl = new URL(request.url);
        expect(forwardedUrl.pathname + forwardedUrl.search).toBe('/' + path + '?probe=range');
        expect(request.headers.get('Cookie')).toBeNull();
        expect(request.headers.get('Authorization')).toBeNull();
      }

      const page = await read(new URL('/en/geography', site), credentials);
      expect(page.status).toBe(200);
      expect(JSON.parse(page.body.toString())).toEqual([
        '/en/geography',
        credentials.cookie,
        credentials.authorization,
      ]);
      expect(upstream).toHaveLength(2);
    } finally {
      try {
        await web?.close();
      } finally {
        await assets?.stop(true);
        await rm(directory, { recursive: true });
      }
    }
  },
  30_000,
);
