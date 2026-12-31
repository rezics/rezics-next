import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createKernelClient } from '@rezics/client';
import { readExampleWorkerVars } from '../scripts/dev-vars';
import { parseProductEntries, productOwnsPath, type ProductEntry } from '../src/product-entry-config';
import { productLink, requestProductSite } from '../src/product-entry-navigation';
import { productEntryResponse, type ProductEntryEnv } from '../src/product-entry.server';

const website = 'https://www.example.test';
const alias = 'https://start.example.test';
const zoneId = '0193ca00-0000-7000-8000-000000000029';
const notes = { origin: alias, product: 'notes' };
const unexpectedRead = (): never => {
  throw new Error('Unexpected admission or Kernel read');
};
const bindings = {
  PUBLIC_ORIGIN: website,
  RELEASE_DIGEST: 'fixture-release',
  AUTH_ISSUER: 'https://auth.example.test',
  SITE_ORIGINS: website + ', https://other.example.test',
  KERNEL_ORIGIN: 'https://kernel.example.test',
  PRODUCT_ENTRIES: JSON.stringify([notes]),
  READS_10S: { limit: unexpectedRead },
  READS_60S: { limit: unexpectedRead },
};

type Handlers = Parameters<typeof productEntryResponse>[2];
const application: Handlers['serve'] = async (request, path, zoneReadAdmitted) => {
  expect(path).toBe(new URL(request.url).pathname);
  return Response.json({ url: request.url, method: request.method, zoneReadAdmitted });
};

function visit(
  href: string,
  env: ProductEntryEnv = bindings,
  method = 'GET',
  client: Handlers['client'] = unexpectedRead,
  serve: Handlers['serve'] = unexpectedRead,
  manifest: Handlers['manifest'] = (_request, url) => {
    if (url.pathname.startsWith('/_apps/')) unexpectedRead();
    return undefined;
  },
) {
  const request = new Request(href, {
    method,
    headers: {
      'cf-connecting-ip': '192.0.2.9',
      'x-forwarded-host': 'start.example.test',
      cookie: 'rezics_locale=es; __Host-rezics_session=' + 'a'.repeat(43),
      authorization: 'Bearer fixture',
      range: 'bytes=0-9',
    },
  });
  return productEntryResponse(request, env, {
    client,
    serve,
    manifest,
    sessionApi: (path) => path === '/api/search/suggestions',
  });
}

test('a dedicated root opens a fixed product and leaves language choice to the primary site', async () => {
  const env = {
    ...bindings,
    PRODUCT_ENTRIES: JSON.stringify([
      notes,
      { origin: 'https://work.example.test', product: 'studio' },
      { origin: 'https://chat.example.test', product: 'dialogue' },
    ]),
  };
  for (const [href, method, path] of [
    [alias + '/?return_to=//outside.test&subjectId=private#handoff', 'GET', '/knowledge'],
    ['https://work.example.test/ja?ownerAccount=private', 'HEAD', '/ja/studio'],
    ['https://chat.example.test/zh-Hant/?draftId=private', 'GET', '/zh-Hant/studio/conversations'],
  ] as const) {
    const response = await visit(href, env, method);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(website + path + '#');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(response.body).toBeNull();
  }
  for (const href of [
    'https://start.example.test.extra.test',
    alias + ':8443',
    'http://start.example.test',
    alias + '/zh',
    alias + '/en/knowledge',
    alias + '/auth/callback',
    alias + '/robots.txt',
  ])
    expect((await visit(href, env)).status).toBe(404);
  expect((await visit(alias, env, 'POST')).status).toBe(404);
});

test('an ambiguous or malformed declaration cannot select even an earlier valid entry', async () => {
  for (const invalid of [
    { origin: alias, product: 'studio' },
    { origin: website, product: 'studio' },
    { origin: 'https://other.example.test', product: 'library' },
    { origin: bindings.AUTH_ISSUER, product: 'library' },
    { origin: 'https://*.example.test', product: 'search' },
    { origin: 'https://read.example.test/', product: 'catalogue' },
    { origin: 'https://read.example.test', product: '//outside.test' },
    { origin: 'https://read.example.test', product: 'studio', zoneId },
    { origin: 'https://read.example.test', zoneId: zoneId + '/private' },
  ]) {
    expect((await visit(alias, { ...bindings, PRODUCT_ENTRIES: JSON.stringify([notes, invalid]) })).status).toBe(404);
  }
  expect((await visit(alias, { ...bindings, PUBLIC_ORIGIN: '' })).status).toBe(404);
  expect((await visit(alias, { ...bindings, PRODUCT_ENTRIES: '[' })).status).toBe(404);
});

test('a Zone address rechecks anonymous Home disclosure and stops before a rate-limited read', async () => {
  const keys: string[] = [];
  let success = true;
  const limit = async ({ key }: { key: string }) => {
    keys.push(key);
    return { success };
  };
  const env = {
    ...bindings,
    PRODUCT_ENTRIES: JSON.stringify([{ origin: alias, zoneId }]),
    READS_10S: { limit },
    READS_60S: { limit },
  };
  const zone = {
    id: zoneId,
    visibility: 'public',
    revision: '1',
    labels: {},
    primaryLanguage: null,
    appearance: {},
    navigation: [{ route: '' }],
  };
  let current = zone;
  const reads: { request: Request; credentials: RequestCredentials | undefined }[] = [];
  const fetchZone = (async (input, init) => {
    reads.push({ request: new Request(input, init), credentials: init?.credentials });
    return Response.json({ zone: current });
  }) as typeof fetch;
  const open = () =>
    visit(alias + '/fr?selection=private', env, 'GET', (locale, credential, decorate) => {
      expect(locale).toBe('fr');
      expect(credential).toBeUndefined();
      return createKernelClient(env.KERNEL_ORIGIN, { fetch: decorate!(fetchZone) });
    });
  const first = await open();
  expect(first.headers.get('location')).toBe(website + '/fr/zones/' + zoneId + '#');
  expect(keys).toEqual(['ip:192.0.2.9', 'ip:192.0.2.9']);
  for (const change of [{ visibility: 'unlisted' }, { visibility: 'private' }, { navigation: [] }]) {
    current = { ...zone, ...change };
    const response = await open();
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.has('location')).toBe(false);
    expect(response.body).toBeNull();
  }
  success = false;
  expect((await open()).status).toBe(429);
  expect(reads).toHaveLength(4);
  for (const { request, credentials } of reads) {
    expect(request.url).toBe(env.KERNEL_ORIGIN + '/v1/zones/' + zoneId);
    expect(request.method).toBe('GET');
    expect(credentials).toBe('omit');
    expect(request.headers.has('authorization')).toBe(false);
    expect(request.headers.has('cookie')).toBe(false);
    expect(request.cache).toBe('no-store');
  }
});

test('the Worker omits unused entries and preserves explicit blanks for Zone admission', () => {
  const supplied = {
    PRODUCT_ENTRIES: bindings.PRODUCT_ENTRIES,
    BOOKS_ZONE_ID: '',
    ASSETS_ZONE_ID: zoneId,
    CATALOGUE_ZONE_ID: zoneId,
    ZONES_DIRECTORY_ZONE_ID: '',
    REALMS_DIRECTORY_ZONE_ID: '',
    GUEST_SIDEBAR_ZONE_IDS: zoneId,
  };
  const keys = Object.keys(supplied);
  const example = readExampleWorkerVars();
  for (const key of keys) expect(example[key]).toBeUndefined();
  for (const env of [{}, supplied]) {
    const script = `
      import config from './cloudflare.config.ts';
      const values = ${JSON.stringify(keys)}.map(key => [key, config.worker.env[key]]);
      process.stdout.write(JSON.stringify(Object.fromEntries(values)));
    `;
    const child = Bun.spawnSync([process.execPath, '--no-env-file', '-e', script], {
      cwd: new URL('..', import.meta.url).pathname,
      env,
    });
    expect(child.exitCode, child.stderr.toString()).toBe(0);
    expect(JSON.parse(child.stdout.toString())).toEqual(
      Object.fromEntries(Object.entries(env).map(([key, value]) => [key, { type: 'text', value }])),
    );
  }
});

const site: ProductEntry = { ...notes, product: 'notes', mode: 'site' };
const otherSite: ProductEntry = { origin: 'https://research.example.test', product: 'research', mode: 'site' };

function sites(...entries: ProductEntry[]) {
  return {
    ...bindings,
    SITE_ORIGINS: [website, ...entries.map((entry) => entry.origin)].join(','),
    PRODUCT_ENTRIES: JSON.stringify(entries),
  };
}

test('a site requires exact independent registration and a single recognized destination', () => {
  const env = sites(site);
  expect(parseProductEntries(env)).toEqual([site]);
  expect(parseProductEntries({ ...env, SITE_ORIGINS: website })).toBeUndefined();
  expect(parseProductEntries({ ...env, SITE_ORIGINS: alias })).toBeUndefined();
  expect(parseProductEntries({ ...env, PRODUCT_ENTRIES: JSON.stringify([notes]) })).toBeUndefined();
  for (const extra of [{ mode: 'public' }, { product: 'constructor' }, { redirect: '/' }, { zoneId }])
    expect(parseProductEntries({ ...env, PRODUCT_ENTRIES: JSON.stringify([{ ...site, ...extra }]) })).toBeUndefined();
  expect(productOwnsPath(site, '/knowledge/notebooks/' + zoneId)).toBe(true);
  expect(productOwnsPath(site, '/knowledge/research')).toBe(false);
  expect(productOwnsPath(otherSite, '/knowledge/documents/' + zoneId)).toBe(true);
  expect(productOwnsPath(site, '/knowledge-other')).toBe(false);
  const dialogue = { ...site, product: 'dialogue' } as const;
  expect(productOwnsPath(dialogue, '/studio')).toBe(false);
  expect(productOwnsPath(dialogue, '/studio/conversations')).toBe(true);
  expect(productOwnsPath(dialogue, '/conversations/' + zoneId)).toBe(true);
});

test('Rank keeps only the global composer on site for private boards and sign-in returns', async () => {
  const rank = { ...site, product: 'rank' } as const;
  const env = sites(rank);
  const composer = '/fr/discussions/new/' + PAGE_GLOBAL_CONTEXT;
  const href = alias + composer + '#rank';
  const page = await visit(alias + composer, env, 'GET', unexpectedRead, async (request) => {
    const current = requestProductSite(request);
    expect(current).toEqual({ entry: rank, website });
    expect(productLink(new URL(href), current)).toBe(href);
    return new Response(null, { status: 204 });
  });
  expect(page.status).toBe(204);
  for (const path of ['/fr/discussions/new/' + zoneId, composer + '/edit', '/fr/discussions']) {
    const url = new URL(alias + path + '#rank');
    expect(productLink(url, { entry: rank, website })).toBe(website + path + '#');
    expect((await visit(url.href, env)).headers.get('location')).toBe(website + path + '#');
  }
  expect((await visit(alias + composer, env, 'POST')).status).toBe(404);
  const redirect = { ...bindings, PRODUCT_ENTRIES: JSON.stringify([{ ...rank, mode: 'redirect' }]) };
  expect((await visit(alias + composer, redirect)).status).toBe(404);
});

test('one withdrawal cannot strand the neighboring site or reopen Main through stale routes', async () => {
  const { PRODUCT_ENTRIES: removed, ...empty } = sites();
  expect(removed).toBe('[]');
  for (const env of [sites(site, otherSite), sites(otherSite)]) {
    const root = await visit(otherSite.origin + '/ja/?subjectId=one', env, 'HEAD');
    expect(root.headers.get('location')).toBe(otherSite.origin + '/ja/knowledge/research#');
    expect(root.headers.get('cache-control')).toBe('private, no-store');
    const path = otherSite.origin + '/ja/knowledge/research?subjectId=one';
    const workspace = await visit(path, env, 'GET', unexpectedRead, application);
    expect(await workspace.json()).toEqual({ url: path, method: 'GET', zoneReadAdmitted: false });
  }
  expect((await visit(alias + '/?tab=mine', sites(site))).headers.get('location')).toBe(alias + '/knowledge#');
  for (const env of [sites(otherSite), empty, bindings, { ...empty, PRODUCT_ENTRIES: '[' }]) {
    for (const path of [
      '/ja/knowledge',
      '/auth/callback?code=private',
      '/_serverFn/session',
      '/media/avatar-upload-advice',
      '/.well-known/rezics-build',
      '/assets/shell.js',
      '/_apps/notes/en.webmanifest',
      '/studio-offline/',
      '/robots.txt',
    ]) {
      const denial = await visit(alias + path, { ...env, ASSETS: { fetch: unexpectedRead } });
      expect(denial.status).toBe(404);
      expect(denial.headers.has('location')).toBe(false);
      expect(denial.headers.get('cache-control')).toBe('private, no-store');
    }
  }
  expect((await visit(alias, empty)).status).toBe(404);
  expect((await visit(website, empty, 'GET', unexpectedRead, application)).status).toBe(200);
});

test('only admitted product routes and their existing shared handlers receive site credentials', async () => {
  const env = sites(site);
  for (const [path, method] of [
    ['/en/knowledge/new?subjectId=one', 'GET'],
    ['/fr/auth/sign-in?return_to=/fr/knowledge', 'GET'],
    ['/auth/callback?state=local', 'GET'],
    ['/auth/sign-out', 'POST'],
    ['/media', 'POST'],
    ['/media/example', 'PUT'],
    ['/media/video/api/resolve', 'POST'],
    ['/media/interactive/launch', 'POST'],
    ['/_serverFn/session', 'GET'],
    ['/_serverFn/action', 'POST'],
    ['/api/search/suggestions?q=two', 'GET'],
  ] as const) {
    const answer = await visit(alias + path, env, method, unexpectedRead, application);
    expect(await answer.json()).toEqual({ url: alias + path, method, zoneReadAdmitted: false });
  }
  for (const [path, method] of [
    ['/', 'POST'],
    ['/en/knowledge', 'POST'],
    ['/auth/sign-out', 'GET'],
    ['/en/auth/callback', 'GET'],
    ['/api/unknown', 'GET'],
    ['/checkout', 'POST'],
    ['/sitemap.xml', 'GET'],
    ['/sdk/game-saves.js', 'GET'],
    ['/studio-offline/', 'GET'],
    ['/.well-known/rezics-build', 'GET'],
    ['/en/knowledge%2Fnew', 'GET'],
    ['/en//outside.test', 'GET'],
    ['/auth/native/complete', 'POST'],
  ] as const)
    expect((await visit(alias + path, env, method)).status).toBe(404);
  const exit = await visit(alias + '/es/products?code=private#secret', env);
  expect(exit.headers.get('location')).toBe(website + '/es/products#');
  expect(exit.headers.get('referrer-policy')).toBe('no-referrer');
  const manifest = await visit(
    alias + '/_apps/notes/en.webmanifest',
    env,
    'GET',
    unexpectedRead,
    unexpectedRead,
    (_request, _url, selected) => Response.json(selected),
  );
  expect(await manifest.json()).toEqual(site);
});

test('a dedicated Zone must still have a public Home on a direct visit to its subpage', async () => {
  let visibility = 'public';
  let reads = 0;
  const rate = { limit: async () => ({ success: true }) };
  const env = { ...sites({ origin: alias, zoneId, mode: 'site' }), READS_10S: rate, READS_60S: rate };
  const client: Handlers['client'] = (locale, credential, decorate) => {
    expect(locale).toBe('fr');
    expect(credential).toBeUndefined();
    const transport = (async () => {
      reads++;
      return Response.json({
        zone: {
          id: zoneId,
          visibility,
          revision: '1',
          labels: {},
          primaryLanguage: null,
          appearance: {},
          navigation: [{ route: '' }],
        },
      });
    }) as typeof fetch;
    return createKernelClient(env.KERNEL_ORIGIN, { fetch: decorate!(transport) });
  };
  const path = alias + '/fr/zones/' + zoneId;
  expect((await visit(alias + '/fr', env, 'GET', client)).headers.get('location')).toBe(path + '#');
  const page = await visit(path + '/events', env, 'GET', client, application);
  expect(await page.json()).toEqual({ url: path + '/events', method: 'GET', zoneReadAdmitted: true });
  visibility = 'unlisted';
  expect((await visit(path + '/events', env, 'GET', client)).status).toBe(404);
  const other = await visit(path + '0/events', env);
  expect(other.status).toBe(404);
  expect(other.headers.has('location')).toBe(false);
  expect(reads).toBe(3);
});

test('Worker-first asset dispatch keeps Main misses, validators and the scoped Studio shell', async () => {
  const seen: string[] = [];
  const ASSETS = {
    async fetch(request: Request) {
      expect(request.headers.has('cookie')).toBe(false);
      expect(request.headers.has('authorization')).toBe(false);
      expect(request.headers.get('range')).toBe('bytes=0-9');
      seen.push(request.url);
      return new Response(null, {
        status: request.url.endsWith('missing.js') ? 404 : 206,
        headers: { etag: '"asset"' },
      });
    },
  };
  const env = { ...sites(site), ASSETS };
  for (const origin of [website, alias]) {
    const hit = await visit(origin + '/assets/page.js?draftId=private', env, 'HEAD');
    expect(hit.status).toBe(206);
    expect(hit.headers.get('etag')).toBe('"asset"');
  }
  expect(seen).toEqual([website + '/assets/page.js', alias + '/assets/page.js']);
  expect((await visit(alias + '/assets/missing.js', env)).status).toBe(404);
  expect((await visit(website + '/assets/missing.js', env, 'GET', unexpectedRead, application)).status).toBe(200);
  const studio = { ...sites({ origin: alias, mode: 'site', product: 'studio' }), ASSETS };
  expect((await visit(alias + '/studio-offline/worker.js', studio)).status).toBe(206);
  const local = { PUBLIC_ORIGIN: website, READS_10S: bindings.READS_10S, READS_60S: bindings.READS_60S, ASSETS };
  for (const href of ['http://localhost:5173/', 'https://preview.example.test/assets/page.js'])
    expect((await visit(href, local, 'GET', unexpectedRead, application)).status).toBe(200);
});

test('only the admitted document supplies browser routing, with the same boundaries on a client transition', async () => {
  const env = sites(site, otherSite);
  const document = alias + '/fr/knowledge/new?subjectId=' + zoneId;
  const selected = await visit(document, env, 'GET', unexpectedRead, async (request) => {
    const current = requestProductSite(request);
    expect(current).toEqual({ entry: site, website });
    expect(requestProductSite(new Request(document))).toBeUndefined();
    expect(productLink(new URL(document), current)).toBe(document);
    expect(productLink(new URL(alias + '/fr'), current)).toBe(website + '/fr#');
    expect(productLink(new URL(alias + '/fr/products'), current)).toBe(website + '/fr/products#');
    const search = new URL(alias + '/fr/search?q=hello&return_to=private#draft');
    expect(productLink(search, current)).toBe(website + '/fr/search?q=hello#');
    expect(productLink(search, undefined)).toBe(search.href);
    const citation = new URL(alias + '/fr/knowledge/documents/' + zoneId + '?revisionId=' + zoneId + '&code=private');
    expect(productLink(citation, current)).toBe(website + citation.pathname + '?revisionId=' + zoneId + '#');
    return Response.json(current);
  });
  expect(await selected.json()).toEqual({ entry: site, website });
});
