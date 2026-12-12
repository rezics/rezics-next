import type { Page } from 'playwright';

export async function waitForSignedInAccountMenu(page: Page): Promise<void> {
  // The desktop trigger mounts only for a signed-in account, even when the phone layout hides it.
  const signedInShell = page.locator('body').filter({ has: page.locator('#account-menu-button') });
  await signedInShell
    .locator('#account-menu-button:visible, #phone-account-menu-button:visible')
    .first()
    .waitFor({ state: 'visible' });
}

/** Open the signed-in account menu through its trigger in either responsive layout. */
export async function openAccountMenu(page: Page) {
  const menu = page.locator('#account-menu, #phone-account-menu');
  if (!(await menu.isVisible())) {
    await waitForSignedInAccountMenu(page);
    await page.locator('#account-menu-button:visible, #phone-account-menu-button:visible').first().click();
  }
  await menu.waitFor({ state: 'visible' });
  return menu;
}

/** Dismiss the menu and wait for its portal content to unmount. */
export async function closeAccountMenu(page: Page): Promise<void> {
  const menu = page.locator('#account-menu, #phone-account-menu');
  if (await menu.count()) await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
}
