import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

// The bundled client handles native commands in one tab. An unpacked
// standalone Vault never owns the browser account route.
if (!process.argv[2]) throw Error('Pass the path to a REZICS Browser executable.');
const base = resolve(import.meta.dirname, '../../../.temp');
mkdirSync(base, { recursive: true });
const profile = mkdtempSync(join(base, 'browser-account-'));
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: resolve(process.argv[2]),
    headless: true,
    chromiumSandbox: true,
    ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages', '--test-type'],
    args: ['--no-first-run', '--no-default-browser-check', '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  await context.setOffline(true);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const heading = (name) => page.getByRole('heading', { name, exact: true }).waitFor();
  await page.goto('chrome://vault/');
  await heading('Keep your credentials on this device');
  await page.goto('chrome://settings/rezicsAccount', { waitUntil: 'commit' });
  await heading('REZICS Account');
  await page.getByRole('button', { name: 'Open Vault and sync settings' }).click();
  await heading('Sign in to REZICS Browser');
  await page.goBack({ waitUntil: 'commit' });
  await heading('REZICS Account');
  await page.goBack({ waitUntil: 'commit' });
  await heading('Keep your credentials on this device');

  // Workspace opens a new tab for each review. The manager then reuses
  // that document. Only the manager should receive a subscription reply.
  const review = await context.newPage();
  await review.goto('chrome-extension://kbgfahkodffaokdhlpbbdahnlpmdocog/index.html#workspace-update');
  const replies = await review.evaluate(async () => {
    const probe = { type: 'rezics.workspace.follow.v1', action: 'check', link: crypto.randomUUID() };
    const check = () => chrome.runtime.sendMessage('ahdcelmknnjdmlmajacngngdgonjggde', probe);
    const reviewing = await check();
    history.pushState(null, '', 'index.html');
    const viewed = await check();
    history.pushState(null, '', '#workspace-update');
    return [reviewing, viewed, await check()];
  });
  assert.deepEqual(replies, [undefined, 'rezics.workspace.unlinked.v1', undefined]);
} finally {
  try {
    await context?.close();
  } finally {
    rmSync(profile, { force: true, recursive: true });
  }
}
