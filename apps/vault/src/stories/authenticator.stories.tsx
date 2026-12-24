import type { Meta } from '@storybook/react-vite';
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
          'Search for GitHub to compare two accounts. One lives in Home and one belongs to North Quay Studio. Choose Design to see a login with a code alongside a standalone authenticator.',
      },
    },
  },
};
export const SharedCodes: Story = { name: 'Read-only codes', args: { scenario: 'codeReader' } };
export const NewAccount: Story = { name: 'No codes yet', args: { scenario: 'noCodes' } };
export const TwoVersions: Story = { name: 'Conflicting code setups', args: { scenario: 'codeConflict' } };
export const ManyAccounts: Story = { name: 'Paginated accounts', args: { scenario: 'manyCodes' } };
