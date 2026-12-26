import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { fixture } from './fixture.mjs';
import {
  choiceField,
  selectChoice,
  account,
  button,
  click,
  createProfile,
  dialog,
  field,
  onboard,
  pair,
  pass,
  restored,
  save,
  shown,
  title,
  unlock,
} from './actors.mjs';

const fresh = () => randomBytes(24).toString('hex');
const approval = fresh(),
  replacement = fresh(),
  ownerPassword = fresh();
const contact = 'contact@example.invalid';
const review = 'Review recovery request';

async function decide(page, action) {
  await click(page, action);
  const form = dialog(page);
  if (action === 'Confirm contact' || action === 'Accept invitation') await form.getByRole('checkbox').click();
  if (action === 'Confirm contact') await field(form, 'Master password').fill(replacement);
  await click(form, action);
  await form.waitFor({ state: 'hidden' });
}

async function password(page, value) {
  await field(page, 'New master password').fill(value);
  await field(page, 'Repeat master password').fill(value);
}

const alerts = [];
await fixture(
  async (ctx) => {
    const { browser, url, sql } = ctx;
    async function open() {
      const page = await browser.newPage();
      await page.goto(url);
      return page;
    }
    const trusted = await open();
    await onboard(trusted);
    await save(trusted, title);
    await click(trusted, 'Settings');
    await pair(trusted, ctx, account);
    await shown(trusted, 'Synced');
    await click(trusted, 'Trust this device');
    const prompt = dialog(trusted);
    await field(prompt, 'Master password').fill(pass);
    await field(prompt, 'Approval passphrase').fill(approval);
    await field(prompt, 'Repeat approval passphrase').fill(approval);
    await click(prompt, 'Trust this device');
    await prompt.waitFor({ state: 'hidden' });
    await button(trusted, 'Remove trust').waitFor();
    await click(trusted, 'Lock');
    await trusted.reload();
    await click(trusted, 'Unlock with this trusted device');
    await click(trusted, 'Continue');
    await ctx.approve(account, await trusted.locator('.tracking-widest').innerText());
    await field(trusted, 'Approval passphrase').fill(approval);
    await click(trusted, 'Unlock');
    await shown(trusted, 'Synced');
    console.info('Passed · enrolled device reopened with fresh account approval and a separate passphrase');

    const other = await open();
    await pair(other, ctx, account, 'Ask a trusted device');
    await shown(other, 'Comparison code');
    await click(trusted, review);
    await click(trusted, 'Deny recovery');
    await other.getByRole('alert').filter({ hasText: 'expired or was declined' }).waitFor();
    await click(other, 'Cancel');
    await pair(other, ctx, account, 'Ask a trusted device');
    await shown(other, 'Comparison code');
    const comparison = await other.locator('.tracking-widest').innerText();
    await click(trusted.locator('main'), review);
    await field(prompt, 'Comparison code').fill('mismatch');
    await field(prompt, 'Approval passphrase').fill(approval);
    await click(prompt, 'Approve recovery');
    await prompt.getByRole('alert').waitFor();
    assert.equal(sql('SELECT count(*) FROM vault_recovery_requests WHERE authority IS NOT NULL'), '0');
    await field(prompt, 'Comparison code').fill(comparison);
    await field(prompt, 'Approval passphrase').fill(fresh());
    await click(prompt, 'Approve recovery');
    await prompt.getByText(/Check this device.s approval passphrase/).waitFor();
    const promote = prompt.getByRole('checkbox', { name: /Allow this device to enroll/ });
    assert.equal(await promote.isChecked(), false);
    await promote.check();
    await field(prompt, 'Approval passphrase').fill(approval);
    await click(prompt, 'Approve recovery');
    await prompt.waitFor({ state: 'hidden' });
    await password(other, replacement);
    await click(other, 'Reset master password');
    await shown(other, 'Synced');
    await restored(other);
    assert.equal(sql('SELECT count(*) FROM vault_recovery_requests'), '0');
    await click(other, 'Settings');
    await click(other, 'Remove trust');
    await click(dialog(other), 'Remove trust');
    await dialog(other).waitFor({ state: 'hidden' });
    assert.equal(sql('SELECT count(*) FROM vault_trust WHERE NOT disabled OR device_wrap IS NOT NULL'), '0');
    console.info('Passed · denial, comparison, independent approval, reset, sync and enrollment revocation');

    const contactPage = await open();
    await createProfile(contactPage);
    await click(contactPage, 'Settings');
    await pair(contactPage, ctx, contact);
    await shown(contactPage, 'Synced');
    const id = sql("SELECT id FROM vault_profiles WHERE account='contact@example.invalid'");
    await click(other, 'Trust this device');
    await field(dialog(other), 'Master password').fill(replacement);
    await field(dialog(other), 'Approval passphrase').fill(approval);
    await field(dialog(other), 'Repeat approval passphrase').fill(approval);
    await click(dialog(other), 'Trust this device');
    await dialog(other).waitFor({ state: 'hidden' });
    await click(other, 'Invite emergency contact');
    const invite = dialog(other);
    await field(invite, 'Contact profile ID').fill(id);
    await selectChoice(choiceField(invite, 'Emergency role'), 'Take over entire profile');
    await selectChoice(choiceField(invite, 'Waiting period'), '30 days');
    await click(invite, 'Review invitation');
    await invite.getByRole('checkbox').click();
    await click(invite, 'Send invitation');
    await invite.waitFor({ state: 'hidden' });
    await decide(contactPage, 'Accept invitation');
    await decide(other, 'Confirm contact');
    await decide(contactPage, 'Request access');
    await shown(other, 'Access requested');
    const delegation = sql("SELECT id FROM vault_emergency WHERE deadline-requested=interval '720 hours'");
    assert.ok(delegation);
    for (let n = 0; !alerts.length && n < 50; n++) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(alerts[0]?.kind, 'request');
    assert.equal(alerts[0].account, account);
    assert.deepEqual(Object.keys(alerts[0]).sort(), ['account', 'deadline', 'id', 'kind', 'role']);
    assert.equal(
      sql(
        "SELECT count(*) FROM vault_emergency_alerts a JOIN vault_emergency e ON a.emergency=e.id WHERE a.kind='reminder' AND e.deadline-a.due=interval '24 hours'",
      ),
      '1',
    );
    const snapshot = ctx.backup();
    assert.equal(await button(contactPage, 'Claim access').count(), 0);
    sql("UPDATE vault_emergency SET deadline=clock_timestamp()-interval '1 second'");
    await click(contactPage.locator('main'), 'Sync now');
    await decide(contactPage, 'Claim access');
    const take = 'Set owner’s master password';
    await click(contactPage, take);
    const reset = dialog(contactPage);
    await field(reset, 'Your own master password').fill(pass);
    await password(reset, ownerPassword);
    await click(reset, take);
    await shown(contactPage, 'Delegation ID');
    assert.equal(sql('SELECT count(*) FROM vault_takeovers WHERE completed IS NOT NULL AND envelope IS NULL'), '1');
    await click(contactPage, 'Lock');
    await unlock(contactPage);
    const delegated = await open();
    await click(delegated, 'Open a delegated profile');
    await field(delegated, 'Vault server URL').fill(ctx.sync);
    await field(delegated, 'Delegation ID').fill(delegation);
    await click(delegated, 'Continue');
    await ctx.approve(contact, await delegated.locator('.tracking-widest').innerText());
    await unlock(delegated, ownerPassword);
    await shown(delegated, 'Synced');
    await restored(delegated);
    await click(delegated, 'Settings');
    assert.equal(await button(delegated, 'Invite emergency contact').count(), 0);
    assert.equal(await button(delegated, 'Trust this device').count(), 0);
    assert.deepEqual(
      alerts.map((a) => a.kind),
      ['request', 'claim', 'takeover'],
    );
    await decide(other, 'Revoke emergency access');
    const denied = delegated.waitForResponse((r) => r.url() === ctx.sync + '/v1/sync' && r.status() === 403);
    await click(delegated.locator('main'), 'Sync now');
    await denied;
    assert.equal(sql('SELECT count(*) FROM vault_takeovers'), '0');
    assert.equal(sql("SELECT count(*) FROM vault_emergency_audit WHERE action IN ('release','takeover')"), '2');
    console.info(
      'Passed · timed takeover, owner relay, preserved contact profile, delegated sign-in, live revocation and audit',
    );
    await Promise.all(browser.contexts().map((c) => c.close()));
    await ctx.recover(snapshot, (check) => {
      assert.equal(check("SELECT count(*) FROM vault_emergency WHERE status='requested'"), '1');
      assert.equal(check('SELECT count(*) FROM vault_takeovers WHERE envelope IS NOT NULL'), '1');
      assert.equal(check('SELECT count(*) FROM vault_trust WHERE NOT disabled'), '1');
    });
    assert.equal(sql('SELECT count(*) FROM vault_emergency'), '0');
    assert.equal(sql('SELECT count(*) FROM vault_takeovers'), '0');
    assert.equal(sql('SELECT count(*) FROM vault_trust WHERE NOT disabled OR device_wrap IS NOT NULL'), '0');
    console.info('Passed · service recovery discarded stale authority, claims, notifications and device access');
  },
  undefined,
  [],
  alerts,
);
