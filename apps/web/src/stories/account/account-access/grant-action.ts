import { waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';

/** Both presentations mount in a portal. A transfer button in the editor must never stand in for the menu action. */
export function findGrantAction(name: string) {
  const body = within(document.body);
  return waitFor(() => {
    const sheet = body.queryByRole('dialog', { name: (label) => label.startsWith(m.access_grant_actions()) });
    if (sheet) return within(sheet).getByRole('button', { name });
    return within(body.getByRole('menu')).getByRole('menuitem', { name });
  });
}
