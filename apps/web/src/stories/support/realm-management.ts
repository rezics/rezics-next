import { userEvent, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function managementNavigation(canvas: HTMLElement) {
  const body = within(canvas.ownerDocument.body);
  const existing = body.queryByRole('region', { name: m.rw_realm_manage() });
  if (existing) return within(existing);
  const trigger =
    body.queryByRole('button', { name: m.shell_open_navigation() }) ??
    body.queryByRole('button', { name: m.shell_expand_navigation() });
  if (trigger) await userEvent.click(trigger);
  return within(await body.findByRole('region', { name: m.rw_realm_manage() }));
}
