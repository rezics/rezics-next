import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import { openResourceDetails } from './resource-details';

export async function inspectCorrectionIdentity(canvasElement: HTMLElement, id: string, type: string) {
  const canvas = within(canvasElement);
  const scope = await canvas.findByText(m.specialist_identity_scope());
  const identity = scope.parentElement!;
  const heading = identity.querySelector('h2')!;
  const reference = canvasElement.querySelector<HTMLButtonElement>(
    `[data-details-label="${m.specialist_identity_reference()}"] button`,
  )!;
  await expect(heading).toBeVisible();
  await expect(heading.compareDocumentPosition(reference) & 4).toBeTruthy();
  reference.focus();
  await userEvent.tab();
  await userEvent.tab({ shift: true });
  await expect(reference).toHaveFocus();
  for (let attempt = 0; attempt < 3; attempt++) {
    await openResourceDetails(canvasElement, m.specialist_identity_reference());
    const details = within(canvasElement.ownerDocument.body).getByRole('dialog', {
      name: m.specialist_identity_reference(),
    });
    await expect(Array.from(details.querySelectorAll('code'), (code) => code.textContent)).toEqual([id, type]);
    for (const element of [identity, heading, reference, ...details.querySelectorAll<HTMLElement>('dd')]) {
      await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
    }
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(reference).toHaveFocus());
  }
  const names = canvas.getByText(m.specialist_identity_names(), { selector: 'summary' });
  await userEvent.click(names);
  for (const text of names.closest('details')!.querySelectorAll<HTMLElement>('dd')) {
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth + 1);
    await expect(text.className).not.toMatch(/truncate|line-clamp/);
  }
}
