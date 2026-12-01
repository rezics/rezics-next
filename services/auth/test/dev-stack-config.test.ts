import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { StackFixtureLifetime } from '../scripts/dev-stack-lifetime.ts';
import { processIdentity } from '../../../scripts/check-custody.ts';
// The full scope composition imports Kernel SQL, so run its existing assertions in the native database lane.
import '../scripts/dev-stack.test.ts';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import {
  catalogueWalkNeedsWeb,
  developmentKeys,
  resolveFrontendProcess,
  origins,
  authSecurityScopeConfiguration,
  developmentAuthPageBindings,
  developmentWebsiteScopeConfiguration,
  developmentWebsiteBindings,
  developmentJwksFetch,
  developmentKernelBindings,
  issuerPublicJwksUrl,
  retireStaleSeedJournals,
  resetWalkSeedJournals,
  identityEpochBootstrapRemaining,
  root,
  developmentBindings,
  developmentRegistrationPassword,
  developmentContentBindings,
  issuerRequest,
  localDatabase,
  localStackRecoveryDelivery,
  openLocalShowcase,
  publicKey,
  privateFile,
  retireDevelopmentSeedState,
  resetLocalContentMedia,
  localShowcaseClientRegistration,
  importerScopes,
  stackProcessCommands,
  walkSetupScripts,
  webLaunchEnvironment,
} from '../scripts/dev-stack.ts';
import { localJwksTransport, readMembershipWorkConfig } from '../../kernel/src/access/membership-work-config.ts';
import { developmentEnv } from '../../kernel/scripts/database.ts';
import { rateLimitBudgets } from '../../kernel/src/access/write-rate-budgets.ts';
import { readPoolAcquireTimeoutMillis } from '../../kernel/src/database/pool.ts';
import { AUTH_STARTUP_TESTS, STARTUP_UNIT_TESTS, startupCommands } from '../../../scripts/check-startup.ts';

test('walk host Kernel Access authenticates a seeded persona against issuer JWKS', async () => {
  const source = await readFile(resolve(import.meta.dir, '../scripts/dev-stack.ts'), 'utf8');
  expect(source).toContain('jwksUrl = issuerPublicJwksUrl(origins.issuer)');
  expect(source).toContain('access: (mounted) => createAccess({ ...mounted, auth: kernelAuth })');
  expect(source).toContain('const actor = await access.authenticate(bearer, context)');
  expect(source).toContain("if (actor.kind !== 'account' || actor.accountId !== person.accountId)");
});

test('integrated startup keeps the full regression selection and original native acceptance', () => {
  const focused = startupCommands(false);
  expect(focused[0]!.argv.slice(2)).toEqual([...STARTUP_UNIT_TESTS]);
  expect(focused.find((step) => step.phase === 'auth-composition')!.argv.slice(2)).toEqual([...AUTH_STARTUP_TESTS]);
  expect(focused.find((step) => step.phase === 'kernel-startup')!.argv).toContain('test/check.test.ts');
  expect(focused.find((step) => step.phase === 'kernel-startup')!.argv).toContain(
    'test/history/record-source-set.test.ts',
  );
  expect(focused.find((step) => step.phase === 'web-programs-and-ratings')!.argv).toEqual([
    'bun',
    'apps/web/scripts/focused.ts',
    '--private-network',
    '--',
    'bun',
    'test',
    'scripts/typecheck.test.ts',
    'tests/seeded-content-ratings-reviews.test.ts',
    'tests/subject-entry-state-review.test.tsx',
  ]);
  const acceptance = startupCommands(true);
  expect(acceptance[0]!.argv).toContain('scripts/typecheck.test.ts');
  expect(acceptance.at(-1)!.argv).toEqual(['bun', 'test', 'services/auth/test/dev-stack.test.ts']);
});

test('seeded frontends wait for useful /en HTML through waitUntilWalkReady', async () => {
  const [source, walk] = await Promise.all([
    readFile(resolve(import.meta.dir, '../scripts/dev-stack.ts'), 'utf8'),
    readFile(resolve(import.meta.dir, '../../../scripts/walk-stack.ts'), 'utf8'),
  ]);
  expect(source).toContain('SEEDED_WEB_READY_PATH');
  expect(source).toContain('await waitUntilWalkReady({ urls, children: processes })');
  expect(source).toContain('${origins.web}${SEEDED_WEB_READY_PATH}');
  expect(source).toContain('plan.deferPages ? issuerJwksUrl(origins.issuer)');
  expect(source).toContain('return startSeededWalkFrontends(root, origins)');
  expect(walk).toContain('const pagesUp = await walkOriginListening(origins.issuer)');
  expect(walk).toContain("export const SEEDED_WEB_READY_PATH = '/en'");
  expect(source).toContain('startFakeStripe');
  expect(source).toContain('walkCommerceProviderEnvironment');
  expect(source).toContain("process.env.STRIPE_SECRET_KEY === 'sk_test_walk_commerce'");
  const ready = source.slice(
    source.indexOf('async ready(service, children)'),
    source.indexOf('async function phase<T>'),
  );
  expect(ready).toContain("if (service === 'identity')");
  expect(ready).toContain("untilOutput(children[0]!, 'Worker ready')");
  expect(ready.indexOf("untilOutput(children[0]!, 'Worker ready')")).toBeLessThan(
    ready.indexOf('await phase(service, untilReady(urls[service], children))'),
  );
});

test('isolated Kernel bindings verify the selected Auth issuer and bind the selected API port', () => {
  expect(
    developmentKernelBindings({
      issuer: 'http://127.0.0.1:20021',
      audience: 'https://api.rezics.test',
      kernel: 'http://127.0.0.1:20023',
      native: 'http://127.0.0.1:20022',
    }),
  ).toEqual({
    AUTH_ISSUER: 'http://127.0.0.1:20021',
    AUTH_AUDIENCE: 'https://api.rezics.test',
    AUTH_JWKS_URL: 'http://127.0.0.1:20021/.well-known/jwks.json',
    REZICS_LOCAL_STACK_NATIVE_ORIGIN: 'http://127.0.0.1:20022',
    KERNEL_HOSTNAME: '127.0.0.1',
    KERNEL_PORT: '20023',
  });
});

test('every walk-stack process names AUTH_JWKS_URL on the issuer origin that signs tokens', () => {
  const walk = developmentKernelBindings({
    issuer: 'http://127.0.0.1:20011',
    audience: 'https://api.rezics.test',
    kernel: 'http://127.0.0.1:20013',
    native: 'http://127.0.0.1:20012',
  });
  expect(new URL(walk.AUTH_JWKS_URL).origin).toBe(new URL(walk.AUTH_ISSUER).origin);
  expect(walk.AUTH_JWKS_URL).toBe(issuerPublicJwksUrl(walk.AUTH_ISSUER));
  expect(walk.AUTH_JWKS_URL).not.toContain(':20012');
  const keys = {
    KERNEL_ROUTE_KEY: Buffer.alloc(32, 1).toString('base64url'),
    KERNEL_SESSION_KEYS: `1:${Buffer.alloc(32, 2).toString('base64url')}`,
  };
  const config = readMembershipWorkConfig({ ...keys, ...walk });
  expect(config.auth.issuer).toBe(walk.AUTH_ISSUER);
  expect(config.auth.jwksUrl).toBe(walk.AUTH_JWKS_URL);
  expect(config.auth.fetch).toBeTypeOf('function');
  expect(() =>
    readMembershipWorkConfig({
      ...keys,
      AUTH_ISSUER: walk.AUTH_ISSUER,
      AUTH_AUDIENCE: walk.AUTH_AUDIENCE,
      AUTH_JWKS_URL: 'http://127.0.0.1:20012/.well-known/jwks.json',
      REZICS_LOCAL_STACK_NATIVE_ORIGIN: walk.REZICS_LOCAL_STACK_NATIVE_ORIGIN,
    }),
  ).toThrow('AUTH_JWKS_URL');
});

test('isolated stacks keep issuer, JWKS and audience consistent with each other', () => {
  const first = developmentKernelBindings({
    issuer: 'http://127.0.0.1:20021',
    audience: 'https://api.rezics.test',
    kernel: 'http://127.0.0.1:20023',
    native: 'http://127.0.0.1:20022',
  });
  const second = developmentKernelBindings({
    issuer: 'http://127.0.0.1:20031',
    audience: 'https://api.rezics.test',
    kernel: 'http://127.0.0.1:20033',
    native: 'http://127.0.0.1:20032',
  });
  const keys = {
    KERNEL_ROUTE_KEY: Buffer.alloc(32, 1).toString('base64url'),
    KERNEL_SESSION_KEYS: `1:${Buffer.alloc(32, 2).toString('base64url')}`,
  };
  for (const bindings of [first, second]) {
    expect(new URL(bindings.AUTH_JWKS_URL).origin).toBe(new URL(bindings.AUTH_ISSUER).origin);
    expect(bindings.AUTH_AUDIENCE).toBe('https://api.rezics.test');
    expect(bindings.REZICS_LOCAL_STACK_NATIVE_ORIGIN).not.toBe(bindings.AUTH_ISSUER);
    const config = readMembershipWorkConfig({ ...keys, ...bindings });
    expect(config.auth.issuer).toBe(bindings.AUTH_ISSUER);
    expect(config.auth.jwksUrl).toBe(bindings.AUTH_JWKS_URL);
    expect(config.auth.fetch).toBeTypeOf('function');
  }
  expect(first.AUTH_ISSUER).not.toBe(second.AUTH_ISSUER);
  expect(first.AUTH_JWKS_URL).not.toBe(second.AUTH_JWKS_URL);
  expect(first.REZICS_LOCAL_STACK_NATIVE_ORIGIN).not.toBe(second.REZICS_LOCAL_STACK_NATIVE_ORIGIN);
});

test('local JWKS transport fetches only the issuer JWKS URL from native Auth', async () => {
  const native = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => {
      const url = new URL(request.url);
      if (url.pathname !== '/.well-known/jwks.json') return new Response('not jwks', { status: 404 });
      return Response.json({ keys: [{ kty: 'EC', kid: 'walk' }] });
    },
  });
  try {
    const issuer = 'http://127.0.0.1:20011';
    const nativeOrigin = `http://127.0.0.1:${native.port}`;
    const jwksUrl = issuerPublicJwksUrl(issuer);
    const fetch = developmentJwksFetch(jwksUrl, nativeOrigin);
    const jwksGet = {
      headers: new Headers(),
      method: 'GET' as const,
      redirect: 'manual' as const,
      signal: new AbortController().signal,
    };
    const response = await fetch(jwksUrl, jwksGet);
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({ keys: [{ kty: 'EC', kid: 'walk' }] });
    await expect(fetch(`${issuer}/signin`, jwksGet)).rejects.toThrow('only the configured issuer JWKS URL');
    expect(
      localJwksTransport({}, { issuer, audience: 'https://api.rezics.test', jwksUrl: 'https://other.test/jwks' }).fetch,
    ).toBeUndefined();
  } finally {
    await native.stop(true);
  }
});

test('Auth page scope configuration carries trusted siteActions and records native fallback explicitly', () => {
  const letters = (index: number) => {
    let value = '';
    do {
      value = String.fromCharCode(97 + (index % 26)) + value;
      index = Math.floor(index / 26) - 1;
    } while (index >= 0);
    return value;
  };
  const siteActions = new Map<string, { anonymous: boolean }>([
    ...Array.from({ length: 1200 }, (_, index) => [`action_${letters(index)}:read`, { anonymous: true }] as const),
    ['openid', { anonymous: true }] as const,
    ['offline_access', { anonymous: true }] as const,
    ['media:complete', { anonymous: true }] as const,
  ]);
  const configuration = authSecurityScopeConfiguration([...siteActions.keys(), 'openid', 'action_a:read']);
  expect(configuration).toBe('catalogue:1203');
  expect(authSecurityScopeConfiguration(undefined)).toBe('native-no-catalogue');
  expect(developmentAuthPageBindings({ AUTH_SECURITY_SCOPE_CONFIGURATION: configuration })).toEqual({
    AUTH_SECURITY_SCOPE_CONFIGURATION: configuration,
  });
});

test('persona creator capabilities are registered separately from ordinary importer scopes', () => {
  const creator = ['collection:create', 'collection:read', 'collection:update', 'library_entry:update'];
  expect(localShowcaseClientRegistration().scopes).toEqual(expect.arrayContaining(creator));
  expect(importerScopes.some((scope) => creator.includes(scope))).toBe(false);
});

test('a fresh local database gets a new search namespace while ordinary setup preserves it', () => {
  const prefix = (env: string) => env.split('\n').find((line) => line.startsWith('KERNEL_SEARCH_PREFIX='));
  const url = 'postgres://127.0.0.1/rezics';
  const existing = 'KERNEL_SEARCH_PREFIX=doctor-old-\n';
  const reset = developmentEnv(existing, url, true);
  expect(prefix(reset)).toMatch(/^KERNEL_SEARCH_PREFIX=local-[a-f0-9]{24}-$/);
  expect(prefix(reset)).not.toBe(prefix(existing));
  expect(prefix(developmentEnv(reset, url))).toBe(prefix(reset));
  expect(prefix(developmentEnv(reset, url, true))).not.toBe(prefix(reset));
  expect(prefix(developmentEnv('', url))).toMatch(/^KERNEL_SEARCH_PREFIX=local-[a-f0-9]{24}-$/);
});

test('development setup gives finite dataset write capacity and preserves explicit deployment budgets', () => {
  const generated = developmentEnv('', 'postgres://127.0.0.1/rezics');
  const value = generated
    .split('\n')
    .find((line) => line.startsWith('KERNEL_WRITE_RATE_OVERRIDES='))!
    .split('=')
    .slice(1)
    .join('=');
  const budgets = rateLimitBudgets(value);
  expect(budgets['new-account'].write.maximum).toBe(100000);
  expect(budgets.member.write.maximum).toBe(100000);
  expect(budgets.anonymous.write.maximum).toBe(10);
  expect(developmentEnv('KERNEL_WRITE_RATE_OVERRIDES={}\n', 'postgres://127.0.0.1/rezics')).toContain(
    'KERNEL_WRITE_RATE_OVERRIDES={}\n',
  );
});

test('local content setup selects exact Bangumi media hosts and preserves complete R2 configuration', () => {
  const repository = '/tmp/rezics-local-content';
  expect(developmentContentBindings({}, repository)).toEqual({
    CONTENT_SOURCE_HOSTS: 'lain.bgm.tv',
    NODE_ENV: 'development',
    CONTENT_LOCAL_MEDIA_ROOT: resolve(repository, '.temp/local-stack/content-media'),
  });
  expect(
    developmentContentBindings({ CONTENT_SOURCE_HOSTS: 'covers.example.test' }, repository).CONTENT_SOURCE_HOSTS,
  ).toBe('covers.example.test,lain.bgm.tv');
  const r2 = {
    CONTENT_R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
    CONTENT_R2_BUCKET: 'content-media',
    CONTENT_R2_ACCESS_KEY_ID: 'private-access',
    CONTENT_R2_SECRET_ACCESS_KEY: 'private-secret',
    CONTENT_SOURCE_HOSTS: 'lain.bgm.tv,operator.example.test',
  };
  expect(developmentContentBindings(r2, repository)).toEqual({
    CONTENT_SOURCE_HOSTS: r2.CONTENT_SOURCE_HOSTS,
  });
  expect(() => developmentContentBindings({ CONTENT_R2_BUCKET: 'content-media' }, repository)).toThrow(
    'CONTENT_R2_ENDPOINT',
  );
  expect(() => developmentContentBindings({ NODE_ENV: 'production' }, repository)).toThrow('NODE_ENV');
});

test('local content reset removes only its configured media root', async () => {
  const repository = await mkdtemp(resolve(import.meta.dir, '../../../.temp/reset-local-media-'));
  const stack = resolve(repository, '.temp/local-stack');
  const media = resolve(stack, 'content-media');
  try {
    await mkdir(media, { recursive: true });
    await writeFile(resolve(media, 'owned-object'), 'local media');
    await writeFile(resolve(stack, 'keys.json'), 'retained keys');
    await resetLocalContentMedia(repository, {
      NODE_ENV: 'development',
      CONTENT_LOCAL_MEDIA_ROOT: media,
    });
    expect(await readFile(resolve(stack, 'keys.json'), 'utf8')).toBe('retained keys');
    expect(await readdir(stack)).toEqual(['keys.json']);
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test('native loopback transport retains the public issuer and original request evidence', async () => {
  const request = new Request('http://127.0.0.1:3100/signin', {
    method: 'POST',
    headers: { origin: 'http://127.0.0.1:4200', 'content-type': 'application/json' },
    body: '{}',
  });
  const forwarded = issuerRequest(request);
  expect(forwarded.url).toBe('http://127.0.0.1:4200/signin');
  expect(forwarded.headers.get('origin')).toBe('http://127.0.0.1:4200');
  expect(forwarded.method).toBe('POST');
  expect(await forwarded.text()).toBe('{}');
});

test('first-run secrets remain private and stable across setup retries', async () => {
  await mkdir(resolve(import.meta.dir, '../../../.temp'), { recursive: true });
  const directory = await mkdtemp(resolve(import.meta.dir, '../../../.temp/local-keys-'));
  try {
    const keys = await developmentKeys(directory);
    expect(await developmentKeys(directory)).toEqual(keys);
    expect((await stat(resolve(directory, 'keys.json'))).mode & 0o777).toBe(0o600);
    expect(new Set([keys.signing.kid, keys.website.kid, keys.importer.kid]).size).toBe(3);
    expect(publicKey(keys.importer).d).toBeUndefined();
    expect(keys.secret).not.toBe(keys.staging);
    const recovery = resolve(directory, 'recovery');
    const file = resolve(recovery, 'owner@example.test.json');
    await mkdir(recovery, { mode: 0o755 });
    await writeFile(file, 'old proof', { mode: 0o644 });
    const proof = {
      accountId: 'local-owner',
      token: 'native-proof',
      url: 'http://127.0.0.1:4200/recovery#account_id=local-owner&token=native-proof',
    };
    await localStackRecoveryDelivery(recovery).deliver({
      ...proof,
      email: 'owner@example.test',
      deliveryId: 'native-verification',
      expiresAt: new Date(Date.now() + 300_000),
    });
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(proof);
    expect((await stat(recovery)).mode & 0o777).toBe(0o700);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('walk stacks retire leftover journals even when the PostgreSQL identity string matches', async () => {
  const repository = await mkdtemp(resolve(import.meta.dir, '../../../.temp/walk-seed-'));
  try {
    await mkdir(resolve(repository, '.temp/cross-media-seed'), { recursive: true });
    await writeFile(resolve(repository, '.temp/cross-media-seed/database-identity'), '127.0.0.1:20024/rezics\n');
    await writeFile(resolve(repository, '.temp/cross-media-seed/state.sqlite'), 'previous-attempt-native-ids');
    const archived = await resetWalkSeedJournals(repository, 'postgres://rezics:rezics@127.0.0.1:20024/rezics');
    expect(archived).toBeDefined();
    expect(await readFile(resolve(archived!, 'state.sqlite'), 'utf8')).toBe('previous-attempt-native-ids');
    expect(await readFile(resolve(repository, '.temp/cross-media-seed/database-identity'), 'utf8')).toBe(
      '127.0.0.1:20024/rezics\n',
    );
    expect(await Bun.file(resolve(repository, '.temp/cross-media-seed/state.sqlite')).exists()).toBe(false);
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test('seed journals that name another database are archived before the current identity is written', async () => {
  const repository = await mkdtemp(resolve(import.meta.dir, '../../../.temp/stale-seed-'));
  try {
    await mkdir(resolve(repository, '.temp/cross-media-seed'), { recursive: true });
    await writeFile(resolve(repository, '.temp/cross-media-seed/database-identity'), '127.0.0.1:54329/rezics\n');
    await writeFile(resolve(repository, '.temp/cross-media-seed/showcase.sqlite'), 'other-db');
    const archived = await retireStaleSeedJournals(repository, 'postgres://rezics:rezics@127.0.0.1:20024/rezics');
    expect(archived).toBeDefined();
    expect(await readFile(resolve(archived!, 'showcase.sqlite'), 'utf8')).toBe('other-db');
    expect(await readFile(resolve(repository, '.temp/cross-media-seed/database-identity'), 'utf8')).toBe(
      '127.0.0.1:20024/rezics\n',
    );
    expect(
      await retireStaleSeedJournals(repository, 'postgres://rezics:rezics@127.0.0.1:20024/rezics'),
    ).toBeUndefined();
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test('database reset retires old native-ID journals and preserves the development keys', async () => {
  const repository = await mkdtemp(resolve(import.meta.dir, '../../../.temp/reset-seed-'));
  try {
    const keys = await developmentKeys(resolve(repository, '.temp/local-stack'));
    await mkdir(resolve(repository, '.temp/cross-media-seed'));
    await writeFile(resolve(repository, '.temp/cross-media-seed/state.sqlite'), 'old-native-ids');
    const archived = await retireDevelopmentSeedState(repository);
    expect(await readFile(resolve(archived!, 'state.sqlite'), 'utf8')).toBe('old-native-ids');
    expect(await retireDevelopmentSeedState(repository)).toBeUndefined();
    expect(await developmentKeys(resolve(repository, '.temp/local-stack'))).toEqual(keys);
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test('local setup refuses remote databases', () => {
  expect(() => localDatabase('postgres://rezics:rezics@production.example/rezics')).toThrow('127.0.0.1');
  expect(localDatabase('postgres://rezics:rezics@127.0.0.1:54329/rezics').hostname).toBe('127.0.0.1');
});

test('identity remaining reads only the local stack database', async () => {
  await expect(identityEpochBootstrapRemaining('postgres://rezics:rezics@production.example/rezics')).rejects.toThrow(
    '127.0.0.1',
  );
});

test('persona retries open mixed Search and POST facets alongside anonymous GET groups only', async () => {
  const route = (method: string, group: string, security = [{}]) => ({
    method,
    hooks: { detail: { 'x-exposure': `gate:${group}`, security } },
  });
  const routes = [
    route('GET', 'subjects'),
    route('GET', 'search'),
    route('POST', 'search_advanced'),
    route('POST', 'write_gate'),
    route('GET', 'private_gate', [{ bearerAuth: [] }]),
  ];
  const receipts = new Map<string, string>();
  const attempts: string[] = [];
  const open = async ({ group, key }: { group: string; key: string }) => {
    attempts.push(key);
    receipts.set(key, group);
  };
  await openLocalShowcase(routes, open);
  await openLocalShowcase(routes, open);
  expect([...receipts.values()]).toEqual(['search', 'search_advanced', 'personal_library', 'subjects']);
  expect(attempts.slice(4)).toEqual(attempts.slice(0, 4));
});

test('the Importer catalogue walk only opens the gate for source statistic writes', async () => {
  const routes = ['selling', 'purchases', 'search', 'search_advanced'].map((group) => ({
    method: 'GET',
    hooks: { detail: { 'x-exposure': `gate:${group}`, security: [{}] } },
  }));
  const openings: string[] = [];
  await openLocalShowcase(routes, async ({ group }) => openings.push(group), true);
  expect(openings).toEqual(['personal_library']);
});

test('the first-public Web fixture opens only anonymous curated Collections', async () => {
  const routes = ['selling', 'purchases', 'personal_library', 'search', 'search_advanced', 'subject_identity'].map(
    (group) => ({ method: 'GET', hooks: { detail: { 'x-exposure': `gate:${group}`, security: [{}] } } }),
  );
  const openings: { group: string; key: string }[] = [];
  await openLocalShowcase(routes, async (opening) => openings.push(opening), 'first-public-web');
  expect(openings).toEqual([{ group: 'collections', key: 'local-public-read:collections' }]);
});

test('a failed native opening stops persona setup and names the group, cause and retry', async () => {
  const attempted: string[] = [];
  await expect(
    openLocalShowcase([], async ({ group }) => {
      attempted.push(group);
      throw new Error('Exposure command denied');
    }),
  ).rejects.toThrow(
    'Local showcase opening search failed: Exposure command denied. ' +
      'Resolve the native command failure, then rerun task dev:persona (or task seed:dev).',
  );
  expect(attempted).toEqual(['search']);
});

test('catalogue walks prebuild Web for mounted selections', () => {
  const env = { REZICS_WALK_IMPORT_CATALOGUE: '1' };
  const entry = relative(
    process.cwd(),
    resolve(root, 'services/importer/src/dev-fixtures/walk/imports-public-journey.ts'),
  );
  const journey = ['bun', entry];
  expect(catalogueWalkNeedsWeb([...journey, '--scope', 'operators'], env)).toBe(false);
  expect(catalogueWalkNeedsWeb([...journey, '--reviewed-bootstrap'], env)).toBe(false);
  expect(catalogueWalkNeedsWeb([...journey, '--reviewed-source-scheme'], env)).toBe(false);
  expect(catalogueWalkNeedsWeb([...journey, '--scope', 'catalogue'], env)).toBe(true);
  expect(catalogueWalkNeedsWeb([...journey, '--scope', 'catalogue', '--reopen-seed'], env)).toBe(true);
  expect(catalogueWalkNeedsWeb(journey, env)).toBe(true);
  expect(catalogueWalkNeedsWeb(['bun', 'other.ts', '--scope', 'operators'], env)).toBe(true);
  expect(catalogueWalkNeedsWeb(journey, {})).toBe(false);
});

test('generated Web bindings preserve literal JWK JSON and the selected deployment scope artifact', async () => {
  const directory = await mkdtemp(resolve(import.meta.dir, '../../../.temp/web-bindings-'));
  try {
    const key = { kty: 'EC', crv: 'P-256', kid: 'fixture', d: 'fixture' };
    await writeFile(resolve(directory, '.env'), developmentBindings({ WEBSITE_CLIENT_KEY: JSON.stringify(key) }));
    const require = createRequire(resolve(import.meta.dir, '../../../apps/web/package.json'));
    const { loadEnv } = await import(require.resolve('vite'));
    const bindings = loadEnv('development', directory, 'WEBSITE_');
    expect(JSON.parse(bindings.WEBSITE_CLIENT_KEY!)).toEqual(key);
    const file = resolve(directory, 'website.json');
    const WEBSITE_SCOPES = 'openid offline_access exposure:manage_read';
    await writeFile(file, JSON.stringify({ WEBSITE_SCOPES }));
    const mounted = { scopes: ['openid', 'offline_access', 'exposure:open'], WEBSITE_SCOPES: 'mounted' };
    expect(developmentWebsiteScopeConfiguration(mounted, {})).toBe(mounted);
    const selected = developmentWebsiteScopeConfiguration(mounted, {
      WEBSITE_CONFIGURATION_FILE: relative(root, file),
    });
    expect(selected).toEqual({
      scopes: WEBSITE_SCOPES.split(' '),
      WEBSITE_SCOPES,
      WEBSITE_CONFIGURATION_FILE: file,
    });
    expect(developmentWebsiteBindings({ website: key }, selected).WEBSITE_CONFIGURATION_FILE).toBe(file);
    const routes = JSON.stringify([
      '/account/rename',
      '/organizations/members',
      '/operators/transfer',
      '/organizations/delete',
    ]);
    expect(developmentWebsiteBindings({ website: key }, selected, {}).AUTH_MANAGEMENT_PAGE_ROUTES).toBe(routes);
    expect(
      developmentWebsiteBindings({ website: key }, selected, { AUTH_MANAGEMENT_PAGE_ROUTES: '[]' })
        .AUTH_MANAGEMENT_PAGE_ROUTES,
    ).toBe('[]');
    const setup = {
      ...developmentWebsiteBindings({ website: key }, selected),
      LOCAL_MEDIA_ORIGIN: origins.native,
      LOCAL_MEDIA_TOKEN: 'media-token',
    };
    const webFile = resolve(directory, '.dev.vars');
    const text = developmentBindings(setup);
    await privateFile(webFile, text);
    const env = {
      REZICS_WALK_IMPORT_CATALOGUE: '1',
      REZICS_WALK_WEB_BINDINGS_SHA256: createHash('sha256').update(text).digest('hex'),
      REZICS_WALK_WEB_OUTPUT: resolve(directory, 'compiled-web'),
    };
    // An admitted post-replay launch must work without a live database or native SQL preparation.
    const launch = await resolveFrontendProcess('web', [], true, env, webFile);
    expect(launch.environment).toMatchObject({ ...setup, AUTH_ORIGIN: origins.native, PUBLIC_ORIGIN: origins.web });
    expect(launch.environment.REZICS_WEB_CATALOGUE_LOCALE_MODULES).toBe('1');
    expect(launch.environment.REZICS_WALK_WEB_OUTPUT).toBe(env.REZICS_WALK_WEB_OUTPUT);
    expect(launch.command).toContain('apps/web');
    expect(launch.command).not.toContain('--build-bundled');
    const compile = await resolveFrontendProcess('web', ['--build-bundled'], true, env, webFile);
    expect(compile.command).toEqual([...launch.command, '--build-bundled']);
    expect(compile.environment).toEqual(launch.environment);
    await expect(resolveFrontendProcess('web', [], false, env, webFile)).rejects.toThrow('requires an admitted');
    await expect(
      resolveFrontendProcess('web', [], true, { ...env, REZICS_WALK_WEB_OUTPUT: undefined }, webFile),
    ).rejects.toThrow('output was not prepared');
    await writeFile(file, JSON.stringify({ WEBSITE_SCOPES: 'openid offline_access' }));
    await expect(resolveFrontendProcess('web', [], true, env, webFile)).rejects.toThrow(
      'WEBSITE_SCOPES differs from WEBSITE_CONFIGURATION_FILE',
    );
    await writeFile(file, JSON.stringify({ WEBSITE_SCOPES }));
    await privateFile(webFile, developmentBindings({ ...setup, WEBSITE_SCOPES: 'openid' }));
    await expect(resolveFrontendProcess('web', [], true, env, webFile)).rejects.toThrow('differ from walk setup');
    expect(await readFile(file, 'utf8')).toBe(JSON.stringify({ WEBSITE_SCOPES }));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('repeated setup leaves identical private configuration untouched for live dev watchers', async () => {
  const directory = await mkdtemp(resolve(import.meta.dir, '../../../.temp/stable-config-'));
  const file = resolve(directory, '.dev.vars');
  try {
    await privateFile(file, 'LOCAL=value');
    await utimes(file, new Date('2000-01-01'), new Date('2000-01-01'));
    const before = (await stat(file)).mtimeMs;
    await privateFile(file, 'LOCAL=value');
    expect((await stat(file)).mtimeMs).toBe(before);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    await privateFile(file, 'LOCAL=updated');
    expect(await readFile(file, 'utf8')).toBe('LOCAL=updated');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('parallel local startup has a configured connection allowance while the ordinary default stays strict', () => {
  const generated = developmentEnv('', 'postgres://127.0.0.1/rezics');
  const env = Object.fromEntries(
    generated
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const at = line.indexOf('=');
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
  expect(readPoolAcquireTimeoutMillis(env)).toBe(10000);
  expect(readPoolAcquireTimeoutMillis({})).toBe(200);
  expect(developmentEnv('KERNEL_POOL_ACQUIRE_TIMEOUT_MS=500\n', 'postgres://127.0.0.1/rezics')).toContain(
    'KERNEL_POOL_ACQUIRE_TIMEOUT_MS=500\n',
  );
});

test('walk Web launch uses the product Vite child and does not raise Node heap', () => {
  const child = webLaunchEnvironment({
    PATH: '/bin',
    REZICS_TEST_RUNTIME: '1',
    REZICS_WEB_CATALOGUE_LOCALE_MODULES: '1',
    REZICS_WALK_WEB_OUTPUT: '/private/compiled-web',
    NODE_OPTIONS: '--max-old-space-size=8192',
    AUTH_ORIGIN: 'http://127.0.0.1:20022',
  });
  expect(child.REZICS_TEST_RUNTIME).toBeUndefined();
  expect(child.REZICS_WEB_CATALOGUE_LOCALE_MODULES).toBeUndefined();
  expect(child.REZICS_WALK_WEB_OUTPUT).toBeUndefined();
  expect(child.CLOUDFLARE_VITE_FORCE_LOCAL).toBe('true');
  expect(child.CLOUDFLARE_CF_FETCH_ENABLED).toBe('false');
  expect(child.AUTH_ORIGIN).toBe('http://127.0.0.1:20022');
  expect(child.NODE_OPTIONS).toBe('--max-old-space-size=8192');
});

test('walk stacks start Kernel without a watcher and can omit Vite until mounted pages', () => {
  expect(stackProcessCommands({}).some((command) => command.includes('dev'))).toBe(true);
  expect(stackProcessCommands({ REZICS_WALK_STACK_SLOT: '1' }).some((command) => command.at(-1) === 'start')).toBe(
    true,
  );
  const deferred = stackProcessCommands({ REZICS_WALK_STACK_SLOT: '1', REZICS_WALK_DEFER_FRONTENDS: '1' });
  expect(deferred).toEqual([['bun', 'services/auth/scripts/dev-stack.ts', 'host']]);
  expect(walkSetupScripts({ REZICS_WALK_DEFER_FRONTENDS: '1' })).toEqual([
    ['services/kernel/scripts/database.ts', 'up'],
    ['services/auth/scripts/dev-stack.ts', 'setup'],
  ]);
  expect(walkSetupScripts({})).toEqual([
    ['services/kernel/scripts/database.ts', 'up'],
    ['services/kernel/scripts/search.ts', 'up'],
    ['services/auth/scripts/dev-stack.ts', 'setup'],
  ]);
});

test('an authorized password rotation retains the original registration input', async () => {
  const directory = await mkdtemp(resolve(import.meta.dir, '../../../.temp/rotated-registration-'));
  try {
    const keys = await developmentKeys(directory);
    expect(
      developmentRegistrationPassword({ ...keys, password: 'current-fixture', bootstrapPassword: 'original-fixture' }),
    ).toBe('original-fixture');
    expect(developmentRegistrationPassword({ ...keys, password: 'current-fixture' })).toBe('current-fixture');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('installed host receives management operations and independent reads from its native account binding', async () => {
  const source = await readFile(resolve(import.meta.dir, '../scripts/dev-stack.ts'), 'utf8');
  const assembly = source.slice(
    source.indexOf('export async function assemble('),
    source.indexOf('export async function provisionPersona('),
  );
  expect(assembly).toContain('accountOperations: bindings.accountOperations');
  expect(assembly).toContain('accountManagementReads: bindings.accountManagementReads');
  expect(assembly).toContain('recoveryDelivery: options?.recoveryDelivery ?? localStackRecoveryDelivery()');
  expect(assembly).toContain('workflow: proofs');
  expect(assembly).toContain('referenceKeys: config.tokens');
  expect(assembly).toContain('stopAuth = () => host.stop()');
  expect(assembly).toContain('if (stopAuth) await stopAuth()');
  expect(assembly).toContain('await kernelPool.end()');
});

for (const mode of ['cancel', 'failure'] as const) {
  test(`fixture ${mode} settles native generator descendants before its resources can be removed`, async () => {
    await mkdir(resolve(root, '.temp'), { recursive: true });
    const directory = await mkdtemp(resolve(root, '.temp/stack-lifetime-'));
    const marker = resolve(directory, 'descendant.json');
    const lifetime = new StackFixtureLifetime(20_000);
    const reason = new Error('cancelled setup witness');
    const grandchild = `
      import { writeFileSync } from 'node:fs';
      process.on('SIGTERM', () => {});
      writeFileSync(${JSON.stringify(marker)}, JSON.stringify({pid: process.pid}));
      setInterval(() => {}, 1000);
    `;
    const generator = `
      Bun.spawn([process.execPath, '--eval', ${JSON.stringify(grandchild)}], {
        stdout: 'inherit', stderr: 'inherit',
      });
      while (!Bun.file(${JSON.stringify(marker)}).size) await Bun.sleep(10);
      ${mode === 'failure' ? 'process.exit(42);' : 'setInterval(() => {}, 1000);'}
    `;
    const parent = `
      const { runDevelopmentNativeGenerator } = await import('./services/auth/scripts/dev-stack-native.ts');
      const result = await runDevelopmentNativeGenerator(
        [process.execPath, '--eval', ${JSON.stringify(generator)}], process.cwd(), process.env,
      );
      process.exit(result.status);
    `;
    try {
      const command = lifetime.command('setup-witness', [process.execPath, '--eval', parent], {
        cwd: root,
        env: process.env,
      });
      // Attach before waiting for the child marker, so an early command failure is always observed.
      const outcome = command.catch((error: unknown) => error);
      while (!existsSync(marker)) {
        lifetime.signal.throwIfAborted();
        await Bun.sleep(10);
      }
      const { pid } = JSON.parse(await readFile(marker, 'utf8')) as { pid: number };
      if (mode === 'cancel') lifetime.cancel(reason);
      const error = await outcome;
      if (mode === 'cancel') expect(error).toBe(reason);
      else expect((error as Error).message).toContain('setup-witness exited (42)');
      await lifetime.close();
      expect(processIdentity(pid)).toBeNull();
      // A descendant holding the parent's stdout cannot outlive command completion or recreate resources.
      expect(await readFile(marker, 'utf8')).toBe(JSON.stringify({ pid }));
    } finally {
      lifetime.cancel(reason);
      await lifetime.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}

test('fixture deadline terminates and awaits a pending setup command', async () => {
  const lifetime = new StackFixtureLifetime(100);
  try {
    const pending = lifetime.command('setup-deadline', [process.execPath, '--eval', 'setInterval(() => {}, 1000)'], {
      cwd: root,
      env: process.env,
    });
    await expect(pending).rejects.toThrow('Local stack fixture work deadline exceeded');
  } finally {
    await lifetime.close();
  }
});

test('native preparation reuses real mounted output and refreshes database, schema, source and compiler inputs', async () => {
  const { developmentNativeWebsite, disposeDevelopmentNative, prepareDevelopmentNative, withDevelopmentDatabase } =
    await import('../scripts/dev-stack-native.ts');
  const { prepareReyloAnalysisCache } = await import('../../kernel/scripts/reylo-cache.ts');
  await mkdir(resolve(root, '.temp'), { recursive: true });
  const directory = await mkdtemp(resolve(root, '.temp/native-preparation-'));
  const workspace = resolve(directory, 'kernel');
  await mkdir(resolve(workspace, 'src'), { recursive: true });
  const query = resolve(workspace, 'src/query.sql');
  await writeFile(query, 'SELECT 1');
  let schema = 'schema-one';
  let source = 'source-one';
  let compiler = 'compiler-one';
  let mounts = 0;
  let generated = 0;
  const urls: string[] = [];
  const privateViews: string[] = [];
  const env = { DATABASE_URL: 'postgres://127.0.0.1:54329/native_one', KERNEL_DATABASE_CONTAINER: 'native-one' };
  const previous = { DATABASE_URL: process.env.DATABASE_URL, REYLO_CONFIG: process.env.REYLO_CONFIG };
  const previousArtifact = process.env.WEBSITE_CONFIGURATION_FILE;
  const dependencies = {
    directory: resolve(directory, 'website'),
    sourceIdentity: () => `${source}:${compiler}`,
    schemaDumps: (url: string) => {
      urls.push(url);
      expect(process.env.KERNEL_DATABASE_CONTAINER).toBe('native-one');
      return { 'schema.sql': schema };
    },
    prepareSql: async (environment: NodeJS.ProcessEnv, options: Parameters<typeof prepareReyloAnalysisCache>[1]) => {
      const analysis = await prepareReyloAnalysisCache(environment, {
        ...options,
        repository: directory,
        workspace,
        sourceWorkspaces: [workspace],
        schemaWorkspace: workspace,
        identity: () => compiler,
        cacheRoot: resolve(directory, 'cache'),
        generate: async (files, config, supplied) => {
          generated++;
          expect(files).toEqual(['src/query.sql']);
          expect(await readFile(config, 'utf8')).toContain(JSON.stringify(supplied.DATABASE_URL));
          const entries = resolve(dirname(config), '.reylo/queries');
          await mkdir(entries, { recursive: true });
          await writeFile(
            resolve(entries, 'entry.json'),
            JSON.stringify({ schema, sql: await readFile(query, 'utf8') }),
          );
          return { status: 0, stdout: '', stderr: '' };
        },
      });
      privateViews.push(dirname(analysis.environment.REYLO_CONFIG!));
      return analysis;
    },
  };
  const mount = async () => {
    mounts++;
    expect(process.env.DATABASE_URL).toBe(new URL(env.DATABASE_URL).href);
    expect(await readFile(process.env.REYLO_CONFIG!, 'utf8')).toBe('direct_url: ""\n');
    return { scopes: [`mounted-${source}-${schema}`] };
  };
  try {
    const website = await developmentNativeWebsite(env, mount, dependencies);
    expect(await developmentNativeWebsite(env, mount, dependencies)).toEqual(website);
    expect([mounts, generated]).toEqual([1, 1]);
    // The launch caller gets the same native view, and a child accepts that exact handoff without generating it again.
    const runtime = await prepareDevelopmentNative(env, dependencies);
    expect((await prepareDevelopmentNative(runtime, dependencies)).REYLO_CONFIG).toBe(runtime.REYLO_CONFIG);
    await withDevelopmentDatabase(
      runtime,
      async () => expect(process.env.REYLO_CONFIG).toBe(runtime.REYLO_CONFIG),
      dependencies,
    );
    expect(generated).toBe(1);
    expect({ DATABASE_URL: process.env.DATABASE_URL, REYLO_CONFIG: process.env.REYLO_CONFIG }).toEqual(previous);
    source = 'source-two';
    await writeFile(query, 'SELECT 2');
    expect(await developmentNativeWebsite(env, mount, dependencies)).not.toEqual(website);
    expect([mounts, generated]).toEqual([2, 2]);
    schema = 'schema-two';
    await developmentNativeWebsite(env, mount, dependencies);
    compiler = 'compiler-two';
    await developmentNativeWebsite(env, mount, dependencies);
    expect([mounts, generated]).toEqual([4, 4]);
    env.DATABASE_URL = 'postgres://127.0.0.1:54330/native_two';
    await developmentNativeWebsite(env, mount, dependencies);
    expect(mounts).toBe(5);
    expect(urls).toContain(new URL(env.DATABASE_URL).href);
    expect(generated).toBe(5);
    const artifact = resolve(directory, 'website-deployment.json');
    process.env.WEBSITE_CONFIGURATION_FILE = artifact;
    await writeFile(artifact, '{"WEBSITE_SCOPES":"first"}');
    await developmentNativeWebsite(env, mount, dependencies);
    await writeFile(artifact, '{"WEBSITE_SCOPES":"second"}');
    await developmentNativeWebsite(env, mount, dependencies);
    expect(mounts).toBe(7);
    expect(generated).toBe(5);
  } finally {
    if (previousArtifact === undefined) delete process.env.WEBSITE_CONFIGURATION_FILE;
    else process.env.WEBSITE_CONFIGURATION_FILE = previousArtifact;
    disposeDevelopmentNative();
    expect(privateViews.every((path) => !existsSync(path))).toBe(true);
    await rm(directory, { recursive: true, force: true });
  }
});

test('native preparation preserves SQL diagnostics, retries failed preparation and restores the original import environment', async () => {
  const { developmentNativeWebsite, disposeDevelopmentNative, nativePhase, withDevelopmentDatabase } =
    await import('../scripts/dev-stack-native.ts');
  const { prepareReyloAnalysisCache } = await import('../../kernel/scripts/reylo-cache.ts');
  await mkdir(resolve(root, '.temp'), { recursive: true });
  const directory = await mkdtemp(resolve(root, '.temp/native-diagnostic-'));
  await mkdir(resolve(directory, 'src'), { recursive: true });
  await writeFile(resolve(directory, 'src/query.sql'), 'SELECT missing_column');
  let failing = true;
  const dependencies = {
    directory: resolve(directory, 'website'),
    sourceIdentity: () => directory,
    schemaDumps: () => ({ 'schema.sql': 'schema' }),
    prepareSql: (environment: NodeJS.ProcessEnv, options: Parameters<typeof prepareReyloAnalysisCache>[1]) =>
      prepareReyloAnalysisCache(environment, {
        ...options,
        repository: directory,
        workspace: directory,
        sourceWorkspaces: [directory],
        identity: () => 'compiler',
        cacheRoot: resolve(directory, 'cache'),
        generate: async (_files, config) => {
          if (failing)
            return { status: 1, stdout: 'query.sql:1:8\n', stderr: 'column missing_column does not exist\n' };
          await mkdir(resolve(dirname(config), '.reylo/queries'), { recursive: true });
          return { status: 0, stdout: '', stderr: '' };
        },
      }),
  };
  const env = { DATABASE_URL: 'postgres://127.0.0.1:54329/diagnostics', REYLO_CONFIG: '/foreign/compiler/.reylo.yaml' };
  const original = { DATABASE_URL: process.env.DATABASE_URL, REYLO_CONFIG: process.env.REYLO_CONFIG };
  let mounted = false;
  try {
    await expect(
      developmentNativeWebsite(
        env,
        async () => {
          mounted = true;
          return {};
        },
        dependencies,
      ),
    ).rejects.toThrow('Reylo generation exited (1)\nquery.sql:1:8\ncolumn missing_column does not exist');
    expect(mounted).toBe(false);
    expect(existsSync(dependencies.directory)).toBe(false);
    failing = false;
    const failure = new Error('native-caller.ts:17: original import failure');
    try {
      await withDevelopmentDatabase(
        env,
        () =>
          nativePhase('native-imports', () => {
            throw failure;
          }),
        dependencies,
      );
      throw new Error('expected the import failure');
    } catch (error) {
      expect((error as Error).cause).toBe(failure);
      expect((error as Error).message).toContain('native-imports phase did not start: native-caller.ts:17');
    }
    expect({ DATABASE_URL: process.env.DATABASE_URL, REYLO_CONFIG: process.env.REYLO_CONFIG }).toEqual(original);
  } finally {
    disposeDevelopmentNative();
    await rm(directory, { recursive: true, force: true });
  }
});
