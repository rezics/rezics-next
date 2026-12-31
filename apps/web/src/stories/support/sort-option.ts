import { userEvent, waitFor, within } from 'storybook/test';

export async function chooseSortOption(trigger: HTMLElement, name: string) {
  const body = trigger.ownerDocument.body;
  const choices = within(body);
  await userEvent.click(trigger);
  const option = await choices.findByRole('menuitemradio', { name });
  await userEvent.click(option);
  await waitFor(
    () => {
      if (option.isConnected) throw new Error('Waiting for the sort menu to close');
    },
    { container: body },
  );
}
