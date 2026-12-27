import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function openConversationTool(post: HTMLElement, label = m.conversation_show_reply_chain()) {
  const more = await within(post).findByRole('button', {
    name: (name) => name === m.report_more() || name.startsWith(m.report_more() + ': '),
  });
  await userEvent.click(more);
  const entry = await within(post.ownerDocument.body).findByText(label, { selector: '[data-slot="menu-entry-label"]' });
  // Opening the touch sheet replaces the initial dropdown trigger. Follow the live return target.
  const trigger = more.isConnected
    ? more
    : post.querySelector<HTMLButtonElement>('[data-slot="content-action-trigger"]');
  if (!trigger) throw new Error('Missing the post actions trigger');
  await userEvent.click(entry);
  return trigger;
}

export async function openPostDetails(canvasElement: HTMLElement) {
  return openPanel(canvasElement, m.report_more(), m.conversation_post_details());
}

export async function openRevisionDetails(canvasElement: HTMLElement) {
  return openPanel(canvasElement, m.thread_content_more_actions(), m.thread_provenance_heading());
}

async function openPanel(canvasElement: HTMLElement, action: string, title: string) {
  const page = within(canvasElement.ownerDocument.body);
  const [more] = await within(canvasElement).findAllByRole('button', {
    name: (name) => name === action || name.startsWith(`${action}: `),
  });
  await expect(page.queryByRole('dialog', { name: title })).toBeNull();
  more!.focus();
  await userEvent.keyboard('{Enter}');
  const entry = await page.findByText(title, { selector: '[data-slot="menu-entry-label"]' });
  await userEvent.click(entry);
  const panel = await page.findByRole('dialog', { name: title });
  await waitFor(() => expect(panel).toBeVisible());
  return within(panel);
}
