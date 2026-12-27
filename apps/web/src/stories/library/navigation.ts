import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';

export const phoneLibrary = () => window.matchMedia('(max-width: 767px)').matches;

export function privateCollectionHref(id: string, directory = `/${getLocale()}/library/collections`) {
  return `/${getLocale()}/collections/${encodeURIComponent(id)}?returnTo=${encodeURIComponent(directory)}`;
}

export async function openLibraryMenu(canvas: HTMLElement, current: string) {
  const trigger = await within(canvas).findByRole('button', {
    name: `${current} ${m.library_nav_selector()}`,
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
  const trigger = await within(canvas).findByRole('button', { name: m.library_view() });
  await userEvent.click(trigger);
  const dialog = await within(canvas.ownerDocument.body).findByRole('dialog', { name: m.library_view() });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

export async function chooseShelfView(canvas: HTMLElement, label: string) {
  const view = await openShelfView(canvas);
  const choice = view.getByRole('radio', { name: label });
  await userEvent.click(choice);
  await waitFor(() => expect(choice).not.toBeInTheDocument());
  await waitFor(() => expect(within(canvas).getByRole('button', { name: m.library_view() })).toHaveFocus());
}
