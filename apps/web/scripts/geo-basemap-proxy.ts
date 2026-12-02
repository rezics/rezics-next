import { request as upstreamRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const route = '/geo-basemap/';
const forwardedHeaders = [
  'range',
  'if-match',
  'if-none-match',
  'if-range',
  'origin',
  'access-control-request-method',
  'access-control-request-headers',
] as const;

export function geoBasemapProxy(configured: string | undefined): Plugin[] {
  if (!configured) return [];
  const port = Number(configured);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid REZICS_GEO_BASEMAP_PORT');

  function forward(request: IncomingMessage, response: ServerResponse, next: () => void) {
    const original = request.url;
    if (!original?.startsWith(route)) return next();

    const headers: Record<string, string | string[]> = {};
    for (const name of forwardedHeaders) {
      const value = request.headers[name];
      if (value !== undefined) headers[name] = value;
    }
    const upstream = upstreamRequest(
      {
        hostname: '127.0.0.1',
        port,
        path: original.slice(route.length - 1),
        method: request.method ?? 'GET',
        headers,
      },
      (asset) => {
        response.writeHead(asset.statusCode ?? 502, asset.headers);
        asset.on('error', () => response.destroy());
        asset.pipe(response);
      },
    );
    upstream.on('error', () => {
      if (response.destroyed) return;
      if (response.headersSent) return response.destroy();
      response.writeHead(502, { 'Cache-Control': 'no-store' });
      response.end();
    });
    response.on('close', () => upstream.destroy());
    upstream.end();
  }

  return [
    {
      name: 'geo-basemap-proxy',
      configureServer: {
        order: 'pre',
        handler(server) {
          server.middlewares.use(forward);
        },
      },
      // Install ahead of Cloudflare's catch-all preview middleware.
      configurePreviewServer: {
        order: 'pre',
        handler(server) {
          server.middlewares.use(forward);
        },
      },
    },
  ];
}
