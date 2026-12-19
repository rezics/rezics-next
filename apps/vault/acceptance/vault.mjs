import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './fixture.mjs';

const pass = randomBytes(24).toString('hex');
const secret = randomBytes(24).toString('hex');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();
const field = (page, name) => page.getByLabel(name, { exact: true });
const shown = (page, text) => page.getByText(text, { exact: true }).first().waitFor();
const dialog = (page) => page.getByRole('dialog');
const title = 'Synthetic login';
const account = 'vault-fixture@example.invalid';

async function onboard(page) {
  await field(page, 'New master password').fill(pass);
  await field(page, 'Repeat master password').fill(pass);
  await click(page, 'Create a local profile');
  await button(page, 'I saved the code').waitFor();
  const recovery = await page.locator('.font-mono').first().innerText();
  assert.ok(recovery.startsWith('RV1-'));
  await click(page, 'I saved the code');
  await click(page.locator('main'), 'Create vault');
  await field(page, 'Vault name').fill('Synthetic vault');
  await click(dialog(page), 'Create vault');
  await button(page, 'I saved the code').waitFor();
  const code = await page.locator('.font-mono').first().innerText();
  assert.ok(code.length >= 43);
  await click(page, 'I saved the code');
  await button(page, 'New item').waitFor();
  return { destroy: code, recovery };
}
async function unlock(page, password = pass) {
  await field(page, 'Master password').fill(password);
  await click(page, 'Unlock');
  await button(page, 'Lock').waitFor();
}
async function save(page, newTitle, mode = 'New item') {
  await click(page, mode);
  await field(dialog(page), 'Title').fill(newTitle);
  await field(dialog(page), 'Secret').fill(secret);
  await click(dialog(page), 'Save');
  await page.getByRole('heading', { name: newTitle, exact: true }).waitFor();
}
async function pair(page, ctx, owner) {
  await click(page, 'Connect to a server');
  await field(page, 'Vault server URL').fill(ctx.sync);
  await click(page, 'Continue');
  await button(page, 'Continue in browser').waitFor();
  const code = await page.locator('.tracking-widest').innerText();
  await ctx.approve(owner, code);
}
async function restored(page) {
  await page.getByRole('button', { name: /Synthetic login/ }).click();
  await click(page, 'Reveal Secret');
  assert.ok(await page.getByText(secret, { exact: true }).isVisible());
  await click(page, 'Hide Secret');
}
await fixture(async (ctx) => {
  const { browser, url, workspace, sql } = ctx;
  const leaks = [];
  const errors = [];
  async function device() {
    const page = await browser.newPage({ timezoneId: 'UTC' });
    page.setDefaultTimeout(9000);
    page.on('pageerror', (error) => errors.push(error.name));
    page.on('request', (request) => {
      if (!request.url().startsWith(ctx.sync)) return;
      if ([secret, pass, title].some((v) => request.postData()?.includes(v))) leaks.push(request.method());
    });

    await page.goto(url);
    await page.evaluate(async () => {
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(() => reject(Error('Offline installation did not finish.')), 10000)),
      ]);
    });
    return page;
  }
  const a = await device();
  await a.context().setOffline(true);
  const { destroy, recovery } = await onboard(a);
  await save(a, title);
  await click(a, 'Lock');
  await a.reload();
  await unlock(a);
  await restored(a);
  await click(a, 'Settings');
  const downloading = a.waitForEvent('download');
  await click(a, 'Export backup');
  const file = join(workspace, 'archive.json');
  await (await downloading).saveAs(file);
  const archive = readFileSync(file, 'utf8');
  assert.ok(![title, secret, pass, destroy, recovery].some((value) => archive.includes(value)));
  const copy = await device();
  await copy.context().setOffline(true);
  await click(copy, 'Import backup');
  await copy.locator('input[type=file]').setInputFiles(file);
  await copy.getByRole('checkbox').click();
  await field(copy, 'Recovery code').fill(recovery);
  await click(copy, 'Import backup');
  await restored(copy);
  // RFC 6238 Appendix B, SHA-1 at 59 seconds. Exercise the narrow navigation path.
  await copy.setViewportSize({ width: 390, height: 844 });
  await copy.clock.setFixedTime(new Date(59000));
  await copy.getByRole('combobox', { name: 'View', exact: true }).selectOption('totp');
  await click(copy, 'New item');
  await field(dialog(copy), 'Title').fill('Synthetic authenticator');
  await field(dialog(copy), 'Base32 setup key').fill('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  await dialog(copy)
    .locator('select')
    .filter({ has: copy.locator('option', { hasText: /^8$/ }) })
    .selectOption('8');
  await click(dialog(copy), 'Save');
  await shown(copy, '94287082');
  assert.ok(await copy.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await copy.context().close();
  console.info('Passed · narrow layout and known authenticator value');
  console.info('Passed · offline create, lock, reload, unlock, encrypted export and import');
  await a.context().setOffline(false);
  await pair(a, ctx, account);
  await shown(a, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '2');
  await click(a, 'Settings');
  const b = await device();
  await pair(b, ctx, account);
  await unlock(b);
  await restored(b);
  await shown(b, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
  console.info('Passed · account pairing and second device catch-up');
  // Both devices start with the same version. One edits offline while the other trashes it.
  await b.context().setOffline(true);
  await save(b, 'Offline revision', 'Edit');
  await b.reload();
  await unlock(b);
  await b.getByRole('button', { name: /Offline revision/ }).waitFor();
  await restored(a);
  await click(a, 'Move to trash');
  await button(a, 'Restore from trash').waitFor();
  await shown(a, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '3');
  await b.context().setOffline(false);
  await b.getByRole('button', { name: /Conflicts.*1/ }).waitFor();
  await a.getByRole('button', { name: /Conflicts.*1/ }).waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_revisions WHERE is_head AND vault<>item'), '2');
  const edited = a
    .locator('section')
    .filter({ has: a.getByRole('heading', { name: 'Offline revision', exact: true }) })
    .last();
  await click(edited, 'Review and merge');
  await field(dialog(a), 'Title').fill('Resolved');
  await click(dialog(a), 'Save merged version');
  await b.getByRole('button', { name: /Resolved/ }).waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_revisions WHERE is_head AND cardinality(parents)=2'), '1');
  console.info('Passed · reboot during offline edit, concurrent deletion, automatic convergence and merge');
  // Drop only the HTTP acknowledgement. Keep the accepted batch on the real database.
  let dropped = false;
  await a.route('**/commits', async (route) => {
    if (dropped || route.request().method() !== 'POST') return route.continue();
    const accepted = await route.fetch();
    if (!accepted.ok()) return route.fulfill({ response: accepted });
    dropped = true;
    await route.abort();
  });
  await save(a, 'After acknowledgement loss', 'Edit');
  await b.getByRole('button', { name: /After acknowledgement loss/ }).waitFor();
  await shown(a, 'Synced');
  assert.ok(dropped);
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '6');
  await a.unroute('**/commits');
  console.info('Passed · lost acknowledgement reconciled with exactly one new commit');
  await click(a, 'History');
  const selector = a.locator('select').filter({ has: a.locator('option', { hasText: '#2 ·' }) });
  const ancient = await selector.locator('option').filter({ hasText: '#2 ·' }).getAttribute('value');
  const instant = sql(
    `SELECT to_char(recorded AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS') FROM vault_commits WHERE seq=2`,
  );
  await field(a, 'At or before local time').fill(instant);
  assert.equal(await selector.inputValue(), ancient);
  await click(a, 'Compare versions');
  await a.getByRole('heading', { name: title, exact: true }).waitFor();
  await click(a, 'Restore whole vault');
  await click(dialog(a), 'Restore whole vault');
  await shown(a, 'Restored as a new commit.');
  await b.getByRole('button', { name: /Synthetic login/ }).waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '7');
  assert.equal(sql('SELECT count(*) FROM vault_revisions WHERE restored_from IS NOT NULL'), '1');
  console.info('Passed · time travel, restore as a new commit, delivery to peer');
  const c = await device();
  // Disable hints for this recipient until an explicit sync discovers the grant.
  const hints = Promise.withResolvers();
  await c.route('**/v1/events', async (route) => {
    await hints.promise;
    await route.continue();
  });
  await field(c, 'New master password').fill(pass);
  await field(c, 'Repeat master password').fill(pass);
  await click(c, 'Create a local profile');
  await click(c, 'I saved the code');
  await click(c, 'Settings');
  const recipient = 'member@example.invalid';
  await pair(c, ctx, recipient);
  await shown(c, 'Synced');
  const id = sql("SELECT id FROM vault_profiles WHERE account='member@example.invalid'");
  assert.ok(id);
  await click(c, 'Settings');
  await click(a, 'Access and activity');
  await field(a, 'Recipient profile ID').fill(id);
  await a
    .locator('select')
    .filter({ has: a.locator('option', { hasText: 'Entire vault' }) })
    .selectOption({ label: title });
  await click(a, 'Review access');
  await dialog(a).getByRole('checkbox').click();
  await click(dialog(a), 'Grant access');
  await dialog(a).waitFor({ state: 'hidden' });
  assert.equal(await c.getByRole('button', { name: /Synthetic login/ }).count(), 0);
  await click(c, 'Sync now');
  await restored(c);
  hints.resolve();
  console.info('Passed · manual catch-up while streaming hints are unavailable');
  assert.equal(await button(c, 'Edit').count(), 0);
  await click(c, 'History');
  const history = c.locator('select').filter({ has: c.locator('option', { hasText: '#7 ·' }) });
  await history.waitFor();
  assert.equal(await history.locator('option').count(), 1);
  await click(c, 'All items');
  await click(b, 'Lock');
  await click(a, 'All items');
  await restored(a);
  const receipt = b.waitForResponse((r) => r.url().includes('/changes?after=7&') && r.ok());
  await save(a, 'New shared version', 'Edit');
  await receipt;
  await button(b, 'Unlock').waitFor();
  await c.getByRole('button', { name: /New shared version/ }).waitFor();
  await b.context().setOffline(true);
  await unlock(b);
  await b.getByRole('button', { name: /New shared version/ }).waitFor();
  await b.context().setOffline(false);
  console.info('Passed · current-only read access, future delivery and locked receipt');
  const stored = sql(
    'SELECT row_to_json(r)::text FROM vault_revisions r UNION ALL SELECT row_to_json(p)::text FROM vault_profiles p',
  );
  assert.ok(stored.length > 100);
  assert.ok(![title, 'New shared version', pass, secret, destroy].some((marker) => stored.includes(marker)));
  const snapshot = ctx.backup();
  await click(a, 'Access and activity');
  await click(a, 'Revoke');
  await click(dialog(a), 'Revoke');
  await shown(c, 'Create your first vault');
  await shown(c, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_grants'), '1');
  console.info('Passed · removing access removes the replica without signing out');
  await click(a, 'All items');
  await a.getByRole('button', { name: /New shared version/ }).click();
  await a.locator('article summary').filter({ hasText: 'Trash' }).click();
  await click(a, 'Destroy item and its history');
  await field(dialog(a), 'Destruction code').fill(pass);
  await dialog(a).getByRole('checkbox').click();
  await click(dialog(a), 'Destroy permanently');
  await dialog(a).getByRole('alert').waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_erasures'), '0');
  assert.equal(sql('SELECT count(*) FROM vault_revisions WHERE is_head AND vault<>item'), '1');
  await field(dialog(a), 'Destruction code').fill(destroy);
  await click(dialog(a), 'Destroy permanently');
  await shown(a, 'No items yet');
  await shown(b, 'No items yet');
  const remaining = 'SELECT count(*) FROM vault_revisions WHERE ciphertext IS NOT NULL AND vault<>item';
  assert.equal(sql(remaining), '0');
  assert.equal(sql('SELECT count(*) FROM vault_erasures'), '1');
  await click(b, 'Settings');
  await click(a, 'Settings');
  await click(b.getByText('This device', { exact: true }).locator('xpath=../..'), 'Name device');
  const name = 'Travelling laptop';
  await field(dialog(b), 'Device name').fill(name);
  await click(dialog(b), 'Save');
  await shown(a, name);
  assert.equal(
    sql("SELECT count(*) FROM vault_devices WHERE label IS NOT NULL AND label::text NOT LIKE '%Travelling laptop%'"),
    '1',
  );
  await click(a, 'Revoke');
  await dialog(a)
    .getByText(/Travelling laptop/)
    .waitFor();
  await click(dialog(a), 'Revoke');
  await button(b, 'Connect to a server').waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_devices WHERE revoked'), '1');
  await pair(b, ctx, account);
  await shown(b, 'Synced');
  const priorDevice = b.getByText(name, { exact: true }).locator('xpath=../..');
  await priorDevice.waitFor();
  assert.ok((await priorDevice.innerText()).includes('Revoked'));
  assert.equal(await button(priorDevice, 'Revoke').count(), 0);
  assert.equal(sql('SELECT count(*) FROM vault_devices WHERE revoked'), '1');
  assert.equal(sql('SELECT count(*) FROM vault_devices WHERE NOT revoked'), '3');
  console.info('Passed · independent destruction, private labels, device revocation and fresh approval');
  for (const page of [a, b, c]) await page.context().close();
  await ctx.recover(snapshot);
  assert.equal(sql(remaining), '0');
  assert.equal(sql('SELECT count(*) FROM vault_erasures'), '1');
  assert.equal(sql('SELECT count(*) FROM vault_grants'), '1');
  assert.equal(sql('SELECT count(*) FROM vault_sessions'), '0');
  assert.equal(sql('SELECT count(*) FROM vault_boxes WHERE box IS NOT NULL'), '1');
  console.info('Passed · pre-erasure database backup, independent replay, grant and session reset');
  assert.equal(leaks.length, 0);
  assert.deepEqual(errors, []);
});
