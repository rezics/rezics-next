import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

export async function openModerationTasks(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const phone = window.matchMedia('(max-width: 767px)').matches;
  if (phone) await userEvent.click(canvas.getByRole('button', { name: m.shell_open_navigation() }));
  else {
    const expand = canvas.queryByRole('button', { name: m.shell_expand_navigation() });
    if (expand) await userEvent.click(expand);
  }
  const body = canvasElement.ownerDocument.body;
  const region = await within(body).findByRole('region', { name: m.moderation_tabs_label() });
  await expect(body.querySelectorAll('[data-shell-context-navigation]')).toHaveLength(1);
  await expect(region.closest('nav')?.querySelector('[data-shell-primary-links]')).toBeNull();
  await expect(region.querySelectorAll('a[aria-current="page"]')).toHaveLength(1);
  return within(region);
}
