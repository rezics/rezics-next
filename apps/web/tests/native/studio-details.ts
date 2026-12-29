import type { Locator, Page } from 'playwright';

/** The writer shows a relative save time beside its status. The preview has a separate timestamp. */
export function studioDraftSaved(page: Page, title: string) {
  return page
    .getByRole('group', { name: title, exact: true })
    .getByRole('status')
    .filter({ hasText: /^Draft saved privately\.\s/u, has: page.locator('time[datetime]') });
}

/** Inspect the exact operands in the same dialog an author opens. */
export async function inspectStudioDetails(
  scope: Locator,
  values: string[] | Record<string, string>,
  label = 'Exact document version',
) {
  const page = scope.page();
  await scope.locator(`[data-slot="resource-details"][data-details-label="${label}"] button`).click();
  const dialog = page.getByRole('dialog', { name: label, exact: true });
  if (Array.isArray(values)) {
    for (const value of values) await dialog.getByText(value, { exact: true }).waitFor();
  } else {
    for (const [field, value] of Object.entries(values)) {
      const term = dialog.locator('dt').and(dialog.getByText(field, { exact: true }));
      await term.waitFor();
      await term.locator('xpath=following-sibling::dd[1]').getByText(value, { exact: true }).waitFor();
    }
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}
