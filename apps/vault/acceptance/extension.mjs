import { join, resolve } from 'node:path';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserOptions } from './fixture.mjs';

const extension = resolve(import.meta.dirname, '../dist-extension');
const base = resolve(import.meta.dirname, '../../../.temp');
mkdirSync(base, { recursive: true });
const data = mkdtempSync(join(base, 'vault-extension-'));
let context;
try {
  context = await chromium.launchPersistentContext(data, {
    ...browserOptions,
    channel: 'chromium',
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10000 }));
  assert.equal(new URL(worker.url()).pathname, '/open.js');
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const url = new URL('/index.html', worker.url()).href;
  await context.setOffline(true);
  await page.goto(url);
  const pass = randomBytes(32).toString('hex');
  await page.getByLabel('New master password', { exact: true }).fill(pass);
  await page.getByLabel('Repeat master password').fill(pass);
  await page.getByRole('button', { name: 'Create a local profile' }).click();
  await page.getByRole('button', { name: 'I saved the code' }).click();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await reopened.getByLabel('Master password', { exact: true }).fill(pass);
  await reopened.getByRole('button', { name: 'Unlock' }).click();
  await reopened.getByText('Create your first vault').waitFor();
  console.info('Passed · installed extension worker, offline onboarding, close and reopen');
} finally {
  await context?.close();
  rmSync(data, { force: true, recursive: true });
}
