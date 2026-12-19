import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { account, click, onboard, pair, pass, save, shown, title, unlock, restored } from './actors.mjs';
import { fixture } from './fixture.mjs';

await fixture(
  async (ctx) => {
    const { browser, sync, url, sql } = ctx;
    const page = await browser.newPage();
    await page.goto(url);
    await onboard(page);
    await save(page, title);
    await click(page, 'Settings');
    await pair(page, ctx, account);
    await shown(page, 'Synced');
    await click(page, 'Settings');

    const native = spawn('sh', ['acceptance/desktop.sh', '--pair'], {
      cwd: new URL('..', import.meta.url),
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const exited = once(native, 'exit');
    const next = randomBytes(18).toString('hex');
    native.stdin.write(JSON.stringify({ sync, password: pass, next }) + '\n');
    let approved = false;
    let replied = false;
    let offline = false;
    let resumed = false;
    try {
      for await (const line of createInterface({ input: native.stdout })) {
        // Some xvfb-run versions combine stderr with stdout. Never print a pairing code.
        const frame = line.match(/File ".*desktop\.py", line (\d+), in (\w+)/);
        const type = line.match(/^([A-Za-z.]+Error):/);
        if (frame) console.warn('Desktop driver', frame[2], frame[1]);
        if (type) console.warn('Desktop driver', type[1]);
        if (/^RuntimeError: (?:Missing control|Could not activate|Could not focus)/.test(line)) throw Error(line);
        if (/^[A-F0-9]{12}$/.test(line)) {
          assert.ok(!approved);
          await ctx.approve(account, line);
          approved = true;
        } else if (line === 'Native item saved') {
          assert.ok(approved && !replied);
          await page.getByRole('button', { name: /nativecopy/ }).waitFor({ timeout: 15000 });
          await save(page, 'webreply');
          replied = true;
        } else if (line === 'Ready for offline restart') {
          assert.ok(replied && !offline);
          await page.getByRole('button', { name: /nativeupdate/ }).waitFor({ timeout: 15000 });
          await ctx.stopService();
          offline = true;
          native.stdin.write('offline\n');
        } else if (line === 'Queue reopened') {
          assert.ok(offline && !resumed);
          assert.equal(sql('SELECT count(*) FROM vault_commits'), '5');
          await ctx.startService();
          resumed = true;
          native.stdin.write('online\n');
        }
      }
    } finally {
      native.stdin.end();
      await exited;
    }
    assert.equal(native.exitCode, 0);
    assert.ok(resumed);
    await click(page, 'Sync now');
    for (const name of [/firstoffline/, /secondoffline/])
      await page.getByRole('button', { name }).waitFor({ timeout: 15000 });
    await page.context().setOffline(true);
    await click(page, 'Lock');
    await unlock(page, next);
    await restored(page);
    assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
    assert.equal(sql('SELECT count(*) FROM vault_commits'), '7');
    console.info(
      'Passed · Linux and web exchanged edits, the desktop queue survived an offline restart and web unlocked offline with the new password',
    );
  },
  undefined,
  ['tauri://localhost'],
);
