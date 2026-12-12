import type { Locator } from 'playwright';
import { expect } from 'playwright/test';

/** A select may open alongside another list or a popup that is still closing. */
export async function openBrowserSelect(trigger: Locator): Promise<Locator> {
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  await expect(trigger).toHaveAttribute('aria-controls', /\S/);
  const id = await trigger.getAttribute('aria-controls');
  if (!id) throw new Error('The open Select lost its listbox');
  const list = trigger.page().locator(`[role="listbox"][id=${JSON.stringify(id)}]`);
  await list.waitFor({ state: 'visible' });
  return list;
}

export async function chooseBrowserSelect(trigger: Locator, name: string | RegExp): Promise<void> {
  const list = await openBrowserSelect(trigger);
  await list.getByRole('option', { name, exact: typeof name === 'string' }).click();
}
