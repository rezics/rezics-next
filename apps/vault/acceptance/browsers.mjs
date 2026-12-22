import assert from 'node:assert/strict';
import { join } from 'node:path';
import { firefox, webkit } from 'playwright';
import { fixture } from './fixture.mjs';
import {
  account,
  backend,
  button,
  click,
  dialog,
  field,
  onboard,
  pair,
  restored,
  save,
  shown,
  title,
  unlock,
} from './actors.mjs';

async function dismissEditor(page) {
  const trigger = button(page, 'New item');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await field(dialog(page), 'Title').waitFor();
  await page.keyboard.press('Escape');
  await dialog(page).waitFor({ state: 'hidden' });
  await trigger.and(page.locator(':focus')).waitFor();
}

async function ready(page, url) {
  page.setDefaultTimeout(15000);
  await page.goto(url);
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active);
}

await fixture(async (ctx) => {
  const { url, workspace, sql } = ctx;
  const desktop = await ctx.browser.newPage();
  await ready(desktop, url);
  await onboard(desktop);
  await dismissEditor(desktop);
  await save(desktop, title);
  await click(desktop, 'Settings');
  await pair(desktop, ctx, account);
  await shown(desktop, 'Synced');
  await click(desktop, 'Settings');

  // A private WebKit context advertises file handles but cannot open the origin directory.
  // Let the client make the storage choice without preloading IndexedDB.
  const options = { headless: true, env: { ...process.env, HOME: workspace } };
  const browser = await webkit.launch(options);
  const row = (page, label) => page.getByRole('button', { name: new RegExp(label) });
  const queued = 'Unpublished Firefox edit';
  const incoming = 'While Firefox was closed';
  async function withFirefox(storage, run) {
    const context = await firefox.launchPersistentContext(join(workspace, 'firefox'), {
      ...options,
      firefoxUserPrefs: { 'dom.fs.enabled': storage },
    });
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await ready(page, url);
      await run(page);
    } finally {
      await context.close();
    }
  }
  try {
    const narrow = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await ready(narrow, url);
    await field(narrow, 'New master password').waitFor();
    assert.equal(await backend(narrow), 'indexeddb');
    await pair(narrow, ctx, account);
    await unlock(narrow);
    await restored(narrow);
    await narrow.getByRole('heading', { level: 1 }).waitFor();
    await click(narrow, 'Back to items');
    await dismissEditor(narrow);
    await narrow.context().setOffline(true);
    await shown(narrow, 'Offline');
    await save(narrow, 'From WebKit');
    await narrow.reload();
    await unlock(narrow);
    await row(narrow, 'From WebKit').waitFor();
    await shown(narrow, 'Offline · 1');
    await narrow.context().setOffline(false);
    await row(desktop, 'From WebKit').waitFor();
    await shown(narrow, 'Synced');
    console.info('Passed · WebKit selected IndexedDB, reopened offline and delivered its edit to Chromium');

    await withFirefox(true, async (page) => {
      await pair(page, ctx, account);
      await unlock(page);
      await row(page, 'From WebKit').waitFor();
      assert.equal(await backend(page), 'sqlite');
      await restored(page);
      await page.context().setOffline(true);
      await shown(page, 'Offline');
      await save(page, queued, 'Edit');
      await shown(page, 'Offline · 1');
    });
    await withFirefox(false, async (page) => {
      await page.getByRole('alert').filter({ hasText: 'Could not open encrypted storage' }).waitFor();
      assert.equal(await field(page, 'New master password').count(), 0);
      assert.equal(await backend(page), 'sqlite');
    });
    assert.equal(sql('SELECT count(*) FROM vault_commits'), '3');
    console.info('Passed · Firefox refused to replace an unavailable SQLite database with a new profile');

    await save(narrow, incoming);
    await click(narrow, 'Back to items');
    await row(desktop, incoming).waitFor();
    await withFirefox(true, async (page) => {
      await unlock(page);
      await row(page, incoming).waitFor();
      await row(page, queued).waitFor();
      await row(desktop, queued).waitFor();
      await row(narrow, queued).waitFor();
      await shown(page, 'Synced');
      assert.equal(sql('SELECT count(*),count(DISTINCT device) FROM vault_commits'), '5|3');
      console.info('Passed · all three engines converged after storage returned with the pending Firefox edit');
    });

    // Losing the manifest alone must not offer to overwrite the orphaned rows.
    await narrow.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('rezics-vault');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('records', 'readwrite');
            tx.objectStore('records').delete('manifest');
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            db.close();
          };
        }),
    );
    await narrow.reload();
    await narrow.getByRole('alert').filter({ hasText: 'Could not open encrypted storage' }).waitFor();
    assert.equal(await field(narrow, 'New master password').count(), 0);
    assert.equal(await backend(narrow), 'indexeddb');
  } finally {
    await browser.close();
  }
});
