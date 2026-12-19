import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { account, button, click, dialog, field, onboard, pair, pass, save, secret, shown, unlock } from './actors.mjs';

const contact = 'contact@example.invalid';
const item = (page, name) => page.getByRole('button', { name: new RegExp('^' + name) });

async function decide(page, name, verify = false) {
  await click(page, name);
  const prompt = dialog(page);
  if (verify) await prompt.getByRole('checkbox').click();
  if (name === 'Confirm contact') await field(prompt, 'Master password').fill(pass);
  await click(prompt, name);
  await prompt.waitFor({ state: 'hidden' });
}

await fixture(async (ctx) => {
  const { browser, url, sql } = ctx;
  const owner = await browser.newPage();
  await owner.goto(url);
  await owner.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await onboard(owner);
  await save(owner, 'Ordinary share');
  await save(owner, 'Before release');
  await click(owner, 'Settings');
  await pair(owner, ctx, account);
  await shown(owner, 'Synced');
  const vault = sql('SELECT id FROM vaults');

  const reader = await browser.newPage();
  await reader.goto(url);
  await field(reader, 'New master password').fill(pass);
  await field(reader, 'Repeat master password').fill(pass);
  await click(reader, 'Create a local profile');
  await click(reader, 'I saved the code');
  await click(reader, 'Settings');
  await pair(reader, ctx, contact);
  await shown(reader, 'Synced');
  const id = sql("SELECT id FROM vault_profiles WHERE account='contact@example.invalid'");

  await click(owner, 'Invite emergency contact');
  await field(dialog(owner), 'Contact profile ID').fill(id);
  await field(dialog(owner), 'Vault').selectOption(vault);
  await field(dialog(owner), 'Waiting period').selectOption('14');
  await click(dialog(owner), 'Review invitation');
  await dialog(owner).getByRole('checkbox').click();
  await click(dialog(owner), 'Send invitation');
  await dialog(owner).waitFor({ state: 'hidden' });
  await decide(reader, 'Accept invitation', true);
  assert.equal(sql('SELECT count(*) FROM vault_grants WHERE emergency IS NOT NULL'), '0');
  await decide(owner, 'Confirm contact', true);
  await decide(reader, 'Request access');
  await owner.getByRole('alert').filter({ hasText: 'Emergency access requested' }).waitFor();
  assert.equal(sql("SELECT (deadline-requested)=interval '336 hours' FROM vault_emergency"), 't');
  assert.equal(sql("SELECT count(*) FROM vault_access WHERE recipient='" + id + "'"), '0');

  // The notice survives a cold start without any opportunity to redownload it.
  await owner.context().setOffline(true);
  await shown(owner, 'Offline');
  assert.ok((await owner.reload()).fromServiceWorker());
  await unlock(owner);
  await owner.getByRole('alert').filter({ hasText: 'Emergency access requested' }).waitFor();
  await owner.context().setOffline(false);
  await click(owner, 'Review emergency access');
  await shown(owner, 'Synced');
  await decide(owner, 'Deny request');
  await decide(reader, 'Request access');
  await decide(reader, 'Cancel request');
  await decide(reader, 'Request access');
  await shown(owner, 'Access requested');

  // An independent item grant must never expose standby envelopes, even on a rescan.
  await click(owner, 'Access and activity');
  await field(owner, 'Recipient profile ID').fill(id);
  await owner
    .locator('select')
    .filter({ has: owner.locator('option', { hasText: 'Entire vault' }) })
    .selectOption({ label: 'Ordinary share' });
  await click(owner, 'Review access');
  await dialog(owner).getByRole('checkbox').click();
  await click(dialog(owner), 'Grant access');
  await dialog(owner).waitFor({ state: 'hidden' });
  await click(owner, 'All items');
  await item(owner, 'Before release').click();
  const replacement = secret + '-replacement';
  await click(owner, 'Edit');
  await field(dialog(owner), 'Title').fill('At release');
  await field(dialog(owner), 'Secret').fill(replacement);
  await click(dialog(owner), 'Save');
  await item(owner, 'At release').waitFor();
  await shown(owner, 'Synced');
  await click(reader, 'Settings');
  await item(reader, 'Ordinary share').waitFor();
  await shown(reader, 'Synced');
  assert.equal(await item(reader, 'Before release').count(), 0);
  assert.equal(await item(reader, 'At release').count(), 0);
  await click(reader, 'Settings');
  assert.equal(await button(reader, 'Claim access').count(), 0);

  // Simulate a stale readiness display. Only the database decides when a signed claim may succeed.
  await reader.route(ctx.sync + '/v1/sync', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const overview = await response.json();
    overview.emergency[0].ready = true;
    await route.fulfill({ response, json: overview });
  });
  await click(reader.locator('main'), 'Sync now');
  await click(reader, 'Claim access');
  const refusal = reader.waitForResponse(
    (r) => r.url() === ctx.sync + '/v1/emergency' && r.request().method() === 'POST',
  );
  await click(dialog(reader), 'Claim access');
  assert.equal((await refusal).status(), 403);
  assert.equal(sql('SELECT status FROM vault_emergency'), 'requested');
  await reader.unroute(ctx.sync + '/v1/sync');
  await reader.keyboard.press('Escape');
  await dialog(reader).waitFor({ state: 'hidden' });

  sql("UPDATE vault_emergency SET deadline=clock_timestamp()-interval '1 second'");
  await click(reader.locator('main'), 'Sync now');
  await decide(reader, 'Claim access');
  await shown(owner, 'Emergency access granted');
  await click(reader, 'Open vault');
  await item(reader, 'At release').click();
  await click(reader, 'Reveal Secret');
  await shown(reader, replacement);
  assert.equal(await button(reader, 'Edit').count(), 0);
  assert.equal(await button(reader, 'New item').count(), 0);
  assert.equal(
    sql(`SELECT count(*) FROM vault_boxes b JOIN vault_grants g ON g.id=b.access_id
    JOIN vault_revisions r ON (r.vault,r.seq,r.ordinal)=(b.vault,b.seq,b.ordinal)
    WHERE g.emergency IS NOT NULL AND NOT r.is_head`),
    '0',
  );
  await save(owner, 'After release');
  await item(reader, 'After release').waitFor();
  await click(owner, 'Review emergency access');
  await decide(owner, 'Revoke emergency access');
  await item(reader, 'After release').waitFor({ state: 'hidden' });
  await item(reader, 'Ordinary share').waitFor();
  assert.equal(await item(reader, 'At release').count(), 0);
  assert.equal(sql('SELECT count(*) FROM vault_grants WHERE emergency IS NOT NULL'), '0');
  await owner.getByText('Emergency activity', { exact: true }).click();
  await click(owner, 'Load emergency activity');
  await owner.getByText(/· claim ·/).waitFor();
  assert.equal(
    sql("SELECT string_agg(action,',' ORDER BY seq) FROM vault_emergency_audit"),
    'invite,accept,confirm,request,deny,request,cancel,request,claim,revoke',
  );
  console.info(
    'Passed · delayed read access, persisted alerts, refusal, current and future items and independent shares',
  );
});
