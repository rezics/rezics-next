import type { Meta } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { access, codes, items, text } from '../messages';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Authenticator/Rotating codes',
  id: 'authenticator',
  component: VaultPreview,
  args: { page: 'totp', scenario: 'codes' },
} satisfies Meta<typeof VaultPreview>;

export const AllVaults: Story = {
  name: 'Accounts across vaults',
  parameters: {
    docs: {
      description: {
        story:
          'Search for GitHub to compare two accounts. Sort by Vault and reverse the order to see Home and North Quay Studio swap places. Clear search and choose Design to see a login with a code alongside a standalone authenticator.',
      },
    },
  },
};
export const SharedCodes: Story = { name: 'Read-only codes', args: { scenario: 'codeReader' } };
export const NewAccount: Story = { name: 'No codes yet', args: { scenario: 'noCodes' } };
export const TwoVersions: Story = { name: 'Conflicting code setups', args: { scenario: 'codeConflict' } };
export const ManyAccounts: Story = { name: 'Paginated accounts', args: { scenario: 'manyCodes' } };

export const ChangedAccess: Story = {
  name: 'Access changes before saving',
  args: { scenario: 'accessChange' },
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: codes.add }));
    const form = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.type(await form.findByLabelText(items.title), 'Studio calendar');
    await userEvent.type(form.getByLabelText(items.seed), 'ONXW2ZLTMVRXEZLU');
    await userEvent.click(form.getByRole('button', { name: text.save }));
    await expect(await form.findByRole('alert')).toHaveTextContent(access.changeVault);
    await expect(form.getByRole('button', { name: text.save })).toBeDisabled();
    await expect(form.getByLabelText(items.title)).toHaveValue('Studio calendar');
  },
};
