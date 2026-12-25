import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import { openResourceDetails } from './resource-details';

export async function inspectCorrectionIdentity(canvasElement: HTMLElement, id: string, type: string) {
  const reference = await waitFor(() => {
    const button = canvasElement.querySelector<HTMLButtonElement>(
      `[data-details-label="${m.specialist_identity_reference()}"] button`,
    );
    if (!button) throw new Error('Missing correction details');
    return button;
  });
  const identity = reference.closest('article')!;
  const heading = identity.querySelector('h1 a, h2 a, h2')!;
  await expect(heading).toBeVisible();
  await expect(heading.compareDocumentPosition(reference) & 4).toBeTruthy();
  reference.focus();
  await userEvent.tab();
  await userEvent.tab({ shift: true });
  await expect(reference).toHaveFocus();
  await openResourceDetails(canvasElement, m.specialist_identity_reference());
  const details = within(canvasElement.ownerDocument.body).getByRole('dialog', {
    name: m.specialist_identity_reference(),
  });
  const identityPanel = within(details);
  await expect(identityPanel.getByText(type)).toBeVisible();
  const exact = identityPanel.getByText(id);
  await expect(exact).not.toBeVisible();
  await userEvent.click(identityPanel.getByTitle(m.resource_id_inspect()));
  await expect(exact).toBeVisible();
  await expect(within(details).getByText(m.specialist_identity_names())).toBeVisible();
  for (const element of [identity, heading, reference, ...details.querySelectorAll<HTMLElement>('dd')]) {
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
  }
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(reference).toHaveFocus());
}
