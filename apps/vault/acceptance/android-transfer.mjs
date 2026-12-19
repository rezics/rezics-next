import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  account,
  button,
  click,
  dialog,
  field,
  onboard,
  pair,
  pass,
  restored,
  rotatePassword,
  save,
  secret,
  shown,
  startPasswordRefresh,
  title,
  unlock,
} from './actors.mjs';
import { withPhones } from './android-host.mjs';
import { fixture } from './fixture.mjs';

const name = 'rezics-vault.json';
const path = '/sdcard/Download/' + name;
const serials = [process.env.VAULT_ANDROID_SERIAL, process.env.VAULT_ANDROID_PEER];

// The picker runs in a separate Android process. Inspect its bounds only while
// DocumentsUI is foregrounded and never log a UI dump or a document's contents.
async function choose({ adb }, match) {
  const tree = '/data/local/tmp/vault-picker-' + randomUUID() + '.xml';
  for (let attempt = 0; attempt < 6; attempt++) {
    await delay(500);
    const focus = adb('shell', 'dumpsys', 'window')
      .split('\n')
      .find((line) => line.includes('mCurrentFocus='));
    if (!focus?.includes('com.android.documentsui/')) continue;
    let xml;
    try {
      adb('shell', 'uiautomator', 'dump', tree);
      xml = adb('exec-out', 'cat', tree);
    } finally {
      adb('shell', 'rm', '-f', tree);
    }
    const node = (xml.match(/<node [^>]*>/g) ?? []).find((n) => match.test(n) && n.includes('enabled="true"'));
    if (!node) continue;
    const [, x, y, u, v] = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).map(Number);
    adb('shell', 'input', 'tap', String(Math.trunc((x + u) / 2)), String(Math.trunc((y + v) / 2)));
    return;
  }
  throw Error('Could not select the test document in Android DocumentsUI.');
}

await fixture(
  async (ctx) =>
    withPhones(ctx, serials, async (first, second) => {
      for (const phone of [first, second]) phone.adb('shell', 'test', '!', '-e', path);
      const source = await first.open();
      const target = await second.open();
      await field(target, 'New master password').waitFor();
      await onboard(source);
      await save(source, 'Original title');
      await save(source, title, 'Edit');
      first.link();
      await click(source, 'Settings');
      await pair(source, ctx, account);
      await shown(source, 'Synced');
      await click(source, 'Export backup');
      await choose(first, /text="save"/i);
      await source.waitForFunction(() => !document.documentElement.hasAttribute('data-vault-covered'));
      await source.waitForFunction(() =>
        [...document.querySelectorAll('button')].some(
          (button) => button.textContent.includes('Export backup') && !button.disabled,
        ),
      );
      const copy = join(ctx.workspace, name);
      first.adb('pull', path, copy);
      const archive = readFileSync(copy, 'utf8');
      assert.ok(archive.length > 500 && ![secret, title, pass].some((value) => archive.includes(value)));
      second.adb('push', copy, path);
      second.adb(
        'shell',
        'am',
        'broadcast',
        '-a',
        'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
        '-d',
        'file://' + path,
      );
      await click(target, 'Import backup');
      await target.locator('input[type=file]').click();
      await choose(second, /text="rezics-vault(\.json)?"/);
      await target.waitForFunction(() => document.querySelector('input[type=file]')?.files?.length === 1);
      await field(target, 'Master password').fill(pass);
      await click(target, 'Import backup');
      await restored(target);
      await target.getByRole('combobox', { name: 'View' }).selectOption('history');
      const commits = target.locator('select').filter({ has: target.locator('option', { hasText: '#3 ·' }) });
      await commits.waitFor();
      assert.equal(await commits.locator('option').count(), 3);
      await second.stop(target);
      const phone = await second.open();
      await unlock(phone);
      await restored(phone);
      await click(phone, 'Settings');
      await button(phone, 'Connect to a server').waitFor();
      console.info(
        'Passed · a fresh Android installation restored three commits offline and retained them after restart',
      );

      await click(source, 'Settings');
      await save(source, 'After export');
      await click(source, 'Back to items');
      await shown(source, 'Synced');
      second.link();
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '1');
      await pair(phone, ctx, account);
      await shown(phone, 'Synced');
      await click(phone, 'Settings');
      await phone.getByRole('button', { name: /After export/ }).waitFor();
      const delivery = [];
      for (let i = 0; i < 6; i++) {
        const [writer, reader] = i % 2 === 0 ? [phone, source] : [source, phone];
        await click(writer, 'New item');
        const label = 'Handset update ' + (i + 1);
        await field(dialog(writer), 'Title').fill(label);
        await field(dialog(writer), 'Secret').fill(secret);
        const start = performance.now();
        await click(dialog(writer), 'Save');
        await reader.getByRole('button', { name: new RegExp(label) }).waitFor();
        delivery.push(Math.round(performance.now() - start));
        await shown(writer, 'Synced');
        await click(writer, 'Back to items');
      }
      assert.equal(ctx.sql('SELECT count(DISTINCT device) FROM vault_commits'), '2');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '10');
      console.info(
        'Passed · fresh approval, no duplicate commits, alternating Android saves delivered in ms',
        delivery,
      );

      // A phone being replaced may have missed the new password while it was
      // switched off. Preserve its last unpublished edit through a cold approval.
      await first.stop(source);
      first.unlink();
      const isolated = await first.open();
      await unlock(isolated);
      await shown(isolated, 'Offline');
      await save(isolated, 'Last offline change');
      await first.stop(isolated);
      const next = randomBytes(24).toString('hex');
      await rotatePassword(phone, pass, next, true);
      assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '10');
      first.link();
      const old = await first.open();
      const code = await startPasswordRefresh(old, ctx);
      first.adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      try {
        await old.waitForFunction(() => document.documentElement.hasAttribute('data-vault-covered'));
        await ctx.approve(account, code);
      } finally {
        first.launch();
      }
      await unlock(old, next);
      await phone.getByRole('button', { name: /Last offline change/ }).waitFor();
      await shown(old, 'Synced');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '2');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '11');
      console.info(
        'Passed · approval while Android was in the background preserved the original device and its queued edit',
      );

      await click(old, 'Settings');
      await click(phone, 'Settings');
      await click(phone, 'Revoke');
      await click(dialog(phone), 'Revoke');
      await button(old, 'Connect to a server').waitFor();
      await click(phone, 'Settings');
      await save(phone, 'After revocation');
      await shown(phone, 'Synced');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices WHERE revoked'), '1');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '12');
      console.info('Passed · revoking the first Android installation left the replacement connected');
    }),
  undefined,
  ['http://tauri.localhost'],
);
