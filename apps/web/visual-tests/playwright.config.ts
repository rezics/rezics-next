import { defineConfig } from 'playwright/test';
import { fileURLToPath } from 'node:url';
import { webStoryViewports } from '../scripts/storybook-viewports.ts';

const repository = fileURLToPath(new URL('../../../', import.meta.url));
const storybook = process.env.STORYBOOK_URL ?? 'http://127.0.0.1:6022';
const { phone390: phone, desktop1280: desktop } = webStoryViewports;

export default defineConfig({
  testDir: '.',
  testMatch: 'board-feed-media.visual.ts',
  outputDir: `${repository}.temp/board-photo-visual-results`,
  snapshotPathTemplate: '{testDir}/baselines/{projectName}/{arg}{ext}',
  fullyParallel: true,
  updateSnapshots: 'none',
  expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0.001 } },
  workers: 2,
  timeout: 90_000,
  use: {
    baseURL: storybook,
    browserName: 'chromium',
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'desktop-light',
      use: { viewport: { width: desktop.width, height: desktop.height }, colorScheme: 'light' },
    },
    { name: 'desktop-dark', use: { viewport: { width: desktop.width, height: desktop.height }, colorScheme: 'dark' } },
    {
      name: 'phone-light',
      use: {
        viewport: { width: phone.width, height: phone.height },
        hasTouch: true,
        isMobile: true,
        colorScheme: 'light',
      },
    },
    {
      name: 'phone-dark',
      use: {
        viewport: { width: phone.width, height: phone.height },
        hasTouch: true,
        isMobile: true,
        colorScheme: 'dark',
      },
    },
  ],
  ...(!process.env.STORYBOOK_URL && {
    webServer: {
      command: 'bun visual-tests/start.ts',
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      url: `${storybook}/iframe.html`,
      reuseExistingServer: false,
      timeout: 600_000,
    },
  }),
});
