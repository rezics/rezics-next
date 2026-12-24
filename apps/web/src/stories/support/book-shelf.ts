import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

/** A book with a saved state includes it in the button's visible and accessible label. */
export function collectionButtonName(label: string) {
  const name = m.library_subject_add_collection();
  return label === name || label.startsWith(name + ' ');
}

export async function openBookShelf({ canvasElement }: { canvasElement: HTMLElement }) {
  const name = m.library_subject_add_collection();
  const opener = await within(canvasElement).findByRole('button', { name: collectionButtonName });
  const portal = within(canvasElement.ownerDocument.body);
  await userEvent.click(opener);
  const panel = await portal.findByRole('dialog', { name });
  const state = await within(panel).findByRole('combobox', { name: m.library_subject_entry() });
  await waitFor(() => expect(state).toBeEnabled());
  return {
    state,
    panel,
    close: async () => {
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(opener).toHaveFocus());
    },
  };
}
