import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';

/** The first choice lives in the row menu. Subsequent choices are direct row actions. */
export async function chooseEdition(canvasElement: HTMLElement, id: string) {
  const row = await waitFor(() => {
    const link = canvasElement.querySelector<HTMLElement>(
      `[data-slot="edition-list"] [data-slot="edition-row"] a[href*="/subjects/${id}/"]`,
    );
    expect(link).toBeVisible();
    return link!.closest<HTMLElement>('[data-slot="edition-row"]')!;
  });
  const item = within(row);
  const action = item.queryByRole('button', { name: m.literary_edition_keep() });
  if (action) await userEvent.click(action);
  else {
    await userEvent.click(item.getByRole('button', { name: (name) => name.includes(m.report_more()) }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByText(m.literary_edition_keep()));
  }
  await waitFor(() =>
    expect(item.getByRole('button', { name: m.literary_edition_remove() })).toHaveAttribute('aria-pressed', 'true'),
  );
}

export async function compareEditions(canvasElement: HTMLElement, ids: string[]) {
  for (const id of ids) await chooseEdition(canvasElement, id);
  const open = within(canvasElement).getByRole('button', { name: m.literary_edition_view_compare() });
  await expect(open).toBeEnabled();
  await userEvent.click(open);
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
    name: m.literary_reader_editions(),
  });
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}
