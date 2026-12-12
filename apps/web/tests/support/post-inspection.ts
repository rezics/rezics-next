import { act } from 'react';

export async function openPostPanel(post: Element, name: string) {
  const { within } = await import('@testing-library/dom');
  const page = within(post.ownerDocument.body);
  const more = post.querySelector<HTMLButtonElement>('button[data-slot="content-action-trigger"]')!;
  await act(async () => more.click());
  const entry = await page.findByText(name, { selector: '[data-slot="menu-entry-label"]' });
  await act(async () => entry.click());
  return page.findByRole('dialog', { name });
}
