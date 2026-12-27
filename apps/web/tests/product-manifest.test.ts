import { expect, test } from 'bun:test';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProductEntry } from '../src/product-entry-config';
import { productManifestResponse } from '../src/product-manifest.server';
import { ShellZoneHeaderProvider } from '../src/shell/zone-header';
import { renderedDocument } from './support/rendered-document';

const origin = 'https://work.example.test';
const dialogue: ProductEntry = { origin, mode: 'site', product: 'conversations' };

function read(path: string, site?: ProductEntry, method = 'GET') {
  const url = new URL(path, origin);
  const request = new Request(url, {
    method,
    headers: { cookie: 'rezics_locale=de', 'accept-language': 'fr', 'x-forwarded-host': 'elsewhere.example.test' },
  });
  return productManifestResponse(request, url, site);
}

async function shell(path: string) {
  const root = createRootRoute();
  const routes = ['knowledge/notebooks/$id', 'knowledge/documents/$id', 'conversations/$id', 'studio', 'zones/$id'].map(
    (path) => createRoute({ getParentRoute: () => root, path }),
  );
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  const header = createElement(ShellZoneHeaderProvider, { children: null });
  return renderedDocument(renderToStaticMarkup(createElement(RouterContextProvider, { router, children: header })));
}

test('a private or shared deep link installs its product start without the open record or selection', async () => {
  const ids = new Set<string>();
  for (const [path, label, start] of [
    ['/knowledge/notebooks/private?memo=secret#capture', 'Notes', '/en/knowledge'],
    ['/knowledge/documents/public?revisionId=pinned', 'Research', '/en/knowledge/research'],
    ['/studio?chapter=private', 'Studio', '/en/studio'],
    ['/conversations/public?revisionId=pinned#message-answer', 'Dialogue', '/en/studio/conversations'],
  ] as const) {
    const head = await shell(path);
    const links = head.querySelectorAll('link[rel="manifest"]');
    expect(links).toHaveLength(1);
    const href = links[0]!.getAttribute('href')!;
    expect(head.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content')).toBe(label);
    const manifest = (await read(href)!.json()) as { id: string };
    expect(manifest).toMatchObject({ short_name: label, display: 'standalone', start_url: start, scope: start });
    ids.add(manifest.id);
  }
  expect(ids.size).toBe(4);
  expect(ids.has('/')).toBe(false);
  const zone = await shell('/zones/guide');
  expect(zone.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe('/manifest.webmanifest');
  expect(zone.querySelector('meta[name="apple-mobile-web-app-title"]')).toBeNull();
  expect((await shell('/studio/unrecognized')).querySelector('link[rel="manifest"]')).toBeNull();
});

test('one admitted Dialogue installation keeps its identity when the language changes', async () => {
  const path = '/_apps/dialogue/ja.webmanifest';
  const response = read(path, dialogue)!;
  expect(response.headers.get('content-type')).toBe('application/manifest+json');
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(response.headers.has('set-cookie')).toBe(false);
  const manifest = (await response.json()) as { id: string };
  expect(manifest).toMatchObject({
    id: '/_apps/dialogue',
    lang: 'ja',
    short_name: '対話',
    start_url: '/ja/studio/conversations',
    scope: '/ja/studio/conversations',
    icons: expect.arrayContaining([
      expect.objectContaining({ src: '/rezics-192.png', sizes: '192x192' }),
      expect.objectContaining({ src: '/rezics-512.png', sizes: '512x512' }),
      expect.objectContaining({ src: '/rezics-maskable.png', purpose: 'maskable' }),
    ]),
  });
  const english = await read('/_apps/dialogue/en.webmanifest', dialogue)!.json();
  expect(english).toMatchObject({ id: manifest.id, start_url: '/en/studio/conversations' });
  const head = read(path, dialogue, 'HEAD')!;
  expect(head.status).toBe(200);
  expect(head.body).toBeNull();
  expect(read(path, dialogue, 'POST')?.status).toBe(405);
});

test('a reconfigured site cannot renew a different product or turn malformed installation URLs into pages', () => {
  const path = '/_apps/dialogue/ja.webmanifest';
  for (const site of [
    { ...dialogue, product: 'studio' },
    { ...dialogue, mode: 'redirect' },
    { ...dialogue, origin: 'https://other.example.test' },
    { origin, mode: 'site', zoneId: '0193ca00-0000-7000-8000-000000000029' },
  ] as const) {
    const refused = read(path, site)!;
    expect(refused.status).toBe(404);
    expect(refused.headers.has('location')).toBe(false);
    expect(refused.headers.get('cache-control')).toContain('no-store');
  }
  for (const invalid of [
    path + '?return_to=private',
    path + '/extra',
    '/_apps/dialogue/zh.webmanifest',
    '/_apps/__proto__/en.webmanifest',
    '/_apps/notes/en.json',
  ])
    expect(read(invalid)?.status).toBe(404);
  expect(read('/manifest.webmanifest')).toBeUndefined();
  expect(read('/studio-offline/worker.js')).toBeUndefined();
});
