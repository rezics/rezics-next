import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Access/Sharing', id: 'sharing', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const ManageItemAccess: Story = { name: 'Manage item access', args: { page: 'access' } };
export const EmergencyContacts: Story = {
  name: 'Emergency contacts',
  args: { scenario: 'emergency', page: 'settings' },
};
export const ReadOnlyRecipient: Story = {
  name: 'Read-only recipient',
  args: { scenario: 'reader' },
  play: openItem(/^Design archive/),
};
