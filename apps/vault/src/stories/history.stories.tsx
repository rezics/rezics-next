import { expect, within } from 'storybook/test';
import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Devices/History',
  id: 'history',
  component: VaultPreview,
  args: { page: 'history' },
} satisfies Meta<typeof VaultPreview>;

export const PendingRevisions: Story = { name: 'Pending revisions', args: { scenario: 'offline' } };
function chooseChange(sequence: number): NonNullable<Story['play']> {
  return async ({ canvas, canvasElement, userEvent }) => {
    const title = await canvas.findByText('Saved changes', { selector: 'h2' });
    const name = new RegExp('#' + sequence + ' ·');
    if (title.getClientRects().length) await userEvent.click(await canvas.findByRole('button', { name }));
    else {
      await userEvent.click(await canvas.findByRole('combobox', { name: /^Commit/ }));
      await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name }));
    }
    await canvas.findByRole('button', { name: 'Review undo' });
  };
}
export const BeforePasswordRotation: Story = {
  name: 'Before password rotation',
  play: chooseChange(8),
};

export const CompareChanges: Story = {
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await chooseChange(8)(context);
    const { canvas, userEvent } = context;
    const mail = within(
      (await canvas.findByRole('checkbox', { name: 'Select for restore Studio mail' })).closest('li')!,
    );
    const printer = within(
      canvas.getByRole('checkbox', { name: 'Select for restore Old printer setup' }).closest('li')!,
    );
    await userEvent.click(mail.getByRole('button', { name: 'Compare versions' }));
    await mail.findByRole('heading', { name: 'At this commit' });
    await userEvent.click(printer.getByRole('button', { name: 'Compare versions' }));
    const second = await printer.findByRole('heading', { name: 'At this commit' });
    await userEvent.click(mail.getByRole('button', { name: 'Hide versions' }));
    await expect(second).toBeVisible();
  },
};

export const RestoreNotes: Story = {
  name: 'Restore the old notes and keep the current title',
  args: { scenario: 'restoreFields' },
  play: async (context) => {
    await chooseChange(10)(context);
    const { canvas, userEvent } = context;
    const choice = await canvas.findByRole('checkbox', { name: 'Select for restore Studio mail' });
    const row = within(choice.closest('li')!);
    await userEvent.click(row.getByRole('button', { name: 'Compare versions' }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'Notes' }));
    await canvas.findByRole('button', { name: 'Review fields (1)' });
  },
};

export const LaterReader: Story = {
  name: 'Review a restored value with new readers',
  args: { scenario: 'laterReader' },
  play: async (context) => {
    await chooseChange(8)(context);
    const { canvas, canvasElement, userEvent } = context;
    await userEvent.click(await canvas.findByRole('checkbox', { name: /Select for restore Studio mail/ }));
    await userEvent.click(await canvas.findByRole('button', { name: /Restore selected/ }));
    await within(canvasElement.ownerDocument.body).findByText('Who can read the restored values');
  },
};

export const UndoImport: Story = {
  name: 'Undo a batch after later edits',
  args: { scenario: 'undoImport' },
  play: async (context) => {
    await chooseChange(11)(context);
    await context.canvas.findByRole('heading', { name: '300 items changed' });
    await context.userEvent.click(await context.canvas.findByRole('button', { name: 'Review undo' }));
    await within(context.canvasElement.ownerDocument.body).findByText('Changes to save · 298');
  },
};
