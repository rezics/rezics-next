import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { candidate, type Environment } from './catalogue.ts';
import { digest, prepareWorker, read } from './runtime.ts';

const zone = (n: number) => '0193ca00-0000-7000-8000-' + String(n).padStart(12, '0');
const path = '.cloudflare/output/v1/workers/default/worker.config.json';

test('Main Web prepares only current Zone settings for a candidate or rollback archive', () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-zones-'));
  try {
    const account = candidate('account-api', 'account', '1', 'sha256:fixture');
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
    writeFileSync(join(root, '.cloudflare/site-zones.json'), '{"version":1}');
    execFileSync('tar', ['-cf', current, '.cloudflare/output/v1', '.cloudflare/site-zones.json'], { cwd: root });

    function prepare(settings: Record<string, unknown>, archive = current, environment: Environment = 'production') {
      const domain = environment === 'production' ? 'rezics.com' : 'staging.example.test';
      const profile = { root, domain, environment, context: 'fixture', accountPort: 3100, configRevision: '2' };
      const site = 'https://' + domain;
      const inputs = { ...required, AUTH_ISSUER: 'https://auth.' + domain, PUBLIC_ORIGIN: site, SITE_ORIGINS: site };
      writeFileSync(join(root, 'main-web.json'), JSON.stringify({ ...inputs, ...settings }));
      const dir = mkdtempSync(join(root, 'prepare-'));
      const web = candidate('main-web', 'web', '2', digest(archive));
      const secrets = prepareWorker(profile, web, archive, dir, account);
      expect(read(secrets)).toEqual({ ...inputs, WEBSITE_SCOPES: 'registered' });
      return read(join(dir, path));
    }

    const selected = {
      BOOKS_ZONE_ID: zone(1),
      CATALOGUE_ZONE_ID: zone(2),
      ZONES_DIRECTORY_ZONE_ID: zone(3),
      REALMS_DIRECTORY_ZONE_ID: zone(4),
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
      { GUEST_SIDEBAR_ZONE_IDS: Array.from({ length: 10 }, (_, i) => zone(i)).join(',') },
    ]) {
      expect(() => prepare(invalid)).toThrow(/Zone IDs|GUEST_SIDEBAR_ZONE_IDS/);
    }
    expect(() => prepare({ PRODUCT_ENTRIES: '[]' })).toThrow('Worker bindings');
    expect(() => prepare({ UNKNOWN_ZONE_ID: zone(1) })).toThrow('Worker bindings');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
