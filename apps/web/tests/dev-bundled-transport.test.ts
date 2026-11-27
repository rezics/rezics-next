import { expect, test } from 'bun:test';
import { createServer, get, type IncomingHttpHeaders, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { brotliCompressSync, brotliDecompressSync, constants, gunzipSync, inflateSync } from 'node:zlib';
import { devResponseCompression } from '../scripts/dev-bundled-transport';

test('managed browser transport negotiates eligible documents without changing their contents', async () => {
  const html = '<p>Published reading page</p>'.repeat(200);
  const compress = devResponseCompression();
  const server = createServer((request, response) => {
    compress(request, response, () => {
      response.setHeader('Content-Type', 'text/html');
      if (request.url !== '/unmarked') response.setHeader('Vary', 'Cookie, Accept-Encoding');
      if (request.url === '/session') response.setHeader('Set-Cookie', 'session=reader');
      if (request.url === '/original') response.setHeader('Cache-Control', 'no-transform');
      response.end(html);
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  try {
    const { port } = server.address() as AddressInfo;
    for (const [path, offer, cookie, expected] of [
      ['/books', 'br, gzip', false, 'br'],
      ['/books', 'gzip;q=1, br;q=0.1', false, 'gzip'],
      ['/books', 'br;q=0, gzip;q=0', false, undefined],
      ['/books', 'br;q=0.1, identity;q=1', false, undefined],
      ['/books', 'br', true, undefined],
      ['/unmarked', 'br', false, undefined],
      ['/original', 'br', false, undefined],
      ['/session', 'br', false, undefined],
    ] as const) {
      const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
        get(
          { host: '127.0.0.1', port, path, headers: { 'Accept-Encoding': offer, ...(cookie && { Cookie: 'a=b' }) } },
          resolve,
        ).on('error', reject);
      });
      const chunks: Buffer[] = [];
      for await (const chunk of response) chunks.push(Buffer.from(chunk));
      const raw = Buffer.concat(chunks);
      expect(response.headers['content-encoding']).toBe(expected);
      const decoded = expected === 'br' ? brotliDecompressSync(raw) : expected === 'gzip' ? gunzipSync(raw) : raw;
      expect(decoded.toString()).toBe(html);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('bundled files reuse negotiated bytes until Vite replaces the output', async () => {
  const moduleText = Array.from({ length: 1500 }, (_, index) => `export const book${index} = ${index % 31};`).join(
    '\n',
  );
  const encoded = (source: string, quality: number) =>
    brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } });
  let file = { source: moduleText, etag: 'W/"1"' };
  const compress = devResponseCompression((path) => (path === 'assets/index.js' ? file : undefined));
  const ended: unknown[] = [];
  const server = createServer((request, response) => {
    const end = response.end.bind(response);
    response.end = function (body?: unknown) {
      ended.push(body);
      return Reflect.apply(end, response, arguments);
    };
    compress(request, response, () => {
      response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      response.setHeader('ETag', file.etag);
      if (request.headers['if-none-match'] === file.etag) {
        response.statusCode = 304;
        response.end();
        return;
      }
      if (request.url?.endsWith('?original')) response.setHeader('Cache-Control', 'public, no-transform');
      if (request.url?.endsWith('?mapped')) return void response.end(file.source.toUpperCase());
      response.end(file.source);
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const { port } = server.address() as AddressInfo;
  async function asset(offer: string, suffix = '', headers?: IncomingHttpHeaders) {
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get(
        {
          host: '127.0.0.1',
          port,
          path: '/assets/index.js' + suffix,
          headers: { 'Accept-Encoding': offer, ...headers },
        },
        resolve,
      ).on('error', reject);
    });
    const chunks = [];
    for await (const chunk of response) chunks.push(Buffer.from(chunk));
    return { response, body: Buffer.concat(chunks) };
  }
  try {
    const [first, second] = await Promise.all([asset('gzip'), asset('gzip')]);
    expect(gunzipSync(first.body).toString()).toBe(file.source);
    expect(second.body.equals(first.body)).toBe(true);
    expect(first.response.headers['content-length']).toBe(String(first.body.length));
    expect(first.response.headers.vary).toContain('Accept-Encoding');
    expect(ended).toHaveLength(2);
    expect(Buffer.isBuffer(ended[0])).toBe(true);
    expect(ended[1]).toBe(ended[0]);
    const preferred = await asset('gzip, br');
    expect(preferred.response.headers['content-encoding']).toBe('br');
    expect(brotliDecompressSync(preferred.body).toString()).toBe(file.source);
    expect(preferred.body).toEqual(encoded(file.source, 2));
    const secondBrotli = await asset('br');
    expect(secondBrotli.body).toEqual(preferred.body);
    const denser = encoded(file.source, 5);
    expect(denser.length).toBeLessThan(preferred.body.length);
    let delivered = secondBrotli;
    for (let attempt = 0; attempt < 100 && !delivered.body.equals(denser); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      delivered = await asset('br');
    }
    expect(delivered.body).toEqual(denser);
    expect(delivered.response.headers.etag).toBe(file.etag);
    expect(brotliDecompressSync(delivered.body).toString()).toBe(file.source);
    expect((await asset('br', '', { range: 'bytes=0-99' })).body.toString()).toBe(file.source);
    const deflated = await asset('deflate;q=1,gzip;q=0.2');
    expect(deflated.response.headers['content-encoding']).toBe('deflate');
    expect(inflateSync(deflated.body).toString()).toBe(file.source);
    expect((await asset('identity')).body.toString()).toBe(file.source);
    expect((await asset('gzip', '?original')).body.toString()).toBe(file.source);
    expect(gunzipSync((await asset('gzip', '?mapped')).body).toString()).toBe(file.source.toUpperCase());
    const validated = await asset('gzip', '', { 'if-none-match': file.etag });
    expect(validated.response.statusCode).toBe(304);
    expect(validated.body.length).toBe(0);
    const previous = file.etag;
    file = { source: 'updated emitted module\n'.repeat(200), etag: 'W/"2"' };
    const replaced = await asset('gzip', '', { 'if-none-match': previous });
    expect(replaced.response.statusCode).toBe(200);
    expect(replaced.response.headers.etag).toBe(file.etag);
    expect(gunzipSync(replaced.body).toString()).toBe(file.source);
    expect(ended.at(-1)).not.toBe(ended[0]);
    expect((await asset('br')).body).toEqual(encoded(file.source, 2));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
