import { expect, userEvent, waitFor, within } from 'storybook/test';

/** Scope the menu to the resource before switching to the portalled menu and dialog. */
export async function openResourceDetails(root: HTMLElement, label: string) {
  const details = [root, ...root.querySelectorAll<HTMLElement>('[data-slot="resource-details"]')].find(
    (element) => element.dataset.detailsLabel === label,
  );
  const more = details?.querySelector<HTMLButtonElement>('button[data-slot="content-action-trigger"]');
  if (!more) throw new Error(`Missing More menu for ${label}`);
  const page = within(root.ownerDocument.body);
  await userEvent.click(more);
  await userEvent.click(await page.findByText(label, { selector: '[data-slot="menu-entry-label"]' }));
  // The portal can be discoverable while the dialog is still transparent.
  const dialog = await page.findByRole('dialog', { name: label });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}
