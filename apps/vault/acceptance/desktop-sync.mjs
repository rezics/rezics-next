import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { account, click, onboard, pair, pass, save, shown, title } from './actors.mjs';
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
    native.stdin.end(JSON.stringify({ sync, password: pass }) + '\n');
    let approved = false;
    let replied = false;
    try {
      for await (const line of createInterface({ input: native.stdout })) {
        // Some xvfb-run versions combine stderr with stdout. Never print a pairing code.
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
        }
      }
    } finally {
      await exited;
    }
    assert.equal(native.exitCode, 0);
    assert.ok(replied);
    assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
    assert.equal(sql('SELECT count(*) FROM vault_commits'), '4');
    console.info('Passed · web to Linux Tauri, native edit back to the web, desktop restart');
  },
  undefined,
  ['tauri://localhost'],
);
