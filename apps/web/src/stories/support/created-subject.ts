import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function inspectCreatedSubject(canvas: ReturnType<typeof within>) {
  const receipt = within(canvas.getByRole('region', { name: m.catalogue_create_created() }));
  const inspect = receipt.getByRole('button', { name: new RegExp(m.resource_id_inspect()) });
  await expect(inspect).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(inspect);
  const exact = receipt.getByText(/^[0-9a-f-]{36}$/i);
  await expect(exact).toBeVisible();
  await userEvent.click(inspect);
  await expect(exact).not.toBeVisible();
  return exact.textContent!;
}
