import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  account,
  button,
  click,
  dialog,
  field,
  onboard,
  pair,
  restored,
  save,
  shown,
  title,
  unlock,
} from './actors.mjs';
import { fixture } from './fixture.mjs';

const revision = (name) => ({ name, secret: randomBytes(24).toString('hex') });
const alpha = revision('First draft');
const blue = revision('Offline blue');
const green = revision('Offline green');
const partial = revision('Partial merge');
const final = revision('Reviewed merge');
const version = (page, { name }, scope = page) =>
  scope
    .locator('section')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .last();

async function inspect(page, item, scope) {
  const row = version(page, item, scope);
  await click(row, 'Reveal Secret');
  assert.ok((await row.innerText()).includes(item.secret), 'Wrong secret for ' + item.name);
  await click(row, 'Hide Secret');
}

async function edit(page, item, startingPoint) {
  if (startingPoint) await click(version(page, startingPoint), 'Review and merge');
  else await click(page, 'Edit');
  await field(dialog(page), 'Title').fill(item.name);
  await field(dialog(page), 'Secret').fill(item.secret);
}

async function review(page, draft, current) {
  const form = dialog(page);
  const choice = form.getByRole('combobox', { name: 'How to save your draft' });
  for (const item of current) await inspect(page, item, form);
  assert.equal(await button(form, 'Reveal Secret').count(), current.length);
  assert.equal(await field(form, 'Title').inputValue(), draft.name);
  assert.ok((await field(form, 'Secret').inputValue()) === draft.secret, 'A remote write replaced the open draft');
  assert.equal(await choice.inputValue(), '');
  assert.ok(await button(form, 'Save draft').isDisabled());
  return choice;
}

await fixture(async (ctx) => {
  const { browser, url, sql } = ctx;
  const heads = () =>
    sql("SELECT string_agg(seq::text, ',' ORDER BY seq) FROM vault_revisions WHERE is_head AND vault<>item");
  const a = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  const b = await browser.newPage();
  const c = await browser.newPage();
  for (const page of [a, b, c]) {
    page.setDefaultTimeout(15000);
    await page.goto(url);
    if (page === a) {
      await onboard(a);
      await save(a, title);
      await click(a, 'Settings');
    }
    await pair(page, ctx, account);
    if (page !== a) await unlock(page);
    await shown(page, 'Synced');
    if (page === a) await click(a, 'Settings');
    await restored(page);
  }

  await edit(a, alpha);
  for (const [page, item] of [
    [b, blue],
    [c, green],
  ]) {
    await page.context().setOffline(true);
    await shown(page, 'Offline');
    await edit(page, item);
    await click(dialog(page), 'Save');
    await version(page, item).waitFor();
  }
  await c.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const response = await c.reload();
  assert.ok(response?.fromServiceWorker());
  await unlock(c);
  await c.getByRole('button', { name: /Offline green/ }).click();
  await inspect(c, green);

  // Keep the other writer's change even though it replaced the draft's only parent.
  await b.context().setOffline(false);
  const first = await review(a, alpha, [blue]);
  await first.selectOption({ label: 'Keep new versions separate' });
  await click(dialog(a), 'Save draft');
  await version(b, alpha).waitFor();
  assert.equal(heads(), '3,4');

  const merge = button(version(a, alpha), 'Review and merge');
  await merge.press('Enter');
  await click(dialog(a), 'Cancel');
  await merge.and(a.locator(':focus')).waitFor();
  await edit(a, final, alpha);
  await edit(b, partial, blue);
  await c.context().setOffline(false);
  const all = [blue, alpha, green];
  const choice = await review(a, final, all);
  await choice.selectOption({ label: 'Merge all current versions' });
  assert.ok(await button(dialog(a), 'Save draft').isEnabled());
  const other = await review(b, partial, all);
  for (const item of all) await inspect(c, item);
  assert.equal(heads(), '3,4,5');
  console.info('Passed · three distinct versions survived offline restart and late delivery into open editors');

  // Only the first two versions were part of this merge when its editor opened.
  await other.selectOption({ label: 'Keep new versions separate' });
  await click(dialog(b), 'Save draft');
  const renewed = await review(a, final, [partial, green]);
  await inspect(c, partial);
  assert.equal(heads(), '5,6');
  await renewed.selectOption({ label: 'Merge all current versions' });
  await click(dialog(a), 'Save draft');
  for (const page of [a, b, c]) {
    await inspect(page, final);
    await shown(page, 'Synced');
    assert.equal(await button(page, 'Review and merge').count(), 0);
  }
  assert.equal(heads(), '7');
  assert.equal(sql('SELECT count(DISTINCT device) FROM vault_commits'), '3');
  assert.equal(
    sql(
      "SELECT string_agg(cardinality(parents)::text, ',' ORDER BY seq) FROM vault_revisions WHERE vault<>item AND ciphertext IS NOT NULL",
    ),
    '0,1,1,1,2,2',
  );
  console.info(
    'Passed · partial merge kept the late version, reset the other review and converged after a fresh choice',
  );

  // Pause a write after its directory read so a peer can take the next sequence.
  const arrived = Promise.withResolvers();
  const release = Promise.withResolvers();
  await b.route(
    '**/commits',
    async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      arrived.resolve();
      await release.promise;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    await save(b, 'Queued second');
    await Promise.race([
      arrived.promise,
      new Promise((_, reject) => setTimeout(() => reject(Error('No queued write.')), 10000).unref()),
    ]);
    await save(c, 'Intervening remote edit');
    await shown(c, 'Synced');
    assert.equal(sql('SELECT count(*) FROM vault_commits'), '8');
  } finally {
    release.resolve();
  }
  await b.getByRole('button', { name: /Intervening remote edit/ }).waitFor();
  await c.getByRole('button', { name: /Queued second/ }).waitFor();
  await shown(b, 'Synced');
  assert.equal(sql('SELECT count(*) FROM vault_commits'), '9');
  console.info('Passed · the receipt for commit 9 did not skip the other device’s commit 8');
});
