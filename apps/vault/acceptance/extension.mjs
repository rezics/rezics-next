import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { button, click, dialog, field, onboard, secret, unlock } from './actors.mjs';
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
    headless: false,
    channel: 'chromium',
    args: ['--ozone-platform=x11', '--disable-extensions-except=' + extension, '--load-extension=' + extension],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10000 }));
  assert.equal(new URL(worker.url()).pathname, '/open.js');
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const url = new URL('/index.html', worker.url()).href;
  await context.setOffline(true);
  await page.goto(url);
  await onboard(page);
  await click(page, 'New item');
  await field(dialog(page), 'Title').fill('Fixture login');
  await field(dialog(page), 'Username or email').fill('member@example.invalid');
  await field(dialog(page), 'Secret').fill(secret);
  const site = 'https://login.example.invalid';
  await field(dialog(page), 'Website or host').fill(site + '/signin');
  await click(dialog(page), 'Save');
  await page.getByRole('heading', { name: 'Fixture login' }).waitFor();
  await page.close();
  const reopened = await context.newPage();
  reopened.setDefaultTimeout(10000);
  await reopened.goto(url);
  await unlock(reopened);
  await reopened.getByRole('button', { name: /Fixture login/ }).waitFor();
  console.info('Passed · installed extension worker, offline onboarding, close and reopen');

  // Serve an isolated form from memory while the disposable browser remains offline.
  const login = await context.newPage();
  login.setDefaultTimeout(10000);
  await login.route('https://*.example.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Vault fixture</title><form method="post" action="/session"><input type="email" autocomplete="username"><input type="password" autocomplete="current-password"><button>Submit</button></form>',
    }),
  );
  const username = login.locator('input[type=email]');
  const password = login.locator('input[type=password]');
  async function open(origin) {
    await login.goto(origin + '/signin');
    await login.bringToFront();
    await login.waitForFunction(() => document.hasFocus());
    execFileSync('python3', [join(import.meta.dirname, 'shortcut.py')]);
    await button(reopened, 'Dismiss').waitFor();
  }
  await open('https://other.example.invalid');
  await reopened.getByText(/No matching login/).waitFor();
  await click(reopened, 'Dismiss');
  await open(site);
  const options = reopened.getByRole('combobox', { name: 'Choose a login' });
  await options.selectOption({ index: 1 });
  await button(dialog(reopened), 'Fill login').waitFor();
  assert.equal(await username.inputValue(), '');
  assert.equal(await password.inputValue(), '');
  // Navigation cancels the pending confirmation even when the URL is unchanged.
  await login.reload();
  await reopened.getByText(/The page changed or the request expired/).waitFor();
  assert.equal(await password.inputValue(), '');
  await click(reopened, 'Dismiss');
  await open(site);
  await options.selectOption({ index: 1 });
  await click(dialog(reopened), 'Fill login');
  await login.waitForFunction(() => document.querySelector('input[type=password]').value.length > 0);
  assert.equal(await username.inputValue(), 'member@example.invalid');
  assert.ok((await password.inputValue()) === secret);
  assert.equal(login.url(), site + '/signin');
  console.info(
    'Passed · shortcut opens the manager, matches only the saved origin, waits for confirmation and fills without submitting',
  );
} finally {
  await context?.close();
  rmSync(data, { force: true, recursive: true });
}
