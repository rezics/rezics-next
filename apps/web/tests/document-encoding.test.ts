import { expect, test } from 'bun:test';
import { encodePublicDocument } from '../src/shell/document-encoding.ts';

function request(offer: string, headers?: Record<string, string>): Request {
  return new Request('https://rezics.test/en/books', { headers: { 'accept-encoding': offer, ...headers } });
}

function html(headers?: Record<string, string>): Response {
  return new Response('<p>Published</p>', { headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });
}

test('public documents honor the browser encodings and existing response variation', () => {
  for (const [offer, expected] of [
    ['', null],
    ['br, gzip', 'br'],
    ['gzip;q=0.8, br;q=0.2', 'gzip'],
    ['gzip;q=0, *;q=0.3', 'br'],
    ['gzip;q=0, br;q=0', null],
    ['gzip;q=0.1, identity;q=1', null],
  ] as const) {
    const response = encodePublicDocument(request(offer), html({ vary: 'Accept-Language' }));
    expect(response.headers.get('content-encoding')).toBe(expected);
    expect(response.headers.get('vary')).toBe('Accept-Language, Accept-Encoding');
  }
  const cloudflareRequest = Object.assign(request('br, gzip'), { cf: { clientAcceptEncoding: 'identity' } });
  expect(encodePublicDocument(cloudflareRequest, html()).headers.has('content-encoding')).toBe(false);
  const conditional = encodePublicDocument(request('br'), new Response(null, { status: 304 }));
  expect(conditional.headers.get('vary')).toBe('Accept-Encoding');
  expect(conditional.body).toBeNull();
});

test('response encoding leaves credentials and explicit representation constraints with their owner', () => {
  for (const [incoming, outgoing] of [
    [request('br', { cookie: 'reader=session' }), html()],
    [request('gzip', { authorization: 'reader' }), html()],
    [request('gzip'), html({ 'cache-control': 'public, no-transform' })],
    [request('gzip'), html({ 'set-cookie': 'session=value' })],
    [request('br'), html({ 'content-encoding': 'gzip' })],
    [request('gzip'), new Response('{}', { headers: { 'content-type': 'application/json' } })],
  ] as const) {
    for (const transport of ['worker', 'proxy'] as const)
      expect(encodePublicDocument(incoming, outgoing, transport)).toBe(outgoing);
  }
});

test('the emulated Worker leaves the stream and length for negotiation at the browser-facing proxy', async () => {
  const original = html({ vary: 'Accept-Language', 'content-length': '16' });
  const result = encodePublicDocument(request('br, gzip'), original, 'proxy');
  expect(result.headers.get('vary')).toBe('Accept-Language, Accept-Encoding');
  expect(result.headers.get('content-encoding')).toBeNull();
  expect(result.headers.get('content-length')).toBe('16');
  expect(await result.text()).toBe('<p>Published</p>');
  const conditional = encodePublicDocument(request('br'), new Response(null, { status: 304 }), 'proxy');
  expect(conditional.headers.get('vary')).toBe('Accept-Encoding');
  expect(conditional.body).toBeNull();
});

test('a reader disconnect cancels the rendered stream and encoding never broadens HTML caching', async () => {
  let cancellation: unknown;
  const body = new ReadableStream<Uint8Array>({
    cancel(reason) {
      cancellation = reason;
    },
  });
  const original = new Response(body, {
    headers: { 'content-type': 'text/html', 'cache-control': 'private, no-store' },
  });
  const streamed = encodePublicDocument(request('gzip'), original);
  expect(streamed.headers.get('cache-control')).toBe('private, no-store');
  expect(streamed.headers.get('content-encoding')).toBe('gzip');
  expect(streamed.bodyUsed).toBe(false);
  await streamed.body!.cancel('reader disconnected');
  expect(cancellation).toBe('reader disconnected');
});
