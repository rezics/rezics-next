import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Authenticator',
  component: VaultPreview,
  args: { page: 'totp', scenario: 'codes' },
} satisfies Meta<typeof VaultPreview>;

export const AllVaults: Story = {
  name: 'All vaults',
  parameters: {
    docs: {
      description: {
        story:
          'Search for GitHub to compare two accounts. One lives in Home and one belongs to North Quay Studio. Choose Design to see a login with a code alongside a standalone authenticator.',
      },
    },
  },
};
export const SharedCodes: Story = { name: 'Read-only book club', args: { scenario: 'codeReader' } };
export const NewAccount: Story = { name: 'First code', args: { scenario: 'noCodes' } };
export const TwoVersions: Story = { name: 'Conflicting setups', args: { scenario: 'codeConflict' } };
export const ManyAccounts: Story = { name: 'More than one page', args: { scenario: 'manyCodes' } };
