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
    try {
      for await (const line of createInterface({ input: native.stdout })) {
        if (!/^[A-F0-9]{12}$/.test(line)) continue;
        assert.ok(!approved);
        await ctx.approve(account, line);
        approved = true;
      }
    } finally {
      const [status] = await exited;
      assert.equal(status, 0);
    }
    assert.ok(approved);
    await page.getByRole('button', { name: /nativecopy/ }).waitFor();
    assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
    assert.equal(sql('SELECT count(*) FROM vault_commits'), '3');
    console.info('Passed · web to Linux Tauri, native edit back to the web, desktop restart');
  },
  undefined,
  ['tauri://localhost'],
);
