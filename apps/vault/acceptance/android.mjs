import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { _android } from 'playwright';
import { account, button, click, dialog, field, onboard, pair, save, shown, title, unlock } from './actors.mjs';
import { fixture } from './fixture.mjs';

// Only use a disposable emulator and a fresh debug installation. Leave all other
// installations, port mappings and profiles alone.
const serial = process.env.VAULT_ANDROID_SERIAL;
assert.match(serial ?? '', /^emulator-[0-9]+$/);
const port = Number(process.env.ANDROID_ADB_SERVER_PORT || 5037);
const pkg = 'app.rezics.vault';
const adb = (...args) =>
  execFileSync('adb', ['-P', String(port), '-s', serial, ...args], { encoding: 'utf8', timeout: 30000 }).trim();
assert.equal(adb('shell', 'getprop', 'ro.kernel.qemu'), '1');
const launch = () => adb('shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity');
const row = (page, name) => page.getByRole('button', { name: new RegExp(name) });

await fixture(
  async (ctx) => {
    const web = await ctx.browser.newPage();
    await web.goto(ctx.url);
    await onboard(web);
    await save(web, title);
    await click(web, 'Settings');
    await pair(web, ctx, account);
    await shown(web, 'Synced');
    await click(web, 'Settings');

    const socket = 'tcp:' + new URL(ctx.sync).port;
    let linked = false;
    const link = () => {
      adb('reverse', '--no-rebind', socket, socket);
      linked = true;
    };
    const unlink = () => {
      if (linked) adb('reverse', '--remove', socket);
      linked = false;
    };
    const devices = await _android.devices({ port, omitDriverInstall: true });
    try {
      link();
      const device = devices.find((d) => d.serial() === serial);
      assert.ok(device);
      const open = async () => {
        launch();
        // A process closes before Android's WebView inventory drops its stale entry.
        const pid = adb('shell', 'pidof', pkg);
        assert.match(pid, /^\d+$/);
        const view = await device.webView({ socketName: 'webview_devtools_remote_' + pid }, { timeout: 24000 });
        const page = await view.page();
        page.setDefaultTimeout(18000);
        return page;
      };
      const phone = await open();
      await field(phone, 'New master password').waitFor();
      await pair(phone, ctx, account);
      await unlock(phone);
      await row(phone, title).click();
      await shown(phone, 'Synced');
      console.info('Passed · Android paired with the web profile and opened its first credential');

      await click(phone, 'Edit');
      await field(dialog(phone), 'Title').fill('Android draft');
      await click(dialog(phone), 'Show secret');
      await phone.evaluate(() => {
        window.hostEvents = [];
        window.addEventListener('vault:suspend', () => {
          window.hostEvents.push('vault:suspend');
          window.coveredOnPause = getComputedStyle(document.body).opacity === '0';
        });
        window.addEventListener('vault:resume', () => window.hostEvents.push('vault:resume'));
      });
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      try {
        await save(web, 'While away');
        await shown(web, 'Synced');
      } finally {
        launch();
      }
      await phone.waitForFunction(() => window.hostEvents.includes('vault:resume'));
      const events = await phone.evaluate(() => window.hostEvents);
      assert.ok(events.includes('vault:suspend') && events.indexOf('vault:suspend') < events.indexOf('vault:resume'));
      assert.ok(await phone.evaluate(() => window.coveredOnPause));
      await button(dialog(phone), 'Show secret').waitFor();
      assert.equal(await field(dialog(phone), 'Secret').getAttribute('type'), 'password');
      assert.equal(await field(dialog(phone), 'Title').inputValue(), 'Android draft');
      await click(dialog(phone), 'Save');
      await row(web, 'Android draft').waitFor();
      await shown(phone, 'Synced');
      await shown(web, 'Synced');
      console.info('Passed · native pause and resume remasked the editor and the web peer received the draft');

      const closed = once(phone, 'close', { signal: AbortSignal.timeout(20000) });
      adb('shell', 'am', 'force-stop', pkg);
      await closed;
      unlink();
      await save(web, 'While stopped');
      await shown(web, 'Synced');
      const restarted = await open();
      await unlock(restarted);
      await row(restarted, 'Android draft').waitFor();
      await row(restarted, 'While away').waitFor();
      await shown(restarted, 'Offline');
      assert.equal(await row(restarted, 'While stopped').count(), 0);
      link();
      const start = performance.now();
      await row(restarted, 'While stopped').waitFor();
      const elapsed = Math.round(performance.now() - start);
      await shown(restarted, 'Synced');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '2');
      assert.equal(ctx.sql('SELECT count(*),count(DISTINCT device) FROM vault_commits'), '5|2');
      await click(restarted, 'Lock');
      await field(restarted, 'Master password').waitFor();
      console.info(
        'Passed · Android restarted locked, opened offline and caught up after reconnect in ' + elapsed + ' ms',
      );
    } finally {
      unlink();
      await Promise.all(devices.map((d) => d.close()));
    }
  },
  undefined,
  ['http://tauri.localhost'],
);
