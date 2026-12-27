import { readFileSync } from 'node:fs';

// Cloudflare keeps configuration imports private in development. The Worker also needs these public paths.
const authUiPagePaths: string[] = JSON.parse(readFileSync(new URL('./src/ui-pages.json', import.meta.url), 'utf8'));

export default {
  worker: {
    name: 'rezics-auth-pages',
    entrypoint: './src/server.ts',
    compatibilityDate: '2026-10-26',
    assets: {
      basePath: '/auth-assets',
      notFoundHandling: 'none',
    },
    env: {
      BUILD_ID: { type: 'text', value: process.env.GITHUB_SHA ?? 'development' },
      // The installed Account profile supplies the public Website callbacks at release time.
      SITE_ORIGINS: { type: 'text', value: '' },
      KERNEL_ORIGIN: { type: 'text', value: process.env.KERNEL_ORIGIN ?? '' },
      AUTH_SECURITY_SCOPE_CONFIGURATION: {
        type: 'text',
        value: process.env.AUTH_SECURITY_SCOPE_CONFIGURATION ?? '',
      },
      PRIVACY_CONTACT_URL: { type: 'text', value: process.env.PRIVACY_CONTACT_URL ?? '' },
      TURNSTILE_SITE_KEY: { type: 'text', value: process.env.TURNSTILE_SITE_KEY ?? '' },
      // Development can point the widget at a local script. Production ignores this value.
      TURNSTILE_SCRIPT_URL: { type: 'text', value: process.env.TURNSTILE_SCRIPT_URL ?? '' },
    },
    triggers: [
      // Routes match the query too. The Worker checks the exact pathname before rendering.
      ...Array.from(authUiPagePaths, (path) => ({
        type: 'fetch' as const,
        pattern: 'auth.rezics.com' + path + (path === '/' ? '' : '*'),
      })),
      { type: 'fetch' as const, pattern: 'auth.rezics.com/.well-known/rezics-build' },
      { type: 'fetch' as const, pattern: 'auth.rezics.com/_serverFn/*' },
      { type: 'fetch' as const, pattern: 'auth.rezics.com/auth-assets/*' },
    ],
  },
};
