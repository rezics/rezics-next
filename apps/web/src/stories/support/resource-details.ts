import { expect, userEvent, waitFor, within } from 'storybook/test';

/** Scope the trigger to its resource. Only a shared action menu requires a second selection. */
export async function openResourceDetails(root: HTMLElement, label: string) {
  const details = [root, ...root.querySelectorAll<HTMLElement>('[data-slot="resource-details"]')].find(
    (element) => element.dataset.detailsLabel === label,
  );
  const trigger = details?.querySelector<HTMLButtonElement>('button[data-slot="content-action-trigger"]');
  if (!trigger) throw new Error(`Missing details trigger for ${label}`);
  const page = within(root.ownerDocument.body);
  const direct = trigger.hasAttribute('data-opens-details');
  await userEvent.click(trigger);
  if (!direct) await userEvent.click(await page.findByText(label, { selector: '[data-slot="menu-entry-label"]' }));
  // The portal can be discoverable while the dialog is still transparent.
  const dialog = await page.findByRole('dialog', { name: label });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}
