import type { Meta } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { access, items } from '../messages';
import { SnapshotWriters } from '../browser-workspace';
import { sampleRecipient } from './fixture';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Access/Sharing', id: 'sharing', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const ManageItemAccess: Story = { name: 'Manage item access', args: { page: 'access' } };
export const ManyItems: Story = {
  name: 'Same item name on two pages',
  args: { page: 'access', scenario: 'manyLabels' },
  parameters: {
    docs: {
      description: {
        story:
          'Open Share and compare Brief 08 on the first two pages. Choose the second one, reopen Share and search for the other reference. Close without changing the selection.',
      },
    },
  },
};
export const ExistingRecipient: Story = {
  name: 'Share again with an existing recipient',
  args: { page: 'access' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('checkbox', { name: access.allowWrite }));
    await userEvent.click(canvas.getByRole('checkbox', { name: access.includeHistory }));
    await userEvent.click(canvas.getByRole('combobox', { name: access.scope }));
    await userEvent.click(await body.findByRole('option', { name: access.whole }));
    await userEvent.click(canvas.getByRole('button', { name: access.reuse }));
    const recipient = canvas.getByRole('combobox', { name: access.choose });
    await expect(new FormData(recipient.closest('form')!).get('id')).toBe(sampleRecipient);
    await expect(canvas.getByRole('combobox', { name: access.scope })).toHaveTextContent(access.select);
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
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const scope = await canvas.findByRole('button', { name: access.scope + ' ' + access.select });
    const known = canvas.queryByRole('combobox', { name: access.choose });
    if (known) {
      await userEvent.click(known);
      await userEvent.click(await body.findByRole('option', { name: access.another }));
    }
    await userEvent.type(await canvas.findByLabelText(access.recipient), sampleRecipient);
    await userEvent.click(scope);
    const picker = within(await body.findByRole('dialog', { name: access.scope }));
    await userEvent.type(await picker.findByRole('searchbox', { name: items.search }), 'archive.example.invalid');
    await userEvent.click(await picker.findByRole('button', { name: /Studio mail.*archive.example.invalid/ }));
    await waitFor(() => expect(body.queryByRole('dialog', { name: access.scope })).toBeNull());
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

export const FollowSnapshot: Story = {
  name: 'Check editors before following a snapshot',
  render: () => (
    <div className="mx-auto max-w-2xl p-5">
      <SnapshotWriters writers={['00000003-15ce-4000-8000-000000000000', sampleRecipient]} profile={sampleRecipient} />
    </div>
  ),
};
