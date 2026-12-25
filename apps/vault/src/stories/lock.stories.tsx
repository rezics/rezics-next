import { expect, within } from 'storybook/test';
import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Items/Interrupted editing',
  component: VaultPreview,
  args: { scenario: 'similar', page: 'logins' },
} satisfies Meta<typeof VaultPreview>;

export const AfterLock: Story = {
  name: 'Return to logins after device lock',
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'New item' }));
    const dialog = within(await body.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Title'), 'Unfinished login');
    await userEvent.click(dialog.getByRole('button', { name: 'Generate password' }));
    if (args.scenario === 'pausedProfile') {
      await userEvent.click(dialog.getByRole('checkbox', { name: /Save to Vault profile Personal/ }));
      await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
    }
    canvasElement.ownerDocument.defaultView!.dispatchEvent(new Event('vault:device-lock'));
    await expect(body.queryByRole('dialog')).toBeNull();
    await userEvent.type(await canvas.findByLabelText('Master password'), 'fictional');
    await userEvent.click(canvas.getByRole('button', { name: 'Unlock' }));
    await expect(await canvas.findByText('Vault locked while you were editing.')).toBeVisible();
    await expect(body.queryByText('Unfinished login')).toBeNull();
  },
};

export const PausedSync: Story = {
  name: 'Recheck the original profile after an interruption',
  args: { scenario: 'pausedProfile' },
  play: async (context) => {
    await AfterLock.play!(context);
    const { canvas, userEvent, canvasElement } = context;
    await userEvent.click(await canvas.findByRole('button', { name: 'New item' }));
    const editor = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(editor.getByLabelText('Title')).toHaveValue('');
    await expect(editor.getByLabelText('Secret')).toHaveValue('');
    await expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(editor.getByRole('checkbox', { name: /Save to Vault profile Personal/ })).not.toBeChecked();
  },
};
