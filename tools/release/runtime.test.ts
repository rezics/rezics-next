import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { candidate, type Environment } from './catalogue.ts';
import { containers, digest, prepareWorker, profile, read } from './runtime.ts';
import { requireRegistration, type Hosting } from './product-hosts.ts';

const zone = (n: number) => '0193ca00-0000-7000-8000-' + String(n).padStart(12, '0');
const path = '.cloudflare/output/v1/workers/default/worker.config.json';

test('Main Web prepares only current Zone settings for a candidate or rollback archive', () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-zones-'));
  try {
    const account = candidate('account-api', 'account', '1', 1, 'sha256:fixture');
    writeFileSync(join(root, 'catalogue-fixture.json'), JSON.stringify({ WEBSITE_SCOPES: 'registered' }));
    const required = {
      API_RESOURCE: 'https://api.example.test',
      KERNEL_ORIGIN: 'https://api.example.test',
      WEBSITE_CLIENT_ID: 'rezics-website',
      WEBSITE_CLIENT_KEY: 'fixture',
      TURNSTILE_SITE_KEY: 'fixture',
    };
    const env = {
      ...required,
      BUILD_ID: { value: 'web' },
      AUTH_ISSUER: {},
      PUBLIC_ORIGIN: {},
      SITE_ORIGINS: {},
      WEBSITE_SCOPES: {},
      SESSIONS: {},
      SITEMAP_EXPORT: { name: 'export' },
      MEDIA: { name: 'media' },
      SITEMAPS: { name: 'maps' },
      READS_10S: {},
      READS_60S: {},
      BOOKS_ZONE_ID: { type: 'text', value: zone(99) },
      PRODUCT_ENTRIES: { type: 'text', value: '[]' },
    };
    const schedule = { type: 'scheduled', schedule: '0 3 * * *' };
    mkdirSync(join(root, '.cloudflare/output/v1/workers/default'), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify({ name: 'rezics-web', env, triggers: [schedule] }));
    const legacy = join(root, 'old.tar');
    const current = join(root, 'current.tar');
    execFileSync('tar', ['-cf', legacy, '.cloudflare/output/v1'], { cwd: root });
    writeFileSync(
      join(root, path),
      JSON.stringify({
        name: 'rezics-web',
        env: { ...env, INTERACTIVE_RENDERER_ORIGIN: { type: 'text', value: '' } },
        triggers: [schedule],
      }),
    );
    writeFileSync(join(root, '.cloudflare/site-zones.json'), '{"version":1}');
    execFileSync('tar', ['-cf', current, '.cloudflare/output/v1', '.cloudflare/site-zones.json'], { cwd: root });

    function prepare(settings: Record<string, unknown>, archive = current, environment: Environment = 'production') {
      const domain = environment === 'production' ? 'rezics.com' : 'staging.example.test';
      const profile = { root, domain, environment, context: 'fixture', accountPort: 3100, configRevision: '2' };
      const site = 'https://' + domain;
      const inputs = { ...required, AUTH_ISSUER: 'https://auth.' + domain, PUBLIC_ORIGIN: site, SITE_ORIGINS: site };
      writeFileSync(join(root, 'main-web.json'), JSON.stringify({ ...inputs, ...settings }));
      const dir = mkdtempSync(join(root, 'prepare-'));
      const web = candidate('main-web', 'web', '2', 1, digest(archive));
      const { secrets } = prepareWorker(profile, web, archive, dir, account);
      expect(read(secrets)).toEqual({ ...inputs, WEBSITE_SCOPES: 'registered' });
      return read(join(dir, path));
    }

    const renderer = { INTERACTIVE_RENDERER_ORIGIN: 'https://preview.example.test' };
    expect(prepare(renderer).env.INTERACTIVE_RENDERER_ORIGIN.value).toBe(renderer.INTERACTIVE_RENDERER_ORIGIN);
    expect(prepare({}).env.INTERACTIVE_RENDERER_ORIGIN.value).toBe('');
    expect(() => prepare(renderer, legacy)).toThrow('does not support interactive rendering');
    expect(() => prepare({ INTERACTIVE_RENDERER_ORIGIN: 'https://media.rezics.com' })).toThrow(
      'separate interactive renderer domain',
    );
    expect(() => prepare({ INTERACTIVE_RENDERER_ORIGIN: 'https://preview.example.test/launch' })).toThrow(
      'exact HTTPS',
    );

    const selected = {
      BOOKS_ZONE_ID: zone(1),
      CATALOGUE_ZONE_ID: zone(2),
      ZONES_DIRECTORY_ZONE_ID: zone(3),
      REALMS_DIRECTORY_ZONE_ID: zone(4),
      ASSETS_ZONE_ID: zone(6),
      GUEST_SIDEBAR_ZONE_IDS: [zone(2), zone(5)].join(','),
    };
    const config = prepare(selected);
    for (const [key, value] of Object.entries(selected)) expect(config.env[key]).toEqual({ type: 'text', value });
    expect(config.env.PRODUCT_ENTRIES).toBeUndefined();
    expect(config.triggers).toEqual([schedule, { type: 'fetch', pattern: 'rezics.com/*', zone: 'rezics.com' }]);
    const staged = prepare({ CATALOGUE_ZONE_ID: zone(6) }, current, 'staging');
    expect(staged.env.CATALOGUE_ZONE_ID.value).toBe(zone(6));
    expect(staged.env.BOOKS_ZONE_ID).toBeUndefined();
    expect(staged.triggers).toEqual([schedule, { type: 'fetch', pattern: 'staging.example.test/*' }]);
    expect(() => prepare(selected, legacy)).toThrow('does not support Zone settings');
    for (const archive of [legacy, current]) {
      const withdrawn = prepare({}, archive);
      for (const key of Object.keys(selected)) expect(withdrawn.env[key]).toBeUndefined();
    }

    for (const invalid of [
      { BOOKS_ZONE_ID: '' },
      { CATALOGUE_ZONE_ID: null },
      { ZONES_DIRECTORY_ZONE_ID: zone(1), REALMS_DIRECTORY_ZONE_ID: zone(1).toUpperCase() },
      { GUEST_SIDEBAR_ZONE_IDS: zone(1) + ',invalid' },
      { BOOKS_ZONE_ID: zone(1), GUEST_SIDEBAR_ZONE_IDS: zone(1) },
      { ASSETS_ZONE_ID: zone(11), GUEST_SIDEBAR_ZONE_IDS: Array.from({ length: 9 }, (_, i) => zone(i)).join(',') },
      { GUEST_SIDEBAR_ZONE_IDS: Array.from({ length: 10 }, (_, i) => zone(i)).join(',') },
    ]) {
      expect(() => prepare(invalid)).toThrow(/Zone IDs|GUEST_SIDEBAR_ZONE_IDS/);
    }
    expect(() => prepare({ PRODUCT_ENTRIES: '[]' })).toThrow('cannot isolate');
    expect(() => prepare({ UNKNOWN_ZONE_ID: zone(1) })).toThrow('Worker bindings');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('product hosts require independent approval, registered callbacks and asset isolation through withdrawal', () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-sites-'));
  try {
    const domain = 'staging.example.test';
    const main = 'https://' + domain;
    const notes = 'https://notes.' + domain;
    const guide = 'https://guide.' + domain;
    const approved = [notes, guide];
    function operator(productOrigins?: string[]) {
      const config = { domain, context: 'fixture', configRevision: '3', productOrigins };
      writeFileSync(join(root, 'config.json'), JSON.stringify(config));
      return profile('staging', root);
    }
    for (const invalid of [main, 'https://docs.' + domain, 'https://*.example.test', notes + ':8443', main + '.other'])
      expect(() => operator([invalid])).toThrow('productOrigins');

    const api = candidate('account-api', 'account', '1', 1, 'sha256:fixture');
    function registration(origins: string[]) {
      const projection = {
        WEBSITE_SCOPES: 'registered',
        AUTH_SECURITY_SCOPE_CONFIGURATION: 'fixture',
        SITE_ORIGINS: origins.join(','),
      };
      writeFileSync(join(root, 'catalogue-fixture.json'), JSON.stringify(projection));
    }
    registration([notes, main]);
    const account = { PRIVACY_CONTACT_URL: main, KERNEL_ORIGIN: 'https://api.' + domain, TURNSTILE_SITE_KEY: 'test' };
    const website = {
      PUBLIC_ORIGIN: main,
      SITE_ORIGINS: main,
      AUTH_ISSUER: 'https://auth.' + domain,
      KERNEL_ORIGIN: account.KERNEL_ORIGIN,
      API_RESOURCE: account.KERNEL_ORIGIN,
      WEBSITE_CLIENT_ID: 'rezics-website',
      WEBSITE_CLIENT_KEY: 'fixture',
      TURNSTILE_SITE_KEY: 'test',
    };
    const worker = {
      name: 'rezics-web',
      env: {
        ...website,
        BUILD_ID: { value: 'web' },
        ASSETS: { type: 'assets' },
        WEBSITE_SCOPES: {},
        SESSIONS: {},
        SITEMAP_EXPORT: { name: 'export' },
        MEDIA: { name: 'media' },
        SITEMAPS: { name: 'maps' },
        READS_10S: {},
        READS_60S: {},
      },
      triggers: [],
      assets: { runWorkerFirst: true, notFoundHandling: 'none' },
    };
    function archive(name: string, config: unknown, compatible = true) {
      const file = join(root, name + '.tar');
      mkdirSync(join(root, '.cloudflare/output/v1/workers/default'), { recursive: true });
      writeFileSync(join(root, path), JSON.stringify(config));
      const support = { version: 1, productHosts: compatible ? 1 : 0 };
      writeFileSync(join(root, '.cloudflare/site-zones.json'), JSON.stringify(support));
      execFileSync('tar', ['-cf', file, '.cloudflare'], { cwd: root });
      return file;
    }
    const pageWorker = {
      name: 'rezics-auth-pages',
      env: {
        ...account,
        BUILD_ID: { value: 'web' },
        AUTH_SECURITY_SCOPE_CONFIGURATION: {},
        SITE_ORIGINS: { type: 'text', value: '' },
      },
      triggers: [{ type: 'fetch', pattern: 'auth.rezics.com/' }],
    };
    const pages = archive('pages', pageWorker);
    const hosted = archive('hosted', worker);
    const legacy = archive('legacy', worker, false);
    const unsafe = archive('assets-first', { ...worker, assets: {} });
    const extra = archive('preconfigured', { ...worker, triggers: [{ type: 'fetch', pattern: guide + '/*' }] });
    writeFileSync(join(root, '.cloudflare/website-origins.json'), JSON.stringify({ limit: 16 }));
    const portfolioPages = archive('portfolio-pages', pageWorker);
    const portfolioWeb = archive('portfolio-web', worker);
    function prepare(file: string, settings: Record<string, string>, hosting: Hosting, approvals = approved) {
      const component = file === pages || file === portfolioPages ? 'account-web' : 'main-web';
      const build = candidate(component, 'web', '2', 1, digest(file));
      const dir = mkdtempSync(join(root, 'prepared-'));
      writeFileSync(join(root, component + '.json'), JSON.stringify(settings));
      const result = prepareWorker({ ...operator(approvals), hosting }, build, file, dir, api);
      return { ...result, config: read(join(dir, path)) };
    }

    const auth = prepare(pages, account, {});
    expect(auth.config.env.SITE_ORIGINS).toEqual({ type: 'text', value: main + ',' + notes });
    const entries = JSON.stringify([
      { origin: notes, mode: 'site', product: 'notes' },
      { origin: guide, mode: 'redirect', zoneId: zone(1) },
    ]);
    const selected = { ...website, SITE_ORIGINS: main + ',' + notes, PRODUCT_ENTRIES: entries, BOOKS_ZONE_ID: zone(2) };
    expect(() => prepare(hosted, selected, {}, approved)).toThrow('registrations');
    expect(() => prepare(hosted, selected, auth.hosting, [notes])).toThrow('approved');
    expect(() => prepare(unsafe, selected, auth.hosting)).toThrow('before serving assets');
    expect(() => prepare(extra, selected, auth.hosting)).toThrow('release profile');
    expect(() => prepare(legacy, selected, auth.hosting)).toThrow('cannot isolate');
    registration([main]);
    expect(() => prepare(hosted, selected, auth.hosting)).toThrow('registrations');
    registration([main, notes]);
    const active = prepare(hosted, selected, auth.hosting);
    expect(active.config.triggers).toEqual(
      [notes, guide, domain].map((origin) => ({ type: 'fetch', pattern: origin + '/*' })),
    );
    expect(active.config.env.PRODUCT_ENTRIES).toEqual({ type: 'text', value: entries });
    expect(active.config.env.BOOKS_ZONE_ID.value).toBe(zone(2));
    expect(read(active.secrets)).toEqual({
      ...website,
      SITE_ORIGINS: selected.SITE_ORIGINS,
      WEBSITE_SCOPES: 'registered',
    });
    expect(() => requireRegistration(active.hosting.routes, [main, notes, guide])).toThrow('registrations');
    const authored = JSON.stringify([{ origin: notes, mode: 'site', zoneId: zone(3) }]);
    const direct = prepare(hosted, { ...selected, PRODUCT_ENTRIES: authored }, active.hosting);
    expect(direct.config.env.PRODUCT_ENTRIES.value).toBe(authored);
    expect(direct.config.env.BOOKS_ZONE_ID.value).toBe(zone(2));
    registration([main]);
    expect(() => prepare(pages, account, active.hosting)).toThrow('registrations');
    registration([main, notes]);
    const stale = { ...website, SITE_ORIGINS: selected.SITE_ORIGINS };
    expect(() => prepare(hosted, stale, active.hosting, [])).toThrow('SITE_ORIGINS');
    const removed = prepare(hosted, website, active.hosting, []);
    expect(removed.bindingId).not.toBe(active.bindingId);
    expect(removed.config.env.RELEASE_BINDING_ID.value).toBe(removed.bindingId);
    expect(removed.config.env.PRODUCT_ENTRIES).toBeUndefined();
    expect(removed.config.triggers).toEqual([{ type: 'fetch', pattern: domain + '/*' }]);
    expect(() => prepare(legacy, website, removed.hosting, [])).toThrow('cannot isolate');
    registration([main]);
    expect(prepare(pages, account, removed.hosting).config.env.SITE_ORIGINS.value).toBe(main);

    // All workspaces and six independent Zone homes share one Website client. Redirects take no slot.
    const products = ['notes', 'studio', 'dialogue', 'worlds', 'lists', 'compare', 'cite', 'rank', 'research'];
    const sites = [
      ...products.map((product) => ({ origin: `https://${product}.${domain}`, mode: 'site', product })),
      ...Array.from({ length: 6 }, (_, i) => ({
        origin: `https://club-${i}.${domain}`,
        mode: 'site',
        zoneId: zone(i + 1),
      })),
    ];
    const origins = sites.map(({ origin }) => origin);
    const approvals = [...origins, guide];
    const portfolio = {
      ...website,
      SITE_ORIGINS: [main, ...origins].join(','),
      PRODUCT_ENTRIES: JSON.stringify([...sites, { origin: guide, mode: 'redirect', zoneId: zone(7) }]),
    };
    registration([...origins, main]);
    const installed = prepare(portfolioPages, account, removed.hosting);
    expect(installed.config.env.SITE_ORIGINS.value).toBe(portfolio.SITE_ORIGINS);
    const full = prepare(portfolioWeb, portfolio, installed.hosting, approvals);
    expect(full.config.triggers.map(({ pattern }: { pattern: string }) => pattern)).toEqual(
      [...approvals, domain].map((host) => host + '/*'),
    );
    expect(read(full.secrets).SITE_ORIGINS).toBe(portfolio.SITE_ORIGINS);
    expect(() => prepare(pages, account, full.hosting)).toThrow('eight Website origins');
    expect(() => prepare(hosted, portfolio, full.hosting, approvals)).toThrow('eight Website origins');
    const oversized = { ...portfolio, PRODUCT_ENTRIES: portfolio.PRODUCT_ENTRIES.padEnd(5001) };
    expect(() => prepare(portfolioWeb, oversized, full.hosting, approvals)).toThrow('5 KB');
    registration([main, ...origins, 'https://extra.' + domain]);
    expect(() => prepare(portfolioPages, account, full.hosting)).toThrow('SITE_ORIGINS');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('both Main images bind their own source and inspect the same Main ledger, independently of Platform', () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-native-'));
  const previous = process.env.PATH;
  try {
    writeFileSync(
      join(root, 'docker'),
      `#!/bin/sh
case "$*" in
  *"scripts/migrations.ts ledger main") echo '{"store":"main","applied":1,"expected":1}';;
  *"scripts/migrations.ts ledger platform") echo '{"store":"platform","applied":1,"expected":2}';;
esac`,
      { mode: 0o700 },
    );
    process.env.PATH = root;
    const p = {
      root,
      domain: 'staging.example.test',
      environment: 'staging',
      context: 'fixture',
      accountPort: 3100,
      configRevision: '2',
    } as const;
    for (const name of ['main-api', 'main-worker', 'platform'] as const) {
      writeFileSync(join(root, name + '.env'), '');
      const revision = (name === 'main-api' ? 'a' : 'b').repeat(40);
      const service = containers(p, candidate(name, revision, '1', 1, 'sha256:fixture'), root);
      const config = read(join(root, 'compose.json')).services[name];
      if (name === 'platform') {
        expect(config.environment?.MAIN_AUTHORITY_REVISION).toBeUndefined();
        expect(service.ledger('platform').applied).toBe(1);
      } else {
        expect(config.environment.MAIN_AUTHORITY_REVISION).toBe(revision);
        expect(service.ledger('main')).toEqual({ store: 'main', applied: 1, expected: 1 });
      }
    }
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    rmSync(root, { recursive: true, force: true });
  }
});
