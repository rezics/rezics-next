import { expect, test } from 'bun:test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { devDocumentStylePreload } from '../scripts/dev-document-stylesheet.ts';

test('document hints use the currently emitted CSS and preserve the response owner’s links', async () => {
  const original = '</page>; rel=canonical';
  let asset: string | undefined;
  const handler = devDocumentStylePreload(() => asset);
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
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { accept }, redirect: 'manual' });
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
