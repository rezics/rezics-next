import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

export const phoneLibrary = () => window.matchMedia('(max-width: 767px)').matches;

export async function openLibraryMenu(canvas: HTMLElement, current: string) {
  const trigger = await within(canvas).findByRole('button', {
    name: `${phoneLibrary() ? current : m.library_more()} ${m.library_nav_selector()}`,
  });
  trigger.focus();
  await expect(trigger).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const dialog = await within(canvas.ownerDocument.body).findByRole('dialog', { name: m.library_nav_selector() });
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

export async function libraryShortcuts(canvas: HTMLElement, current: string) {
  if (phoneLibrary()) return openLibraryMenu(canvas, current);
  return waitFor(() => {
    const rail = canvas.querySelector<HTMLElement>('[data-library-navigation]');
    if (!rail) throw new Error('Library rail is missing');
    expect(rail).toBeVisible();
    return rail;
  });
}

export async function openShelfView(canvas: HTMLElement) {
  const trigger = await within(canvas).findByRole('button', { name: m.library_shelf_tools() });
  await userEvent.click(trigger);
  const dialog = await within(canvas.ownerDocument.body).findByRole('dialog', { name: m.library_shelf_tools() });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

export async function chooseShelfView(canvas: HTMLElement, label: string) {
  const view = await openShelfView(canvas);
  const choice = view.getByRole('button', { name: label });
  await userEvent.click(choice);
  await waitFor(() => expect(choice).toHaveAttribute('aria-pressed', 'true'));
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(within(canvas).getByRole('button', { name: m.library_shelf_tools() })).toHaveFocus());
}
