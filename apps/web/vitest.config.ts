import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { storyViewportName, webStoryViewports, type StoryViewport } from './scripts/storybook-viewports.ts';

// The Storybook manager and tools address one project by config directory. Each addon
// plugin registers the same project name there, while direct Vitest runs can use both.
const viewports =
  process.env.VITEST_STORYBOOK === 'true'
    ? [webStoryViewports[storyViewportName(process.env.STORYBOOK_TEST_VIEWPORT)]]
    : Object.values(webStoryViewports);

function storyProject({ name, width, height }: StoryViewport) {
  return {
    plugins: [
      storybookTest({
        configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
        initialGlobals: { viewport: { value: name } },
      }),
    ],
    test: {
      name: name === 'phone390' ? 'storybook-phone' : 'storybook-desktop',
      testTimeout: 30_000,
      hookTimeout: 60_000,
      env: { VITEST_BROWSER_IFRAME_TIMEOUT: '180000' },
      browser: {
        enabled: true,
        headless: true,
        viewport: { width, height },
        provider: playwright({ launchOptions: { args: ['--disable-dev-shm-usage'] } }),
        instances: [{ browser: 'chromium' as const }],
      },
    },
  };
}

export default defineConfig({
  resolve: {
    alias: {
      'cloudflare:workers': fileURLToPath(new URL('./.storybook/cloudflare-workers.ts', import.meta.url)),
      '@tanstack/react-start': fileURLToPath(new URL('./.storybook/react-start.ts', import.meta.url)),
    },
  },
  test: {
    maxWorkers: Number(process.env.STORYBOOK_MAX_WORKERS) || 4,
    projects: viewports.map(storyProject),
  },
});
