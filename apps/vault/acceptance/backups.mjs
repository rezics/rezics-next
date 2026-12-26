import assert from 'node:assert/strict';
import {
  choiceField,
  selectChoice,
  button,
  click,
  field,
  onboard,
  pass,
  restored,
  save,
  secret,
  title,
  unlock,
} from './actors.mjs';
import { fixture } from './fixture.mjs';

// Chromium cannot operate a native directory chooser headlessly. Substitute one disposable
// directory at the picker boundary. The browser still stores the handle and commits real files.
function picker() {
  const folder = 'Private backups';
  window.showSaveFilePicker = async ({ suggestedName }) => {
    if (!navigator.userActivation.isActive) throw Error('The save picker needs a user gesture.');
    return (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true });
  };
  window.showDirectoryPicker = async () => {
    localStorage.picks = String(Number(localStorage.picks ?? 0) + 1);
    if (!navigator.userActivation.isActive) throw Error('Unexpected picker without a click.');
    if (localStorage.cancel) throw new DOMException('Canceled', 'AbortError');
    delete localStorage.denied;
    return (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });
  };
  const directories = FileSystemDirectoryHandle.prototype;
  const query = directories.queryPermission;
  directories.queryPermission = async function (options) {
    if (this.name !== folder) return query.call(this, options);
    return localStorage.denied ? 'prompt' : 'granted';
  };
  const request = directories.requestPermission;
  directories.requestPermission = async function (options) {
    if (this.name !== folder) return request.call(this, options);
    localStorage.prompted = 'yes';
    return 'denied';
  };
  const files = FileSystemFileHandle.prototype;
  const create = files.createWritable;
  files.createWritable = async function (...args) {
    const stream = await create.apply(this, args);
    if (this.name.startsWith('rezics-vault-') && localStorage.full) {
      stream.close = async () => {
        throw new DOMException('Full', 'QuotaExceededError');
      };
    }
    if (this.name === 'rezics-vault.json' && localStorage.corrupt) {
      // A provider reports success but changes a byte without changing file size.
      const close = stream.close.bind(stream);
      stream.close = async () => {
        await stream.write({ type: 'write', position: 0, data: 'X' });
        await close();
      };
    }
    return stream;
  };
}

async function copies(page) {
  return page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Private backups');
    const result = [];
    for await (const file of folder.values()) result.push([file.name, await (await file.getFile()).text()]);
    return result.sort(([a], [b]) => a.localeCompare(b));
  });
}

await fixture(async ({ browser, url }) => {
  const page = await browser.newPage();
  await page.addInitScript(picker);
  const start = Date.UTC(2026, 10, 12, 9);
  await page.clock.setFixedTime(start);
  await page.goto(url);
  await onboard(page);
  await save(page, title);
  await click(page, 'Settings');
  await selectChoice(choiceField(page, 'Backup interval'), 'Hourly');
  await click(page, 'Choose folder and enable');
  await page.getByText(/^Last automatic backup/).waitFor();
  const first = await copies(page);
  assert.equal(first.length, 1);
  assert.ok(![title, secret, pass].some((value) => first[0][1].includes(value)));

  // An explicit save uses its own picker, checks the actual bytes and can retry
  // the same destination without changing the scheduled folder.
  await page.evaluate(() => (localStorage.corrupt = 'yes'));
  await click(page, 'Export backup');
  await page.getByRole('alert').filter({ hasText: 'Incomplete backup' }).waitFor();
  await page.evaluate(() => delete localStorage.corrupt);
  await click(page, 'Export backup');
  await button(page, 'Export backup').and(page.locator(':enabled')).waitFor();
  const manual = await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('rezics-vault.json');
    return (await handle.getFile()).text();
  });
  assert.deepEqual(JSON.parse(manual), JSON.parse(first[0][1]));
  assert.deepEqual(await copies(page), first);

  // Canceling a change must leave the original destination scheduled.
  await page.evaluate(() => (localStorage.cancel = 'yes'));
  await click(page, 'Change folder');
  await click(page, 'Settings');
  await save(page, 'Unpublished update');
  await click(page, 'Lock');
  await page.evaluate(() => {
    delete localStorage.cancel;
    localStorage.denied = 'yes';
  });
  await page.clock.setFixedTime(start + 3_600_000);
  await page.reload();
  await button(page, 'Unlock').waitFor();
  assert.deepEqual(await copies(page), first);
  await unlock(page);
  await click(page, 'Review automatic backups');
  await button(page, 'Choose folder again').waitFor();
  assert.deepEqual(await page.evaluate(() => [localStorage.picks, localStorage.getItem('prompted')]), ['2', null]);
  assert.deepEqual(await copies(page), first);
  await click(page, 'Choose folder again');
  await page.getByText(/^Next backup/).waitFor();
  const authorized = await copies(page);
  assert.equal(authorized.length, 2);
  assert.deepEqual(authorized[0], first[0]);

  // Fail the actual commit, then close Vault before the retry. Catch up once on the next unlock.
  await page.evaluate(() => (localStorage.full = 'yes'));
  await click(page, 'Back up now');
  await page.getByText(/^Could not save the backup/).waitFor();
  assert.deepEqual(await copies(page), authorized);
  await click(page, 'Lock');
  await page.evaluate(() => delete localStorage.full);
  await page.clock.setFixedTime(start + 4 * 3_600_000);
  await page.reload();
  await unlock(page);
  await click(page, 'Settings');
  await page.getByText(/^Next backup/).waitFor();
  const final = await copies(page);
  assert.deepEqual(final.slice(0, 2), authorized);
  assert.equal(final.length, 3);
  assert.equal(await page.evaluate(() => localStorage.picks), '3');
  await click(page, 'Turn off automatic backups');
  await button(page, 'Choose folder and enable').waitFor();
  await click(page, 'Lock');
  await page.clock.setFixedTime(start + 6 * 3_600_000);
  await unlock(page);
  await click(page, 'Settings');
  await button(page, 'Choose folder and enable').waitFor();
  assert.deepEqual(await copies(page), final);

  // The scheduled artifact alone recovers unsynced work in a new installation.
  const copy = await browser.newPage();
  await copy.goto(url);
  await click(copy, 'Import backup');
  const [name, data] = final.at(-1);
  await copy
    .locator('input[type=file]')
    .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(data) });
  await field(copy, 'Master password').fill(pass);
  await click(copy, 'Import backup');
  await copy.getByRole('button', { name: /Unpublished update/ }).waitFor();
  await restored(copy);
  console.info('Passed · scheduled backups recovered after loss of permission and interrupted commit');
});
