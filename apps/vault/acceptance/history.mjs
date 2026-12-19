import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { account, button, click, dialog, field, onboard, pair, pass, save, shown, unlock } from './actors.mjs';

async function interrupt(page) {
  const requests = [];
  const cut = Promise.withResolvers();
  let fail = true;
  await page.route(/\/changes\?/, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const after = Number(params.get('after'));
    requests.push([Number(params.get('epoch')), after]);
    if (fail && after === 64) {
      await route.abort();
      cut.resolve();
    } else await route.continue();
  });
  return {
    requests,
    async wait() {
      await Promise.race([
        cut.promise,
        new Promise((_, reject) => setTimeout(() => reject(Error('No second history page.')), 15000).unref()),
      ]);
    },
    resume() {
      requests.length = 0;
      fail = false;
    },
  };
}

async function checkHistory(page, count) {
  await page.getByRole('button', { name: /Entry 66/ }).waitFor();
  await shown(page, 'Synced');
  await click(page, 'History');
  const commits = page.locator('select').filter({ has: page.locator('option', { hasText: '#66 ·' }) });
  await commits.waitFor();
  assert.equal(await commits.locator('option').count(), count);
  assert.equal(await commits.locator('option').filter({ hasText: '#64 ·' }).count(), count === 66 ? 1 : 0);
}

await fixture(async (ctx) => {
  const { browser, url, sql } = ctx;
  async function device() {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    return page;
  }
  const a = await device();
  await onboard(a);
  await save(a, 'Entry 2');
  for (let i = 3; i <= 66; i++) await save(a, 'Entry ' + i, 'Edit');
  await click(a, 'Settings');
  await pair(a, ctx, account);
  await shown(a, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '66');
  console.info('Ready · 66 encrypted commits from an offline client');

  const b = await device();
  const first = await interrupt(b);
  await pair(b, ctx, account);
  await unlock(b);
  await first.wait();
  await button(b, 'Resume sync').waitFor();
  assert.equal(await b.getByRole('button', { name: /Entry 64/ }).count(), 0);
  assert.deepEqual(first.requests.slice(0, 2), [
    [1, 0],
    [1, 64],
  ]);
  await b.reload();
  first.resume();
  await unlock(b);
  await checkHistory(b, 66);
  assert.deepEqual(first.requests, [[1, 64]]);
  await b.context().close();
  console.info('Passed · after reload only the missing page is requested and all 66 commits appear together');

  const c = await device();
  await field(c, 'New master password').fill(pass);
  await field(c, 'Repeat master password').fill(pass);
  await click(c, 'Create a local profile');
  await click(c, 'I saved the code');
  await click(c, 'Settings');
  await pair(c, ctx, 'member@example.invalid');
  await shown(c, 'Synced');
  const id = sql("SELECT id FROM vault_profiles WHERE account='member@example.invalid'");
  assert.ok(id);
  await click(c, 'Settings');
  await click(a, 'Access and activity');
  async function share(history) {
    await field(a, 'Recipient profile ID').fill(id);
    await a
      .locator('select')
      .filter({ has: a.locator('option', { hasText: 'Entire vault' }) })
      .selectOption('vault');
    if (history) await a.getByRole('checkbox', { name: 'Include earlier versions' }).click();
    await click(a, 'Review access');
    await dialog(a).getByRole('checkbox').click();
    await click(dialog(a), 'Grant access');
    await dialog(a).waitFor({ state: 'hidden' });
  }
  const shared = await interrupt(c);
  await share(true);
  await shared.wait();
  await c.context().setOffline(true);
  await c.reload();
  await unlock(c);
  assert.deepEqual(shared.requests.slice(0, 2), [
    [2, 0],
    [2, 64],
  ]);
  assert.equal(await c.getByRole('button', { name: /Entry 64/ }).count(), 0);
  await share(false);
  shared.resume();
  await c.context().setOffline(false);
  await checkHistory(c, 2);
  assert.deepEqual(shared.requests, [
    [3, 0],
    [3, 64],
  ]);
  console.info(
    'Passed · a narrower grant invalidates interrupted history and reveals only the vault name and current item',
  );
});
