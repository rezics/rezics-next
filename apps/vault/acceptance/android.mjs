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
const api = Number(adb('shell', 'getprop', 'ro.build.version.sdk'));
const flags = adb('shell', 'dumpsys', 'package', pkg)
  .match(/^\s*flags=\[([^\]]+)\]/m)?.[1]
  ?.split(/\s+/);
assert.ok(flags?.includes('DEBUGGABLE'), 'Install the debug APK in the disposable emulator.');
assert.ok(!flags.includes('ALLOW_BACKUP'), 'A system backup could copy the paired device identity.');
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
      const stop = async (page) => {
        const closed = once(page, 'close', { signal: AbortSignal.timeout(20000) });
        adb('shell', 'am', 'force-stop', pkg);
        await closed;
      };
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
        await row(web, title).click();
        await save(web, 'Desktop revision', 'Edit');
        await save(web, 'While away');
        await shown(web, 'Synced');
        // Android 15's reference emulator reports the actual task snapshot that
        // Overview retained. Checking the DOM cover alone misses early capture.
        if (api === 35) {
          const snapshot = adb('shell', 'dumpsys', 'window')
            .split('\n')
            .find(
              (line) => line.includes('snapshot=TaskSnapshot{') && line.includes('mTopActivityComponent=' + pkg + '/'),
            );
          assert.ok(snapshot?.includes('mIsRealSnapshot=false'), 'Overview must use a placeholder for the editor.');
          console.info('Passed · Android Overview retained a placeholder while the editor was suspended');
        }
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
      const review = dialog(phone);
      await review.getByRole('heading', { name: 'Desktop revision', exact: true }).waitFor();
      await button(review, 'Reveal Secret').waitFor();
      assert.ok(await button(review, 'Save draft').isDisabled());
      await review
        .getByRole('combobox', { name: 'How to save your draft' })
        .selectOption({ label: 'Merge all current versions' });
      await click(review, 'Save draft');
      await row(web, 'Android draft').waitFor();
      await shown(phone, 'Synced');
      await shown(web, 'Synced');
      assert.equal(
        ctx.sql(
          'SELECT count(*) FROM vault_revisions draft JOIN vault_revisions other ON draft.parents=ARRAY[other.id] AND draft.item=other.item WHERE draft.seq=5 AND other.seq=3',
        ),
        '1',
      );
      console.info('Passed · Android remasked and retained the open draft, then merged the reviewed web revision');

      await stop(phone);
      unlink();
      await save(web, 'While stopped');
      await shown(web, 'Synced');
      const restarted = await open();
      await unlock(restarted);
      await row(restarted, 'Android draft').waitFor();
      await row(restarted, 'While away').waitFor();
      await shown(restarted, 'Offline');
      assert.equal(await row(restarted, 'While stopped').count(), 0);
      await row(restarted, 'Android draft').click();
      for (let i = 1; i <= 3; i++) await save(restarted, 'Phone edit ' + i, 'Edit');
      await stop(restarted);
      const queued = await open();
      await unlock(queued);
      await row(queued, 'Phone edit 3').waitFor();
      await shown(queued, 'Offline');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '6');
      const uploads = [];
      queued.on('response', (response) => {
        if (response.ok() && response.request().method() === 'POST' && /\/(commits|push)$/.test(response.url()))
          uploads.push(response.request().postDataJSON().batches?.length ?? 1);
      });
      link();
      const start = performance.now();
      await row(queued, 'While stopped').waitFor();
      await row(web, 'Phone edit 3').waitFor();
      const elapsed = Math.round(performance.now() - start);
      await shown(queued, 'Synced');
      assert.deepEqual(uploads, [3]);
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '2');
      assert.equal(
        ctx.sql('SELECT count(*),count(DISTINCT device),count(DISTINCT recorded) FROM vault_commits'),
        '9|2|9',
      );
      await click(queued, 'Lock');
      await field(queued, 'Master password').waitFor();
      console.info(
        'Passed · Android reopened offline twice, sent three edits in one upload and caught up both ways in ' +
          elapsed +
          ' ms',
      );
    } finally {
      unlink();
      await Promise.all(devices.map((d) => d.close()));
    }
  },
  undefined,
  ['http://tauri.localhost'],
);
