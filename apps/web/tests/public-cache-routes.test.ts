import { expect, mock, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRouter } from '@tanstack/react-router';
import { anonymousReadMode } from '../src/reader/lifetime/contract.ts';
import { publicCacheGrowthSample, publicCacheSamples } from './support/public-cache-samples.ts';

mock.module('cloudflare:workers', () => ({ env: {} }));

const [{ routeTree }, { isPublicCacheRequest }, { cachePublicPage }] = await Promise.all([
  import('../src/routeTree.gen'),
  import('../src/router.tsx'),
  import('../src/security/page-cache.ts'),
]);

type RouteNode = {
  options?: { id?: string; path?: string; staticData?: { publicCache?: boolean } };
  children?: Record<string, RouteNode>;
};

function markedRouteIds(route: RouteNode): string[] {
  const id = route.options?.id ?? route.options?.path;
  return [
    ...(route.options?.staticData?.publicCache === true && id ? [id] : []),
    ...Object.values(route.children ?? {}).flatMap(markedRouteIds),
  ];
}

class MemoryCache {
  private readonly entries = new Map<string, Response>();

  async match(request: Request): Promise<Response | undefined> {
    return this.entries.get(request.url)?.clone();
  }

  async put(request: Request, response: Response): Promise<void> {
    this.entries.set(request.url, response.clone());
  }
}

class FakeHtmlRewriter {
  on(): this {
    return this;
  }

  async transform(response: Response): Promise<Response> {
    return response;
  }
}

const originalHtmlRewriter = globalThis.HTMLRewriter;

test('the generated router marks only the public page routes for shared caching', () => {
  const expected = [
    '/',
    '/realms/$id',
    '/realms/by-address/$address',
    '/threads/$id_/$slug',
    '/@{$handle}',
    '/@{$handle}_/$view',
    '/catalogue/',
    '/collections/',
    '/collections/$id',
  ].toSorted();
  expect(markedRouteIds(routeTree as unknown as RouteNode).toSorted()).toEqual(expected);
  expect(Object.keys(publicCacheSamples).toSorted()).toEqual(expected);

  for (const path of Object.values(publicCacheSamples)) {
    expect(isPublicCacheRequest(new Request(`https://rezics.test${path}`)), path).toBe(true);
  }

  for (const path of [
    '/en/search?q=The',
    '/en/zones',
    '/en/realms/directory',
    '/en/discover',
    '/en/library/',
    '/en/settings',
    '/en/my/paths',
    '/en/npm',
    '/en/npm/aurora/ui',
    '/en/p/settings/public',
    '/en/checkout',
    '/en/offers/offer-1',
    '/en/orders/order-1',
    '/en/curate/presentation',
    '/en/collections/new',
    '/en/collections/mine',
    '/en/discussions/new/00000000-0000-8000-8000-000000000000',
  ]) {
    expect(isPublicCacheRequest(new Request(`https://rezics.test${path}`)), `${path} must stay private`).toBe(false);
  }
});

test('the live Books binding and its independent Book reader stay outside shared caching', () => {
  const path = '/books/00000000-0000-4000-8000-000000000001/read';
  const router = createRouter({
    routeTree,
    history: createMemoryHistory(),
    context: { queryClient: new QueryClient(), credentialMode: anonymousReadMode },
  });
  const discovery = new Request(`https://rezics.test/en${path}?view=catalogues`);
  const reader = new Request(`https://rezics.test/en${path}`);
  const catalogue = new Request('https://rezics.test/en/books');
  expect({
    matches: router.matchRoutes(path, { view: 'catalogues' }).map((match) => match.routeId),
    discoveryPublic: isPublicCacheRequest(discovery),
    readerPublic: isPublicCacheRequest(reader),
    cataloguePublic: isPublicCacheRequest(catalogue),
  }).toEqual({
    matches: ['__root__', '/books_/$id/read'],
    discoveryPublic: false,
    readerPublic: false,
    cataloguePublic: false,
  });
});

test('a recorded public thread renders current disclosure on every anonymous request', async () => {
  globalThis.HTMLRewriter = FakeHtmlRewriter as never;
  const request = new Request(`https://rezics.test${publicCacheGrowthSample}`);
  let renderCalls = 0;
  const options = {
    publicRoute: isPublicCacheRequest(request),
    cache: new MemoryCache(),
    buildId: 'test-build',
    dehydratedData: () => ({ page: 'recorded-thread' }),
    freshNonce: () => 'fresh-nonce',
    render: async () => {
      renderCalls += 1;
      return new Response('<html><head></head><body>recorded thread</body></html>', {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  };

  try {
    const first = await cachePublicPage(request, options);
    const second = await cachePublicPage(request, options);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=0, must-revalidate');
    expect(renderCalls).toBe(2);
  } finally {
    if (originalHtmlRewriter === undefined) delete (globalThis as { HTMLRewriter?: unknown }).HTMLRewriter;
    else globalThis.HTMLRewriter = originalHtmlRewriter;
  }
});

test('an anonymous private-collection not-found response stays out of the shared cache', async () => {
  const request = new Request('https://rezics.test/en/collections/private-collection');
  const cache = new MemoryCache();
  let renderCalls = 0;
  const options = {
    publicRoute: isPublicCacheRequest(request),
    cache,
    buildId: 'test-build',
    dehydratedData: () => ({ page: 'private-collection-not-found' }),
    render: async () => {
      renderCalls += 1;
      return new Response('<html><body>Not found</body></html>', {
        status: 404,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  };

  const first = await cachePublicPage(request, options);
  const second = await cachePublicPage(request, options);
  expect(first.status).toBe(404);
  expect(second.status).toBe(404);
  expect(second.headers.get('cache-control')).toBe('private, no-store');
  expect(renderCalls).toBe(2);
  expect(cache.entries.size).toBe(0);
});
