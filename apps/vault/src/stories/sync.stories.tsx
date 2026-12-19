import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Sync', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const PairedDevices: Story = { args: { page: 'settings' } };
export const OfflineEdits: Story = { args: { scenario: 'offline' } };
export const FirstDownload: Story = { args: { scenario: 'downloading' } };
export const InterruptedDownload: Story = { args: { scenario: 'interrupted' } };
export const TwoConflictingEdits: Story = {
  args: { scenario: 'conflict', page: 'conflicts' },
  play: openItem(/^Studio mail/),
};
export const PasswordReview: Story = { args: { scenario: 'password' } };
export const RevokedDevice: Story = { args: { scenario: 'revoked', page: 'settings' } };
export const AutomaticBackups: Story = { args: { page: 'settings', backups: 'scheduled' } };
export const LostFolderAccess: Story = { args: { page: 'settings', backups: 'permission' } };
export const ManualBackupOnly: Story = { args: { page: 'settings', backups: 'unavailable' } };
