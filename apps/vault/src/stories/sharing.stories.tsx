import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Sharing', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const ManageItemAccess: Story = { args: { page: 'access' } };
export const EmergencyContacts: Story = { args: { scenario: 'emergency', page: 'settings' } };
export const ReadOnlyRecipient: Story = { args: { scenario: 'reader' }, play: openItem(/^Design archive/) };
