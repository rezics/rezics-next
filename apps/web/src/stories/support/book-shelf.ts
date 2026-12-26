import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export async function bookShelfState({ canvasElement }: { canvasElement: HTMLElement }) {
  const state = await within(canvasElement).findByRole('combobox', { name: m.library_subject_entry() });
  await waitFor(() => expect(state).toBeEnabled());
  return state;
}

/** Enter the guarded action, inspect both account destinations and dismiss without leaving the reader. */
export async function visitGuestShelf(scope: HTMLElement, returnTo: string, dialogName = m.library_subject_sign_in()) {
  const trigger = await waitFor(() => {
    const button = scope.querySelector<HTMLButtonElement>('button[data-library-sign-in]');
    if (!button) throw new Error('Expected an admitted shelf action');
    return button;
  });
  const label =
    trigger.dataset.librarySignIn === 'collection' ? m.library_subject_add_collection() : m.library_subject_add();
  await expect(trigger).toHaveAccessibleName(label);
  await expect(trigger).toBeVisible();
  await expect(scope.querySelector('[data-slot="library-primary-actions"] a[href^="/auth/"]')).toBeNull();
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  const dialog = await within(scope.ownerDocument.body).findByRole('dialog', { name: dialogName });
  const signIn = within(dialog).getByRole('link', { name: m.account_sign_in() });
  const signUp = within(dialog).getByRole('link', { name: m.account_action_create_account() });
  const { pathname, search } = new URL(returnTo, 'https://rezics.invalid');
  const href = `/auth/sign-in?return_to=${encodeURIComponent(pathname + search)}`;
  await waitFor(() => expect(signIn).toBeVisible());
  await expect(signIn).toHaveAttribute('href', href);
  await expect(signUp).toHaveAttribute('href', href + '&screen=signup');
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  return trigger;
}

/** Enter through the same Collections trigger even when this Subject has no status profile. */
export async function openPrivateLabels({ canvasElement }: { canvasElement: HTMLElement }) {
  const opener = await within(canvasElement).findByRole('button', { name: m.library_subject_add_collection() });
  const portal = within(canvasElement.ownerDocument.body);
  await expect(canvasElement.querySelector('[data-subject-labels]')).toBeNull();
  await userEvent.click(opener);
  const panel = await portal.findByRole('dialog', { name: m.library_subject_add_collection() });
  const menu = within(panel);
  const labels = await menu.findByRole('button', { name: (name) => name.startsWith(m.library_labels_heading()) });
  await userEvent.click(labels);
  const controls = await waitFor(() => {
    const node = panel.querySelector<HTMLElement>('[data-subject-labels]');
    if (!node) throw new Error('Expected the private label choices');
    return node;
  });
  await expect(controls).toBeVisible();
  return { opener, panel, controls, menu };
}
