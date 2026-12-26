import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { account, click, dialog, field, onboard, pair, save, secret, shown, title, unlock } from './actors.mjs';
import { withExtension } from './extension-host.mjs';
import { fixture } from './fixture.mjs';

async function edit(page, name) {
  const value = randomBytes(24).toString('hex');
  await click(page, 'Edit');
  await field(dialog(page), 'Title').fill(name);
  await field(dialog(page), 'Secret').fill(value);
  await click(dialog(page), 'Save');
  await page.getByRole('heading', { name, exact: true }).waitFor();
  await shown(page, 'Synced');
  return { name, value };
}

async function read(page, { name, value }) {
  const row = page.getByRole('button').filter({ has: page.getByText(name, { exact: true }) });
  // Observe delivery before any interaction could wake this client.
  await row.waitFor();
  await row.click();
  await page.getByRole('heading', { name, exact: true }).waitFor();
  await click(page, 'Reveal Secret');
  assert.ok((await page.getByRole('main').innerText()).includes(value), 'The credential did not match its revision.');
  await click(page, 'Hide Secret');
}

await withExtension(async ({ context, url, origin, restart }) => {
  await fixture(
    async (ctx) => {
      const web = await ctx.browser.newPage();
      web.setDefaultTimeout(15000);
      await web.goto(ctx.url);
      await field(web, 'New master password').waitFor();
      await web.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await web.context().setOffline(true);
      await onboard(web);
      await save(web, title);
      await click(web, 'Lock');
      const shell = await web.reload();
      assert.ok(shell?.fromServiceWorker(), 'The web client must open from its installed shell.');
      await unlock(web);
      await read(web, { name: title, value: secret });
      await web.context().setOffline(false);
      await click(web, 'Settings');
      await pair(web, ctx, account);
      await shown(web, 'Synced');
      await click(web, 'Settings');

      const manager = await context.newPage();
      manager.setDefaultTimeout(15000);
      await manager.goto(url);
      await click(manager, 'Use local profile');
      await pair(manager, ctx, account);
      await unlock(manager);
      await read(manager, { name: title, value: secret });
      await shown(manager, 'Synced');
      const fromExtension = await edit(manager, 'Extension revision');
      await read(web, fromExtension);
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '2');
      console.info('Passed · installed web client and unpacked Chromium extension exchanged credential revisions');

      let missed;
      const cold = await restart(async () => {
        missed = await edit(web, 'Web edit while closed');
      });
      await cold.setOffline(true);
      const reopened = await cold.newPage();
      reopened.setDefaultTimeout(15000);
      await reopened.goto(url);
      await unlock(reopened);
      await read(reopened, fromExtension);
      await shown(reopened, 'Offline');
      await Promise.all([
        reopened.waitForResponse(
          (response) =>
            response.url() === ctx.sync + '/v1/events' && response.request().method() === 'GET' && response.ok(),
        ),
        cold.setOffline(false),
      ]);
      await read(reopened, missed);
      await shown(reopened, 'Synced');
      console.info('Passed · cold extension restart, offline unlock and catch-up without another approval');

      const live = await edit(web, 'Live web edit');
      await read(reopened, live);
      await shown(reopened, 'Synced');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '2');
      assert.equal(ctx.sql('SELECT count(*), count(DISTINCT device) FROM vault_commits'), '5|2');
      assert.equal(ctx.sql('SELECT count(*) FROM vault_revisions WHERE is_head AND vault <> item'), '1');
      console.info('Passed · live remote edit reached the reopened extension, one current credential on two devices');
      await reopened.close();
    },
    undefined,
    [origin],
  );
});
