import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { button, click, dialog, field, onboard, secret, unlock } from './actors.mjs';
import assert from 'node:assert/strict';
import { withExtension } from './extension-host.mjs';

await withExtension(async ({ context, url }) => {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await context.setOffline(true);
  await page.goto(url);
  await click(page, 'Use local profile');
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
  const other = 'https://other.example.invalid';
  const review = reopened.getByRole('dialog', { name: 'Review login' });
  await open(other);
  await reopened.getByText(/No matching login/).waitFor();
  await click(reopened, 'Add login for this site');
  const draft = dialog(reopened);
  await draft.getByText(other, { exact: true }).waitFor();
  assert.equal(await field(draft, 'Title').inputValue(), 'other.example.invalid');
  assert.equal(await field(draft, 'Username or email').inputValue(), '');
  assert.equal(await field(draft, 'Secret').inputValue(), '');
  await field(draft, 'Username or email').fill('other@example.invalid');
  await click(draft, 'Generate password');
  assert.ok((await field(draft, 'Secret').inputValue()).length > 0);
  // The login draft belongs to the reviewed origin. A later site must neither receive
  // these values nor inherit a pending fill when the user saves the draft.
  await login.goto(site + '/signin');
  await click(draft, 'Save');
  await reopened.getByText(/The page changed or the request expired/).waitFor();
  assert.equal(await username.inputValue(), '');
  assert.equal(await password.inputValue(), '');
  await click(reopened, 'Dismiss');
  await open(other);
  await click(reopened, 'Review login');
  await review.getByText('other@example.invalid', { exact: true }).waitFor();
  assert.equal(await password.inputValue(), '');
  await click(review, 'Close');
  await click(reopened, 'Dismiss');
  await open(site);
  await click(reopened, 'Review login');
  await review.getByText('member@example.invalid', { exact: true }).waitFor();
  assert.equal(await review.getByText('other@example.invalid').count(), 0);
  await button(dialog(reopened), 'Fill login').waitFor();
  assert.equal(await username.inputValue(), '');
  assert.equal(await password.inputValue(), '');
  // Navigation cancels the pending confirmation even when the URL is unchanged.
  await login.reload();
  await reopened.getByText(/The page changed or the request expired/).waitFor();
  assert.equal(await password.inputValue(), '');
  await click(reopened, 'Dismiss');
  await open(site);
  await click(reopened, 'Review login');
  await click(dialog(reopened), 'Fill login');
  await login.waitForFunction(() => document.querySelector('input[type=password]').value.length > 0);
  assert.equal(await username.inputValue(), 'member@example.invalid');
  assert.ok((await password.inputValue()) === secret);
  assert.equal(login.url(), site + '/signin');

  // A second window has its own visible manager. The first must not win a
  // broadcast race for a request from the second, even when already unlocked.
  await reopened.bringToFront();
  const [manager] = await Promise.all([
    context.waitForEvent('page'),
    reopened.evaluate(async () => {
      await chrome.windows.create({
        url: chrome.runtime.getURL('index.html'),
        focused: true,
        top: 0,
        left: 0,
        width: 900,
        height: 700,
      });
    }),
  ]);
  await field(manager, 'Master password').waitFor();
  const windowId = (page) => page.evaluate(async () => (await chrome.tabs.getCurrent()).windowId);
  assert.notEqual(await windowId(manager), await windowId(reopened));
  const [source] = await Promise.all([
    context.waitForEvent('page'),
    manager.evaluate(async () => {
      await chrome.tabs.create({ url: 'about:blank', active: true });
    }),
  ]);
  await source.route(other + '/signin', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Other window</title>' }),
  );
  await source.goto(other + '/signin');
  await source.bringToFront();
  execFileSync('python3', [join(import.meta.dirname, 'shortcut.py')]);
  await manager.waitForFunction(async () => (await chrome.tabs.getCurrent()).active);
  await unlock(manager);
  await button(manager, 'Dismiss').waitFor();
  assert.equal(await button(reopened, 'Dismiss').count(), 0);
  assert.equal(context.pages().filter((page) => page.url() === url).length, 2);
  console.info(
    'Passed · shortcut uses the source window, matches the origin and fills only after confirmation without submitting',
  );
});
