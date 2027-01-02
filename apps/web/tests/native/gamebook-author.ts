import { reviewCommand } from './manuscript-controls.ts';
import { expect } from 'bun:test';
import type { Locator, Page } from 'playwright';

/** Keep the current placement unsaved. Adding a destination changes the outline
 * revision, so a trial still tied to the previous outline cannot reach the tower. */
export async function repairPrivateChoice(page: Page, text: Locator) {
  const press = (name: string, scope: Page | Locator = page) =>
    scope.getByRole('button', { name, exact: true }).click();
  const dialog = page.getByRole('dialog').last();
  const row = dialog.locator('[data-option-row]').first();
  const outcome = () => row.locator('summary:visible').first().click();
  const rules = () => row.locator('summary').filter({ hasText: 'Reply and rules' }).click();
  const enabled = row.locator('[data-rule-group="enabledIf"]');
  const flag = enabled.locator('[data-rule-value]');
  const choose = async (field: Locator, name: string) => {
    await field.click();
    await page.getByRole('option', { name, exact: true }).click();
    await page.getByRole('listbox').waitFor({ state: 'hidden' });
  };
  const trial = async (name: 'Play from opening' | 'Replay after edits') => {
    await (await reviewCommand(page, 'Play draft')).hover();
    await page.getByText(name, { exact: true }).last().click();
    await dialog.getByText(/Includes unsaved edits/).waitFor();
  };
  const climb = 'Climb the bell tower';
  const hide = 'Hide beneath the stairs';
  const reveal = 'The bell rope is tied to a wooden spoon.';
  const tower = () => dialog.getByText(reveal, { exact: true }).waitFor();

  await text.click();
  await page.keyboard.press('End');
  await press('Insert');
  await press('Reader choice');
  for (const [index, value] of [climb, hide].entries())
    await dialog.locator('[data-option-row]').nth(index).locator('textarea').first().fill(value);
  await outcome();
  await choose(row.locator('[data-outcome]'), 'Go to a chapter');
  await press('Create a chapter', row);
  await row.getByLabel('Placement title', { exact: true }).fill('The tower');
  await row.getByLabel('Opening text', { exact: true }).fill(reveal);
  await press('Add to Book', row);
  await row.getByText('Chapter added to the draft outline.', { exact: true }).waitFor();
  await rules();
  await enabled.locator('[data-add-rule]').click();
  await page.getByRole('menuitem', { name: 'Flag', exact: true }).click();
  await enabled.locator('[data-rule-key]').fill('curfew');
  await choose(flag, 'No');
  await press('Apply', dialog);

  await trial('Play from opening');
  await press(hide, dialog);
  await dialog.getByText('Ending', { exact: true }).waitFor();
  expect(await dialog.getByText(reveal, { exact: true }).count()).toBe(0);
  await press('Back to editing', dialog);
  await trial('Play from opening');
  await press(climb, dialog);
  await tower();
  await press('Back to editing', dialog);

  await (await reviewCommand(page, 'Play draft')).hover();
  await page.getByText('Route inspector', { exact: true }).last().click();
  await dialog.locator('summary').filter({ hasText: 'References' }).click();
  await dialog.getByRole('button', { name: /curfew = 0/ }).press('Enter');
  await enabled.locator('[data-rule-key]:focus').waitFor();
  await choose(flag, 'Yes');
  await press('Apply', dialog);
  await trial('Replay after edits');
  await dialog.getByText('Step 1 · Disabled by a condition', { exact: true }).waitFor();
  await press('Go to source', dialog);
  await enabled.locator('[data-rule-value]:focus').waitFor();
  expect(await flag.innerText()).toBe('Yes');
  await choose(flag, 'No');
  await press('Apply', dialog);
  await trial('Replay after edits');
  await tower();
  await press('Back to editing', dialog);
  await text.getByRole('button', { name: 'Edit choice', exact: true }).waitFor();
  expect(await text.innerText()).toContain(climb);
}
