import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';

const storybookPackage = realpathSync(
  fileURLToPath(new URL('./node_modules/@storybook/addon-vitest', import.meta.url)),
);
const dependencyStoreModules = resolve(storybookPackage, '../../../../../');

// The shared Storybook publishes both packages; each package suite runs only its own stories.
process.env.REZICS_STORYBOOK_TEST_PACKAGE = process.cwd().endsWith('/packages/editor') ? 'editor' : 'ui';

const viewport = process.env.STORYBOOK_TEST_VIEWPORT ?? 'desktop1280';
if (viewport !== 'phone390' && viewport !== 'desktop1280') {
  throw new Error('STORYBOOK_TEST_VIEWPORT must be phone390 or desktop1280.');
}
const phone = viewport === 'phone390';

export default defineConfig({
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url)), dependencyStoreModules] } },
  test: {
    maxWorkers: Number(process.env.STORYBOOK_MAX_WORKERS) || 4,
    projects: [
      {
        plugins: [
          storybookTest({
            configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
            initialGlobals: { viewport: { value: viewport } },
          }),
        ],
        test: {
          name: 'storybook',
          testTimeout: 30_000,
          hookTimeout: 60_000,
          env: { VITEST_BROWSER_IFRAME_TIMEOUT: '180000' },
          browser: {
            enabled: true,
            headless: true,
            viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 },
            provider: playwright({ launchOptions: { args: ['--disable-dev-shm-usage'] } }),
            instances: [{ browser: 'chromium' }],
            context: { reducedMotion: 'reduce' },
          },
        },
      },
    ],
  },
});
