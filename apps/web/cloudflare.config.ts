import { websiteWorkerScopes } from './scripts/website-configuration.ts';
import { prebuiltSitemapFixture, releaseWebOutput } from './scripts/bundled-web-startup.ts';

const releaseOutput = releaseWebOutput(process.env);
const stagedRelease = releaseOutput && releaseOutput === process.env.NATIVE_WEB_PREVIEW_ROOT;
const hostedBuild = process.env.REZICS_HOSTED_WEB_BUILD === '1';
// Cloudflare preview takes secret binding values from the local environment at startup.
// The release fixtures allocate their endpoints and credentials after the production bundle has been emitted.
const fixtureBinding = (value: string) =>
  stagedRelease ? ({ type: 'secret' } as const) : ({ type: 'text', value } as const);

// An absent Zone binding permits the built-in home. A supplied blank is a failed selection.
const entryBindings = [
  'PRODUCT_ENTRIES',
  'BOOKS_ZONE_ID',
  'ASSETS_ZONE_ID',
  'CATALOGUE_ZONE_ID',
  'ZONES_DIRECTORY_ZONE_ID',
  'REALMS_DIRECTORY_ZONE_ID',
  'GUEST_SIDEBAR_ZONE_IDS',
].flatMap((name) => {
  const value = hostedBuild ? undefined : process.env[name];
  return value === undefined ? [] : [[name, fixtureBinding(value)] as const];
});

const nativeSitemapExportToken =
  process.env.REZICS_TEST_RUNTIME === '1' && process.env.WEB_TEST_STATE_INSTANCE_DIR
    ? process.env.NATIVE_WEB_SITEMAP_EXPORT_TOKEN
    : undefined;
const nativeSitemapExport = prebuiltSitemapFixture(process.env) || Boolean(nativeSitemapExportToken);
const nativeCollectionFilters =
  process.env.REZICS_TEST_RUNTIME === '1' && process.env.NATIVE_WEB_COLLECTION_FILTERS === '1';

export default {
  worker: {
    name: 'rezics-web',
    entrypoint: nativeSitemapExport ? './tests/native/sitemap-export-worker.ts' : './src/server.ts',
    compatibilityDate: '2026-10-25',
    // Check the exact origin before serving any file, even while an old route is being removed.
    ...(hostedBuild ? { assets: { runWorkerFirst: true, notFoundHandling: 'none' } } : {}),
    triggers: [{ type: 'scheduled', schedule: '0 3 * * *' }],
    // Declaring the class with SQLite storage provisions its initial migration.
    exports: {
      SessionStore: { type: 'durable-object', storage: 'sqlite' },
      InteractivePostDelivery: { type: 'worker' },
    },
    env: {
      ASSETS: { type: 'assets' },
      SESSIONS: { type: 'durable-object', worker: 'rezics-web', exportName: 'SessionStore' },
      AUTH_ISSUER: fixtureBinding(process.env.AUTH_ISSUER ?? ''),
      ...(stagedRelease || process.env.AUTH_TEST_LOOPBACK_ORIGIN
        ? { AUTH_TEST_LOOPBACK_ORIGIN: fixtureBinding(process.env.AUTH_TEST_LOOPBACK_ORIGIN ?? '') }
        : {}),
      ...(nativeSitemapExport
        ? { NATIVE_WEB_SITEMAP_EXPORT_TOKEN: fixtureBinding(nativeSitemapExportToken ?? '') }
        : {}),
      ...(nativeCollectionFilters ? { COLLECTION_FILTERS: { type: 'text', value: 'true' } } : {}),
      BUILD_ID: { type: 'text', value: process.env.BUILD_ID ?? process.env.GITHUB_SHA ?? 'development' },
      PUBLIC_ORIGIN: fixtureBinding(process.env.PUBLIC_ORIGIN ?? ''),
      INTERACTIVE_RENDERER_ORIGIN: {
        type: 'text',
        value: hostedBuild ? '' : (process.env.INTERACTIVE_RENDERER_ORIGIN ?? ''),
      },
      SITE_ORIGINS: fixtureBinding(process.env.SITE_ORIGINS ?? ''),
      ...Object.fromEntries(entryBindings),
      NATIVE_SIGN_IN_ORIGIN: fixtureBinding(process.env.NATIVE_SIGN_IN_ORIGIN ?? ''),
      ...(process.env.NATIVE_SHARED_LINKS_ENABLED === 'true'
        ? { NATIVE_SHARED_LINKS_ENABLED: { type: 'text', value: 'true' } }
        : {}),
      NATIVE_OFFLINE_BOOK_OFFER: fixtureBinding(process.env.NATIVE_OFFLINE_BOOK_OFFER ?? ''),
      ...(process.env.HOSTED_BOOK_EPUB_OFFER
        ? { HOSTED_BOOK_EPUB_OFFER: fixtureBinding(process.env.HOSTED_BOOK_EPUB_OFFER) }
        : {}),
      ...(process.env.HOSTED_BOOK_PRINT_OFFER
        ? { HOSTED_BOOK_PRINT_OFFER: fixtureBinding(process.env.HOSTED_BOOK_PRINT_OFFER) }
        : {}),
      ...(process.env.GAME_SAVE_APPS ? { GAME_SAVE_APPS: fixtureBinding(process.env.GAME_SAVE_APPS) } : {}),
      ...(process.env.REZICS_FIC_NOTICES ? { REZICS_FIC_NOTICES: fixtureBinding(process.env.REZICS_FIC_NOTICES) } : {}),
      API_RESOURCE: fixtureBinding(process.env.API_RESOURCE ?? ''),
      WEBSITE_SCOPES: stagedRelease ? { type: 'secret' } : { type: 'text', value: websiteWorkerScopes(process.env) },
      WEBSITE_CLIENT_ID: fixtureBinding(process.env.WEBSITE_CLIENT_ID ?? ''),
      NATIVE_MEDIA_STORAGE_TOKEN: fixtureBinding(
        !hostedBuild && process.env.WEB_TEST_STATE_DIR ? (process.env.NATIVE_MEDIA_STORAGE_TOKEN ?? '') : '',
      ),
      WEBSITE_CLIENT_KEY: { type: 'secret' },
      READS_10S: { type: 'rate-limit', namespace: '1001', simple: { limit: 100, period: 10 } },
      READS_60S: { type: 'rate-limit', namespace: '1002', simple: { limit: 300, period: 60 } },
      ...(!hostedBuild && process.env.LOCAL_MEDIA_ORIGIN && process.env.LOCAL_MEDIA_TOKEN
        ? {
            LOCAL_MEDIA_ORIGIN: { type: 'text', value: process.env.LOCAL_MEDIA_ORIGIN },
            LOCAL_MEDIA_TOKEN: { type: 'secret' },
          }
        : { MEDIA: { type: 'r2', name: 'rezics-media', dev: { remote: false } } }),
      SITEMAPS: { type: 'r2', name: 'rezics-sitemaps', dev: { remote: false } },
      SITEMAP_EXPORT: {
        type: 'workflow',
        name: 'rezics-web-sitemaps',
        worker: 'rezics-web',
        exportName: 'SitemapExport',
      },
      KERNEL_ORIGIN: fixtureBinding(process.env.KERNEL_ORIGIN ?? ''),
      TURNSTILE_SITE_KEY: fixtureBinding(process.env.TURNSTILE_SITE_KEY ?? ''),
      TURNSTILE_SCRIPT_URL: { type: 'text', value: process.env.TURNSTILE_SCRIPT_URL ?? '' },
    },
  },
};
