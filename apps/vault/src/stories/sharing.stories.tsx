import type { Meta } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { access } from '../messages';
import { sampleRecipient } from './fixture';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Access/Sharing', id: 'sharing', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const ManageItemAccess: Story = { name: 'Manage item access', args: { page: 'access' } };
export const ExistingRecipient: Story = {
  name: 'Share again with an existing recipient',
  args: { page: 'access' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('checkbox', { name: access.allowWrite }));
    await userEvent.click(canvas.getByRole('checkbox', { name: access.includeHistory }));
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: access.scope }), 'vault');
    await userEvent.click(canvas.getByRole('button', { name: access.reuse }));
    await expect(canvas.getByRole('combobox', { name: access.choose })).toHaveValue(sampleRecipient);
    await expect(canvas.getByRole('combobox', { name: access.scope })).toHaveValue('');
    await expect(canvas.getByRole('checkbox', { name: access.allowWrite })).not.toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: access.includeHistory })).not.toBeChecked();
    await expect(canvas.getByRole('button', { name: access.review })).toBeDisabled();
  },
};
export const EmergencyContacts: Story = {
  name: 'Emergency contacts',
  args: { scenario: 'emergency', page: 'settings' },
};
export const ReadOnlyRecipient: Story = {
  name: 'Read-only recipient',
  args: { scenario: 'reader' },
  play: openItem(/^Design archive/),
};

export const SameNameLogins: Story = {
  name: 'Share the archive login',
  args: { page: 'access', scenario: 'similar' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('combobox', { name: access.scope });
    const known = canvas.queryByRole('combobox', { name: access.choose });
    if (known) await userEvent.selectOptions(known, 'new');
    await userEvent.type(await canvas.findByLabelText(access.recipient), sampleRecipient);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: access.scope }),
      canvas.getByRole('option', { name: /Studio mail.*archive.example.invalid/ }),
    );
  },
};

export const ChangedLogin: Story = {
  name: 'Item changes during review',
  args: { page: 'access', scenario: 'changingShare' },
  play: async (context) => {
    await SameNameLogins.play!(context);
    const { canvas, userEvent, canvasElement } = context;
    await userEvent.click(canvas.getByRole('button', { name: access.review }));
    const form = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(await form.findByRole('alert')).toHaveTextContent(access.targetChanged);
    await expect(form.getByRole('button', { name: access.grant })).toBeDisabled();
  },
};
