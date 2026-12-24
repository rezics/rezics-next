import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

export async function closeEditionDetails(canvas: HTMLElement, label: string) {
  const page = within(canvas.ownerDocument.body);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(page.queryByRole('dialog', { name: label })).toBeNull());
  // On phones, closing details can return to the action sheet.
  if (page.queryByRole('dialog', { name: m.report_more() })) await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(page.queryByRole('dialog', { name: m.report_more() })).toBeNull());
}
