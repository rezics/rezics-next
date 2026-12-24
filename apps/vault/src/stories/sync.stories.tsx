import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Devices/Sync', id: 'sync', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const PairedDevices: Story = { name: 'Paired devices', args: { page: 'settings' } };
export const OfflineEdits: Story = { name: 'Offline edits', args: { scenario: 'offline' } };
export const FirstDownload: Story = { name: 'First download', args: { scenario: 'downloading' } };
export const InterruptedDownload: Story = { name: 'Interrupted download', args: { scenario: 'interrupted' } };
export const TwoConflictingEdits: Story = {
  name: 'Two conflicting edits',
  args: { scenario: 'conflict', page: 'conflicts' },
  play: openItem(/^Studio mail/),
};
export const PasswordReview: Story = { name: 'Password review', args: { scenario: 'password' } };
export const RevokedDevice: Story = { name: 'Revoked device', args: { scenario: 'revoked', page: 'settings' } };
