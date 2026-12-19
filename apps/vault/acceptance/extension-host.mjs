import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { browserOptions } from './fixture.mjs';

const extension = resolve(import.meta.dirname, '../dist-extension');
const base = resolve(import.meta.dirname, '../../../.temp');

export async function withExtension(run) {
  mkdirSync(base, { recursive: true });
  const data = mkdtempSync(join(base, 'vault-extension-'));
  const launch = () =>
    chromium.launchPersistentContext(data, {
      ...browserOptions,
      headless: false,
      channel: 'chromium',
      args: ['--ozone-platform=x11', '--disable-extensions-except=' + extension, '--load-extension=' + extension],
    });

  let context;
  async function restart(whileClosed) {
    await context.close();
    context = undefined;
    await whileClosed();
    // Reuse the installed profile and URL. The worker can stay dormant until the manager opens.
    context = await launch();
    return context;
  }

  try {
    context = await launch();
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10000 }));
    const script = new URL(worker.url());
    assert.equal(script.protocol, 'chrome-extension:');
    assert.equal(script.pathname, '/open.js');
    // Node URL.origin is opaque for the chrome-extension scheme.
    const origin = script.protocol + '//' + script.host;
    await run({ context, url: new URL('/index.html', script).href, origin, restart });
  } finally {
    try {
      await context?.close();
    } finally {
      rmSync(data, { force: true, recursive: true });
    }
  }
}
