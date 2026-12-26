import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixture.mjs';
import {
  selectChoice,
  account,
  button,
  click,
  dialog,
  field,
  onboard,
  pair,
  pass,
  restored,
  rotatePassword,
  startPasswordRefresh,
  save,
  shown,
  title,
  unlock,
} from './actors.mjs';

const fresh = () => randomBytes(24).toString('hex');
const [first, later, local, third, final] = [fresh(), fresh(), fresh(), fresh(), fresh()];
const review = 'Review master password';
const remote = 'Synced master password';
const device = 'Master password on this device';
const confirm = 'Confirm choice';
const failed = 'Check your vault password or recovery code and the integrity of your profile.';
const row = (page, label) => page.getByRole('button', { name: new RegExp(label) });
const choice = (page) => dialog(page).getByRole('combobox', { name: 'Master password to keep' });

async function offline(page) {
  await page.context().setOffline(true);
  await shown(page, 'Offline');
}

async function reopen(page, password) {
  const response = await page.reload();
  assert.ok(response.fromServiceWorker());
  if (password) await unlock(page, password);
}

async function refresh(page, ctx, owner) {
  await ctx.approve(owner, await startPasswordRefresh(page, ctx));
}

await fixture(async (ctx) => {
  const a = await ctx.browser.newPage();
  const b = await ctx.browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  await b.addInitScript(() => {
    delete window.showSaveFilePicker;
  });
  const c = await ctx.browser.newPage();
  const secrets = [pass, first, later, local, third, final];
  let disclosed = false;
  let recovery, destroy;
  async function visit(page) {
    page.setDefaultTimeout(18000);
    page.on('request', (request) => {
      const body = request.postData() ?? '';
      if (secrets.some((s) => body.includes(s) || request.url().includes(s))) disclosed = true;
    });
    await page.goto(ctx.url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  }
  for (const page of [a, b, c]) {
    await visit(page);
    if (page === a) {
      ({ recovery, destroy } = await onboard(a));
      secrets.push(recovery, destroy);
      await save(a, title);
      await click(a, 'Settings');
    }
    await pair(page, ctx, account);
    if (page !== a) await unlock(page);
    await shown(page, 'Synced');
    if (page === a) await click(a, 'Settings');
    await row(page, title).waitFor();
  }

  const wrapped = () => ctx.sql('SELECT wrapped_key FROM vault_profiles');
  const original = wrapped();
  assert.ok(original.length > 100);
  await offline(c);
  await save(c, 'Before cold start');
  await reopen(c);
  await offline(b);
  await rotatePassword(b, pass, local, false);
  await save(b, 'While disconnected');
  await click(b, 'Settings');
  const download = b.waitForEvent('download');
  await click(b, 'Export backup');
  const archive = await readFile(await (await download).path(), 'utf8');
  assert.ok(!archive.includes(original) && !secrets.some((value) => archive.includes(value)));
  await reopen(b, local);
  await row(b, 'While disconnected').waitFor();
  console.info(
    'Passed · offline password change and queued edit survived restart without the old wrapper in the export',
  );

  let writes = 0;
  await a.route('**/v1/profile/key', async (route) => {
    if (route.request().method() !== 'PUT' || ++writes > 1) return route.continue();
    const response = await route.fetch();
    assert.ok(response.ok());
    await route.abort();
  });
  await rotatePassword(a, pass, first, true);
  assert.equal(writes, 1);
  assert.ok(wrapped() !== original);
  await save(a, 'Other device');
  await b.context().setOffline(false);
  await row(a, 'While disconnected').waitFor();
  await row(b, 'Other device').waitFor();
  await shown(b, 'Items synced');
  await click(b, review);
  await selectChoice(choice(b), 'Use the synced password');
  await field(dialog(b), remote).fill(local);
  await click(dialog(b), confirm);
  await shown(dialog(b), failed);
  assert.equal(await choice(b).innerText(), 'Use the synced password');
  console.info(
    'Passed · lost password acknowledgement reconciled once, concurrent password changes allowed both item queues to sync',
  );

  await field(dialog(b), remote).fill(first);
  await rotatePassword(a, first, later, true);
  await choice(b).filter({ hasText: 'Choose a password' }).waitFor();
  assert.ok(await button(dialog(b), confirm).isDisabled());
  assert.equal(await field(dialog(b), remote).count(), 0);
  await selectChoice(choice(b), 'Use the synced password');
  await field(dialog(b), remote).fill(later);
  const accepted = wrapped();
  await click(dialog(b), confirm);
  await shown(b, 'Synced');
  await offline(b);
  await reopen(b, later);
  await row(b, 'While disconnected').waitFor();
  assert.ok(wrapped() === accepted);
  console.info(
    'Passed · a newer change invalidated the open decision, then the verified synced password unlocked offline',
  );

  await c.context().setOffline(false);
  await refresh(c, ctx, 'other@example.invalid');
  await shown(c, 'Sign in with the original account.');
  await click(c, 'Cancel');
  await refresh(c, ctx, account);
  await field(c, 'Master password').fill(pass);
  await click(c, 'Unlock');
  await shown(c, failed);
  await click(c, 'Cancel');
  await c.context().setOffline(true);
  await reopen(c, pass);
  await row(c, 'Before cold start').waitFor();
  await reopen(c);
  await c.context().setOffline(false);
  await refresh(c, ctx, account);
  await unlock(c, later);
  await row(a, 'Before cold start').waitFor();
  await row(c, 'Other device').waitFor();
  await shown(c, 'Synced');
  assert.equal(ctx.sql('SELECT count(*) FROM vault_devices'), '3');
  assert.equal(ctx.sql('SELECT count(*) FROM vault_commits'), '5');
  console.info(
    'Passed · original account and updated password required, cancellation preserved the offline copy and successful refresh kept its queue',
  );

  await rotatePassword(b, later, final, false);
  await rotatePassword(a, later, third, true);
  const before = wrapped();
  await b.context().setOffline(false);
  await click(b, review);
  await selectChoice(choice(b), 'Use this device’s password');
  await dialog(b).getByRole('checkbox', { name: 'Use a recovery code' }).click();
  await field(dialog(b), 'Recovery code').fill(recovery);
  await field(dialog(b), device).fill(later);
  await click(dialog(b), confirm);
  await shown(dialog(b), failed);
  assert.ok(wrapped() === before);
  await field(dialog(b), device).fill(final);
  await click(dialog(b), confirm);
  await shown(b, 'Synced');
  assert.ok(wrapped() !== before);
  await save(b, 'After review');
  for (const page of [a, c]) {
    await row(page, 'After review').waitFor();
    await offline(page);
    await reopen(page, final);
    await restored(page);
  }
  assert.equal(ctx.sql('SELECT count(*),count(DISTINCT recorded) FROM vault_commits'), '6|6');
  console.info(
    'Passed · recovery and device password confirmed the replacement, both peers reopened offline and retained the original secret',
  );

  // None of the old installations can help. Approval must still leave the profile locked.
  for (const page of [a, b, c]) await page.context().close();
  const replacement = await ctx.browser.newPage();
  await visit(replacement);
  const action = 'Recover synced Vault';
  const reset = 'Reset master password';
  const recovered = fresh();
  const offlineReset = fresh();
  const wrong = 'RV1-' + randomBytes(32).toString('base64url');
  secrets.push(recovered, offlineReset, wrong);
  const prior = wrapped();
  await pair(replacement, ctx, 'unrelated@example.invalid', action);
  await replacement.getByRole('alert').waitFor();
  assert.equal(await field(replacement, 'Recovery code').count(), 0);
  await click(replacement, 'Cancel');
  await pair(replacement, ctx, account, action);
  const code = field(replacement, 'Recovery code');
  await code.fill(destroy);
  await field(replacement, 'New master password').fill(recovered);
  await field(replacement, 'Repeat master password').fill(recovered);
  await click(replacement, reset);
  await replacement.getByRole('alert').waitFor();
  await code.fill(wrong);
  await click(replacement, reset);
  await shown(replacement, failed);
  assert.equal(await row(replacement, 'After review').count(), 0);
  assert.ok(wrapped() === prior);
  await code.fill(recovery);
  await click(replacement, reset);
  await row(replacement, 'After review').waitFor();
  await shown(replacement, 'Synced');
  assert.ok(wrapped() !== prior);
  await restored(replacement);
  await offline(replacement);
  await reopen(replacement, recovered);
  console.info('Passed · original account and recovery code restored the latest sync with no other device');

  await click(replacement, 'Lock');
  await click(replacement, 'Use a recovery code');
  await code.fill(recovery);
  await field(replacement, 'New master password').fill(offlineReset);
  await field(replacement, 'Repeat master password').fill(offlineReset);
  await click(replacement, reset);
  await row(replacement, 'After review').waitFor();
  await reopen(replacement, offlineReset);
  await restored(replacement);
  assert.equal(disclosed, false);
  console.info('Passed · resetting a locked local profile offline preserved its contents across restart');
});
