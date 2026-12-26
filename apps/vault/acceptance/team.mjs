import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { account, button, click, createProfile, dialog, field, onboard, pair, save, secret, shown } from './actors.mjs';

const row = (page, name) => page.getByRole('button', { name: new RegExp(name) });
const recipient = 'writer@example.invalid';

await fixture(async (ctx) => {
  const { browser, url, sql } = ctx;
  async function device() {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(url);
    return page;
  }
  const a = await device();
  await onboard(a);
  await save(a, 'Related account');
  await click(a, 'New item');
  await dialog(a)
    .locator('select')
    .filter({ has: a.locator('option[value="password"]') })
    .selectOption('password');
  await field(dialog(a), 'Title').fill('Shared login');
  await field(dialog(a), 'Secret').fill(secret);
  await dialog(a).getByText('Related items · 0', { exact: true }).click();
  await dialog(a).getByRole('checkbox', { name: 'Related account' }).click();
  await click(dialog(a), 'Save');
  await a.getByRole('heading', { name: 'Shared login', exact: true }).waitFor();
  await save(a, 'Changed login', 'Edit');
  await row(a, 'Related account').first().click();
  await click(a, 'Move to trash');
  await button(a, 'Restore from trash').waitFor();
  await click(a, 'Settings');
  await pair(a, ctx, account);
  await shown(a, 'Synced');
  const source = sql('SELECT id FROM vaults');
  assert.ok(source);
  const b = await device();
  await createProfile(b);
  await click(b, 'Settings');
  await pair(b, ctx, recipient);
  await shown(b, 'Synced');
  await click(b, 'Settings');
  const id = sql("SELECT id FROM vault_profiles WHERE account='writer@example.invalid'");
  assert.ok(id);
  await click(a, 'Access and activity');
  async function share(scope, { write, history } = {}) {
    const known = field(a, 'Recipient');
    if (await known.isVisible()) await known.selectOption(id);
    else await field(a, 'Recipient profile ID').fill(id);
    await a
      .locator('select')
      .filter({ has: a.locator('option', { hasText: /^Entire vault$/ }) })
      .selectOption({ label: scope });
    if (write) await a.getByRole('checkbox', { name: 'Allow editing' }).click();
    if (history) await a.getByRole('checkbox', { name: 'Include earlier versions' }).click();
    await click(a, 'Review access');
    await dialog(a).getByRole('checkbox').click();
    await click(dialog(a), 'Grant access');
    await dialog(a).waitFor({ state: 'hidden' });
  }

  await share('Entire vault', { write: true, history: true });
  await row(b, 'Changed login').waitFor();
  await click(b, 'History');
  const commits = b.locator('select').filter({ has: b.locator('option', { hasText: '#3 ·' }) });
  const third = await commits.locator('option', { hasText: '#3 ·' }).getAttribute('value');
  assert.equal(await commits.locator('option').count(), 5);
  if (await commits.isVisible()) await commits.selectOption(third);
  else await b.getByRole('navigation', { name: 'Saved changes' }).getByRole('button', { name: /#3 ·/ }).click();
  const pick = b.getByRole('checkbox', { name: 'Select for restore Shared login' });
  await click(b.getByRole('listitem').filter({ has: pick }), 'Compare versions');
  const column = (label) => b.getByRole('heading', { name: label, exact: true }).locator('..');
  await shown(column('At this commit'), 'Related account');
  await shown(column('Now'), 'Related account · In trash');
  await pick.click();
  await click(b, 'Restore selected (1)');
  await dialog(b)
    .getByRole('checkbox', { name: /Share the restored values/ })
    .click();
  await click(dialog(b), 'Restore selected');
  await shown(b, 'Restored as a new commit.');
  await shown(b, 'Synced');
  await click(a, 'All items');
  await row(a, 'Shared login').waitFor();
  await click(a, 'Trash');
  await row(a, 'Related account').waitFor();
  assert.equal(sql('SELECT count(*) FROM vault_revisions WHERE seq=6 AND restored_from IS NOT NULL'), '1');
  console.info(
    'Passed · historical relationships, writable full history and selective restore leaving a related item in trash',
  );

  await click(a, 'Access and activity');
  await share('Shared login');
  await click(b, 'All items');
  await row(b, 'Shared login').click();
  await button(b, 'Edit').waitFor();
  await b.context().setOffline(true);
  await save(b, 'Private draft', 'Edit');
  const vaultGrant = a
    .locator('div.justify-between')
    .filter({ has: a.getByText('Entire vault', { exact: true }) })
    .last();
  await click(vaultGrant, 'Revoke');
  await click(dialog(a), 'Revoke');
  await dialog(a).waitFor({ state: 'hidden' });
  await b.context().setOffline(false);
  const recover = 'Recover unpublished edits';
  async function recoverPrivately(...titles) {
    await click(b, recover);
    await click(dialog(b), recover);
    await click(b, 'I saved the code');
    for (const title of titles) await row(b, title).waitFor();
    await shown(b, 'Synced');
    assert.equal(
      sql("SELECT count(*) FROM vault_grants WHERE vault<>'" + source + "' AND recipient<>'" + id + "'"),
      '0',
    );
  }
  await button(b, recover).waitFor();
  await row(b, 'Shared login').click();
  assert.equal(await button(b, 'Edit').count(), 0);
  await click(b, 'History');
  const remaining = b.locator('select').filter({ has: b.locator('option', { hasText: '#6 ·' }) });
  await remaining.waitFor({ state: 'attached' });
  assert.equal(await remaining.locator('option').count(), 1);
  await recoverPrivately('Private draft');
  assert.equal(sql("SELECT head FROM vaults WHERE id='" + source + "'"), '6');
  assert.equal(sql("SELECT count(*) FROM vaults WHERE id<>owner AND owner='" + id + "'"), '1');
  console.info(
    'Passed · withdrawing whole-vault access preserves a read grant and recovers the offline edit privately',
  );

  // An item-only reader can organize privately without writing a new
  // revision or making that information available to the vault owner.
  await field(b, 'Vault').selectOption(source);
  await row(b, 'Shared login').click();
  await click(b, 'Organize');
  await field(dialog(b), 'New tag').fill('Personal filing');
  await dialog(b).getByRole('checkbox', { name: 'Favorite' }).click();
  await click(dialog(b), 'Save');
  await shown(b, 'Personal filing');
  await shown(b, 'Synced');
  assert.equal(sql("SELECT head FROM vaults WHERE id='" + source + "'"), '6');
  assert.equal(sql("SELECT count(*) FROM vault_grants WHERE vault='" + id + "' AND recipient='" + id + "'"), '1');
  assert.equal(
    sql(
      "SELECT count(*) FROM vault_boxes b JOIN vault_grants g ON g.vault=b.vault AND g.id=b.access_id WHERE b.vault='" +
        id +
        "' AND recipient<>'" +
        id +
        "'",
    ),
    '0',
  );
  assert.equal(sql("SELECT count(*) FROM vault_revisions WHERE vault='" + id + "' AND ciphertext IS NOT NULL"), '3');

  // A new item is outside the surviving item grant. Its previous version will become
  // inaccessible when the owner replaces the whole-vault grant without history.
  await share('Entire vault', { write: true, history: true });
  await click(a, 'All items');
  await save(a, 'Second account');
  await field(b, 'Vault').selectOption(source);
  await row(b, 'Second account').click();
  // The server accepted the last write before the network dropped. Its receipt never
  // reached the writer and the new grant will hide it from the next history download.
  const disconnected = Promise.withResolvers();
  await b.route(
    ctx.sync + '/v1/vaults/' + source + '/commits',
    async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      await b.context().setOffline(true);
      await route.abort().catch(() => {});
      disconnected.resolve(response.status());
    },
    { times: 1 },
  );
  await save(b, 'Accepted before disconnect', 'Edit');
  await row(a, 'Accepted before disconnect').waitFor();
  assert.equal(await disconnected.promise, 200);
  await save(b, 'Queued before refusal');
  await row(b, 'Accepted before disconnect').click();
  await save(b, 'Offline draft', 'Edit');
  await save(b, 'Dependent draft', 'Edit');
  await row(b, 'Shared login').click();
  await save(b, 'Independent update', 'Edit');

  await save(a, 'Owner update', 'Edit');
  await shown(a, 'Synced');
  await click(a, 'Access and activity');
  await share('Entire vault', { write: true });
  await click(a, 'All items');

  // Pause after the rejection but before any retry. The earlier independent write
  // must have rolled back too. Retry singles and skip the refused draft's child.
  const rejected = [];
  await b.route(
    ctx.sync + '/v1/vaults/' + source + '/push',
    async (route) => {
      const response = await route.fetch();
      rejected.push([response.status(), sql("SELECT head FROM vaults WHERE id='" + source + "'")]);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const uploads = [];
  function recordUpload(response) {
    if (response.request().method() === 'POST' && response.url() === ctx.sync + '/v1/vaults/' + source + '/commits')
      uploads.push(response.status());
  }
  b.on('response', recordUpload);
  await b.context().setOffline(false);
  await row(b, 'Owner update').waitFor();
  await button(b, recover).waitFor();
  await row(a, 'Independent update').waitFor();
  await row(a, 'Queued before refusal').waitFor();
  b.off('response', recordUpload);
  assert.deepEqual(rejected, [[403, '9']]);
  assert.deepEqual(uploads, [200, 200, 403, 200]);
  assert.equal(await row(b, 'Accepted before disconnect').count(), 0);
  assert.equal(sql("SELECT head FROM vaults WHERE id='" + source + "'"), '11');
  assert.equal(sql("SELECT actor FROM vault_commits WHERE vault='" + source + "' ORDER BY seq DESC LIMIT 1"), id);
  await recoverPrivately('Offline draft', 'Dependent draft');
  assert.equal(await row(b, 'Queued before refusal').count(), 0);
  assert.equal(await row(b, 'Independent update').count(), 0);
  assert.equal(await row(b, 'Accepted before disconnect').count(), 0);
  assert.equal(sql("SELECT count(*) FROM vaults WHERE id<>owner AND owner='" + id + "'"), '2');
  console.info('Passed · a hidden parent isolates only dependent drafts and independent edits still sync');
});
