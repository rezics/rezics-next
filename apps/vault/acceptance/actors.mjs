import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
const pass = randomBytes(24).toString('hex');
const secret = randomBytes(24).toString('hex');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();
const field = (page, name) => page.getByLabel(name, { exact: true });
const shown = (page, text) => page.getByText(text, { exact: true }).first().waitFor();
const dialog = (page) => page.getByRole('dialog');
const title = 'Synthetic login';
const account = 'vault-fixture@example.invalid';

export const choiceField = (scope, name) => scope.getByRole('combobox', { name, exact: true });

export async function selectChoice(trigger, name) {
  const page = trigger.page();
  await trigger.click();
  await page.getByRole('option', { name, exact: true }).click();
  await page.getByRole('listbox').waitFor({ state: 'hidden' });
}

export async function readChoices(trigger) {
  const page = trigger.page();
  await trigger.click();
  const list = page.getByRole('listbox');
  await list.waitFor();
  const choices = await list.getByRole('option').evaluateAll((options) =>
    options.map((option) => ({
      label: option.innerText,
      value: option.getAttribute('data-value'),
      selected: option.getAttribute('aria-selected') === 'true',
    })),
  );
  await page.keyboard.press('Escape');
  await list.waitFor({ state: 'hidden' });
  return choices;
}

export async function shareWith(page, id, scope) {
  const sharing = choiceField(page, 'Share');
  await sharing.waitFor();
  const recipient = choiceField(page, 'Recipient');
  if (await recipient.isVisible()) await selectChoice(recipient, new RegExp('^' + id.slice(0, 8)));
  else await field(page, 'Recipient profile ID').fill(id);
  await selectChoice(sharing, scope);
}

export async function createProfile(page, password = pass) {
  await field(page, 'New master password').fill(password);
  await field(page, 'Repeat master password').fill(password);
  await click(page, 'Create a local profile');
  const recovery = await page.getByText(/^RV1-/).innerText();
  await click(page, 'I saved the code');
  await field(page, 'Last four characters').fill(recovery.slice(-4));
  await click(page, 'Confirm recovery code');
  return recovery;
}

async function onboard(page) {
  const recovery = await createProfile(page);
  await click(page.locator('main'), 'Create vault');
  await field(page, 'Vault name').fill('Synthetic vault');
  await click(dialog(page), 'Create vault');
  const code = await page.getByText(/^DV1-/).innerText();
  assert.ok(code.length >= 43);
  await click(page, 'I saved the code');
  await button(page, 'New item').waitFor();
  return { destroy: code, recovery };
}
async function unlock(page, password = pass) {
  await field(page, 'Master password').fill(password);
  await click(page, 'Unlock');
  await button(page, 'Lock').waitFor();
}
async function save(page, newTitle, mode = 'New item') {
  await click(page, mode);
  if (mode === 'New item') await selectChoice(choiceField(dialog(page), 'Type'), 'Password');
  await field(dialog(page), 'Title').fill(newTitle);
  await field(dialog(page), 'Secret').fill(secret);
  await click(dialog(page), 'Save');
  await page.getByRole('heading', { name: newTitle, exact: true }).waitFor();
}
export async function attach(page, name, buffer) {
  await click(page, 'New item');
  const form = dialog(page);
  await selectChoice(choiceField(form, 'Type'), 'Attachment');
  await field(form, 'Title').fill(name);
  await field(form, 'Attach file').setInputFiles({
    name: name + '.bin',
    mimeType: 'application/octet-stream',
    buffer,
  });
  await click(form, 'Save');
  await page.getByRole('heading', { name, exact: true }).waitFor();
}

async function pair(page, ctx, owner, action = 'Connect to a server') {
  await click(page, action);
  await field(page, 'Vault server URL').fill(ctx.sync);
  await click(page, 'Continue');
  await button(page, 'Continue in browser').waitFor();
  const code = await page.locator('.tracking-widest').innerText();
  await ctx.approve(owner, code);
}
async function restored(page) {
  await page.getByRole('button', { name: /Synthetic login/ }).click();
  await click(page, 'Reveal Secret');
  assert.ok(await page.getByText(secret, { exact: true }).isVisible());
  await click(page, 'Hide Secret');
}

export { pass, secret, button, click, field, shown, dialog, title, account, onboard, unlock, save, pair, restored };

export async function rotatePassword(page, current, next, online) {
  const change = 'Change master password';
  await click(page, 'Settings');
  await click(page, change);
  await field(dialog(page), 'Master password').fill(current);
  await field(dialog(page), 'New master password').fill(next);
  await field(dialog(page), 'Repeat master password').fill(next);
  await click(dialog(page), change);
  await shown(page, online ? 'Master password changed.' : 'Master password changed on this device. Waiting to sync.');
  await click(page, 'Settings');
}

export async function startPasswordRefresh(page, ctx) {
  await click(page, 'Changed your password on another device?');
  const server = field(page, 'Vault server URL');
  assert.equal(await server.inputValue(), ctx.sync);
  assert.equal(await server.isEditable(), false);
  await click(page, 'Continue');
  await button(page, 'Continue in browser').waitFor();
  return page.locator('.tracking-widest').innerText();
}

export async function backend(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('rezics-vault');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db.transaction('records').objectStore('records').get(0);
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(read.error);
          db.close();
        };
      }),
  );
}
