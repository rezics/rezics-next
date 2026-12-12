import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function openPostDetails(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body);
  const [more] = await within(canvasElement).findAllByRole('button', { name: m.report_more() });
  await expect(page.queryByRole('dialog', { name: m.conversation_post_details() })).toBeNull();
  more!.focus();
  await userEvent.keyboard('{Enter}');
  const entry = await page.findByText(m.conversation_post_details(), { selector: '[data-slot="menu-entry-label"]' });
  await userEvent.click(entry);
  return within(await page.findByRole('dialog', { name: m.conversation_post_details() }));
}
