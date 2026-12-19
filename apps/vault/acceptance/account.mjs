import assert from 'node:assert/strict';
import { startWebsite } from '../../web/tests/support/vault-account.ts';
import { fixture } from './fixture.mjs';
import { button, click, field, onboard, restored, save, shown, title, unlock } from './actors.mjs';

await fixture(async ({ browser, authority, url, sync, sql }) => {
  async function device() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    context.setDefaultTimeout(25000);
    // An existing sign-in at Auth, with no Website session yet.
    const login = await context.request.post(authority.issuer + '/signin', {
      headers: { origin: authority.issuer },
      data: authority.login,
    });
    assert.equal(login.status(), 200);
    const page = await context.newPage();
    await page.goto(url);
    return page;
  }
  async function approve(page, checkInvalid = false) {
    await click(page, 'Connect to a server');
    await field(page, 'Vault server URL').fill(sync);
    await click(page, 'Continue');
    await button(page, 'Continue in browser').waitFor();
    const code = await page.getByText(/^[A-F0-9]{12}$/).innerText();
    const opened = page.context().waitForEvent('page');
    const routes = [];
    page.context().on('response', (response) => {
      const parsed = new URL(response.url());
      if (parsed.origin === authority.site || parsed.origin === authority.issuer)
        routes.push([parsed.pathname, response.status()]);
    });
    await click(page, 'Continue in browser');
    const approval = await opened;
    await field(approval, 'Device code')
      .waitFor()
      .catch(() => {
        throw Error(
          'Account approval page unavailable. Response paths and status codes ' +
            JSON.stringify(routes.filter(([path]) => path.startsWith('/auth/') || path === '/authorize')),
        );
      });
    assert.equal(approval.url(), authority.site + '/auth/vault');
    for (const route of ['/auth/sign-in', '/authorize', '/auth/callback'])
      assert.ok(routes.some(([path, status]) => path === route && [302, 303].includes(status)));
    await shown(approval, authority.id);
    await shown(approval, sync);
    const switchTo = new URL(
      await approval.getByRole('link', { name: 'Switch account' }).getAttribute('href'),
      authority.site,
    );
    assert.equal(switchTo.searchParams.get('return_to'), '/auth/vault');
    assert.ok(await approval.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (checkInvalid) {
      await field(approval, 'Device code').fill('mistyped');
      await click(approval, 'Approve device');
      await approval.getByRole('alert').waitFor();
      assert.equal(sql('SELECT count(*) FROM vault_sessions'), '0');
    }
    await field(approval, 'Device code').fill(code.toLowerCase().match(/.{4}/g).join('-'));
    await click(approval, 'Approve device');
    await shown(approval, 'Device approved');
    await approval.close();
    await page.bringToFront();
  }
  const first = await device();
  await onboard(first);
  await save(first, title);
  await click(first, 'Settings');
  await approve(first, true);
  await shown(first, 'Synced');
  assert.equal(sql('SELECT account FROM vault_profiles'), authority.id);
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '2');
  console.info('Passed · signed-in Auth account, Website redirect, approval form and first publication');

  const second = await device();
  // The ticket has been consumed by the time this read fails. Retry only the profile request.
  let interrupted = false;
  await second.route('**/v1/profile', async (route) => {
    if (interrupted || route.request().method() !== 'GET') return route.continue();
    interrupted = true;
    await route.abort();
  });
  await approve(second);
  await unlock(second);
  await restored(second);
  await shown(second, 'Synced');
  assert.ok(interrupted);
  assert.equal(sql('SELECT count(*) FROM vault_profiles'), '1');
  assert.equal(sql('SELECT count(*) FROM vault_devices'), '2');
  assert.equal(sql('SELECT count(*) FROM vault_sessions'), '2');
  assert.equal(sql('SELECT count(*) FROM vault_pairing'), '0');
  console.info('Passed · second device opens the same profile after interrupted setup with one approval');
}, startWebsite);
