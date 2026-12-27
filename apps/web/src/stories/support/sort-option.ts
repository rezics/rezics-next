import { userEvent, waitFor, within } from 'storybook/test';

/** Desktop menus and touch sheets expose the same choice through different radio roles. */
export async function chooseSortOption(trigger: HTMLElement, name: string) {
  const body = trigger.ownerDocument.body;
  const choices = within(body);
  await userEvent.click(trigger);
  const option = await waitFor(
    () => choices.queryByRole('menuitemradio', { name }) ?? choices.getByRole('radio', { name }),
    { container: body },
  );
  await userEvent.click(option);
  await waitFor(
    () => {
      if (option.isConnected) throw new Error('Waiting for the sort menu to close');
    },
    { container: body },
  );
}
