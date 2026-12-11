import { gzipSync } from 'node:zlib';

/**
 * Guest-only loopback comparison for production previews that serve identity assets. Keep the browser's
 * normal network stack and cache, changing only the representation of successful JS and CSS responses.
 */
export function startCompressedPreview(origin: string) {
  const upstream = new URL(origin);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(upstream.hostname))
    throw new Error('The compression comparison requires a local native preview');
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const target = new URL(upstream.origin);
      target.pathname = url.pathname;
      target.search = url.search;
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.set('accept-encoding', 'identity');
      if (headers.get('origin') === url.origin) headers.set('origin', upstream.origin);
      const referrer = headers.get('referer');
      if (referrer?.startsWith(url.origin + '/'))
        headers.set('referer', upstream.origin + referrer.slice(url.origin.length));
      const response = await fetch(target, {
        headers,
        method: request.method,
        body: request.body,
        redirect: 'manual',
        signal: request.signal,
      });
      if (
        request.method !== 'GET' ||
        response.status !== 200 ||
        !/\.(?:m?js|css)$/.test(url.pathname) ||
        response.headers.has('content-encoding') ||
        response.headers.has('set-cookie') ||
        !request.headers.get('accept-encoding')?.includes('gzip')
      )
        return response;
      const encoded = gzipSync(await response.arrayBuffer(), { level: 6 });
      const result = new Headers(response.headers);
      result.delete('content-length');
      result.delete('etag');
      result.set('content-encoding', 'gzip');
      result.append('vary', 'accept-encoding');
      return new Response(encoded, { headers: result });
    },
  });
  return { origin: server.url.origin, close: () => server.stop(true) };
}
