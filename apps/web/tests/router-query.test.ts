import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { personalRead, publicRead, readQueryKey } from '../src/kernel/query';
import { chromium, type Browser } from 'playwright';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import realmAddressRecording from '../src/kernel/recorded/realm-address.json';

const fake = createStoryRecordedKernelFetch();
const calls: string[] = [];
const kernel = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    calls.push(new URL(request.url).pathname);
    return fake(request);
  },
});
let browser: Browser | undefined;
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: kernel.url.origin,
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}
afterAll(async () => {
  await browser?.close();
  kernel.stop(true);
  await server?.stop();
});

test('a personal read cannot reuse a fresh public entry during server rendering', () => {
  const key = ['realm-address', realmAddressRecording.address, 'en'];
  expect(readQueryKey(key, 'session')).not.toEqual(readQueryKey(key, 'anonymous'));
  expect(publicRead.staleTime).toBe(60_000);
  expect(personalRead).toMatchObject({ staleTime: 0, enabled: false });
});

test('server Realm read is not repeated during hydration', async () => {
  const origin = await site();
  browser ??= await chromium.launch();
  const page = await browser.newPage();
  calls.length = 0;
  const response = await page.goto(`${origin}/en/realms/by-address/${realmAddressRecording.address}`);
  expect(response?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor();
  await page.waitForTimeout(500);
  expect(calls.filter((path) => path === `/v1/realmAddresses/${realmAddressRecording.address}`)).toHaveLength(1);
  await page.close();
}, 300_000);
