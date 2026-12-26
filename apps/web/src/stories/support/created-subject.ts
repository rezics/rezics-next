import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function inspectCreatedSubject(canvas: ReturnType<typeof within>) {
  const receipt = within(canvas.getByRole('region', { name: m.catalogue_create_created() }));
  const copy = receipt.getByRole('button', { name: (name) => name.startsWith(m.resource_id_copy()) });
  const page = within(copy.ownerDocument.body);
  await userEvent.hover(copy);
  const tip = await page.findByRole('tooltip');
  const exact = within(tip).getByText(/^[0-9a-f-]{36}$/i);
  await waitFor(() => expect(exact).toBeVisible());
  const id = exact.textContent!;
  await userEvent.unhover(copy);
  await userEvent.keyboard('{Escape}');
  return id;
}
