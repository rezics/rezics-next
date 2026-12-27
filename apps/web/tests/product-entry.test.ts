import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { readExampleWorkerVars } from '../scripts/dev-vars';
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
  AUTH_ISSUER: 'https://auth.example.test',
  SITE_ORIGINS: website + ', https://other.example.test',
  KERNEL_ORIGIN: 'https://kernel.example.test',
  PRODUCT_ENTRIES: JSON.stringify([notes]),
  READS_10S: { limit: unexpectedRead },
  READS_60S: { limit: unexpectedRead },
};

function visit(
  href: string,
  env: ProductEntryEnv = bindings,
  method = 'GET',
  client: Parameters<typeof productEntryResponse>[3] = unexpectedRead,
) {
  const request = new Request(href, {
    method,
    headers: {
      'cf-connecting-ip': '192.0.2.9',
      'x-forwarded-host': 'start.example.test',
      cookie: 'rezics_locale=es; __Host-rezics_session=' + 'a'.repeat(43),
      authorization: 'Bearer fixture',
    },
  });
  return productEntryResponse(request, new URL(request.url), env, client);
}

test('a dedicated root opens a fixed product and leaves language choice to the primary site', async () => {
  const env = {
    ...bindings,
    PRODUCT_ENTRIES: JSON.stringify([
      notes,
      { origin: 'https://work.example.test', product: 'studio' },
      { origin: 'https://chat.example.test', product: 'conversations' },
    ]),
  };
  for (const [href, method, path] of [
    [alias + '/?return_to=//outside.test&subjectId=private#handoff', 'GET', '/knowledge'],
    ['https://work.example.test/ja?ownerAccount=private', 'HEAD', '/ja/studio'],
    ['https://chat.example.test/zh-Hant/?draftId=private', 'GET', '/zh-Hant/studio/conversations'],
  ] as const) {
    const response = await visit(href, env, method);
    expect(response?.status).toBe(302);
    expect(response?.headers.get('location')).toBe(website + path + '#');
    expect(response?.headers.get('cache-control')).toBe('private, no-store');
    expect(response?.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response?.headers.has('set-cookie')).toBe(false);
    expect(response?.body).toBeNull();
  }
  for (const href of [
    website,
    'https://start.example.test.extra.test',
    alias + ':8443',
    'http://start.example.test',
    alias + '/zh',
    alias + '/en/knowledge',
    alias + '/auth/callback',
    alias + '/robots.txt',
  ])
    expect(await visit(href, env)).toBeUndefined();
  expect(await visit(alias, env, 'POST')).toBeUndefined();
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
    expect(await visit(alias, { ...bindings, PRODUCT_ENTRIES: JSON.stringify([notes, invalid]) })).toBeUndefined();
  }
  expect(await visit(alias, { ...bindings, PUBLIC_ORIGIN: '' })).toBeUndefined();
  expect(await visit(alias, { ...bindings, PRODUCT_ENTRIES: '[' })).toBeUndefined();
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
  expect(first?.headers.get('location')).toBe(website + '/fr/zones/' + zoneId + '#');
  expect(keys).toEqual(['ip:192.0.2.9', 'ip:192.0.2.9']);
  for (const change of [{ visibility: 'unlisted' }, { visibility: 'private' }, { navigation: [] }]) {
    current = { ...zone, ...change };
    const response = await open();
    expect(response?.status).toBe(404);
    expect(response?.headers.get('cache-control')).toBe('private, no-store');
    expect(response?.headers.has('location')).toBe(false);
    expect(response?.body).toBeNull();
  }
  success = false;
  expect((await open())?.status).toBe(429);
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
