import type { Page } from 'playwright';

/** The full-page bar lives in the product header. A writer opened in place keeps it in Studio. */
export function documentBar(page: Page) {
  return page.getByRole('group', { name: 'Document views', exact: true });
}

export async function reviewCommand(page: Page, name: string) {
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  return page.getByRole('menuitem', { name, exact: true });
}

export async function applyPlacementTitle(page: Page, title: string) {
  await (await reviewCommand(page, 'Placement title')).click();
  const dialog = page.getByRole('dialog', { name: 'Placement title', exact: true });
  await dialog.getByLabel('Placement title', { exact: true }).fill(title);
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
}
