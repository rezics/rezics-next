import { expect, test } from 'bun:test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { devDocumentStylesheetHeaders } from '../scripts/dev-document-stylesheet.ts';

test('document hints use the currently emitted CSS and preserve the response owner’s links', async () => {
  const original = '</page>; rel=canonical';
  let asset: string | undefined;
  const handler = devDocumentStylesheetHeaders(() => asset);
  const server = createServer((request, response) => {
    handler(request, response, () => {
      response.writeHead(request.url === '/redirect' ? 302 : 200, {
        Link: original,
        'Content-Type': request.url === '/data' ? 'application/json' : 'text/html; charset=utf-8',
      });
      response.end();
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  try {
    const { port } = server.address() as AddressInfo;
    async function link(path = '/', accept = 'text/html', method = 'GET') {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: { accept },
        redirect: 'manual',
      });
      await response.arrayBuffer();
      return response.headers.get('Link');
    }
    expect(await link()).toBe(original);
    for (asset of ['assets/document-first.css', 'assets/document-updated.css']) {
      expect(await link()).toBe(`${original}, </${asset}>; rel=preload; as=style`);
    }
    expect(await link('/data')).toBe(original);
    expect(await link('/redirect')).toBe(original);
    expect(await link('/', 'application/json')).toBe(original);
    expect(await link('/', 'text/html', 'HEAD')).toBe(original);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
});

test('only the emitted document bytes get an immutable browser cache lifetime', async () => {
  let file = 'assets/document-original.css';
  const handler = devDocumentStylesheetHeaders(() => file);
  const server = createServer((request, response) => {
    handler(request, response, () => {
      const status = Number(request.headers['x-test-status'] ?? 200);
      response.setHeader('Content-Type', String(request.headers['x-test-type'] ?? 'text/css'));
      if (request.headers['x-test-policy'])
        response.setHeader('Cache-Control', String(request.headers['x-test-policy']));
      if (request.headers['x-test-cookie']) response.setHeader('Set-Cookie', 'test=yes');
      response.writeHead(status);
      response.end();
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  try {
    const { port } = server.address() as AddressInfo;
    const cached = async (path: string, method = 'GET', headers: Record<string, string> = {}) => {
      const response = await fetch(`http://127.0.0.1:${port}/${path}`, { method, headers });
      await response.arrayBuffer();
      return response.headers.get('Cache-Control');
    };
    const immutable = 'private, max-age=31536000, immutable';
    expect(await cached(file)).toBe(immutable);
    expect(await cached(file, 'HEAD')).toBe(immutable);
    expect(await cached(file, 'POST')).toBeNull();
    expect(await cached(file + '?raw')).toBeNull();
    expect(await cached(file, 'GET', { 'x-test-status': '404' })).toBeNull();
    expect(await cached(file, 'GET', { 'x-test-type': 'text/html' })).toBeNull();
    expect(await cached(file, 'GET', { 'x-test-cookie': '1' })).toBeNull();
    expect(await cached(file, 'GET', { 'x-test-policy': 'no-store' })).toBe('no-store');
    file = 'assets/document-updated.css';
    expect(await cached('assets/document-original.css')).toBeNull();
    expect(await cached(file)).toBe(immutable);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
});
