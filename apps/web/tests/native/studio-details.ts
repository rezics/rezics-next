import type { Locator } from 'playwright';

/** Inspect the exact operands through the same menu and dialog an author opens. */
export async function inspectStudioDetails(scope: Locator, values: string[], label = 'Exact document version') {
  const page = scope.page();
  await scope.locator(`[data-slot="resource-details"][data-details-label="${label}"] button`).click();
  await page.locator('[data-slot="menu-entry-label"]').and(page.getByText(label, { exact: true })).click();
  const dialog = page.getByRole('dialog', { name: label, exact: true });
  for (const value of values) await dialog.getByText(value, { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}
