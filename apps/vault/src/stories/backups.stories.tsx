import type { Meta } from '@storybook/react-vite';
import { automatic } from '../messages';
import { VaultPreview, type Story } from './preview';

export default { title: 'Devices/Backups', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

const showBackup =
  (label: string): NonNullable<Story['play']> =>
  async ({ canvas }) => {
    const target = await canvas.findByText(label);
    target.scrollIntoView({ block: 'center' });
  };

export const AutomaticBackups: Story = {
  name: 'Scheduled backups',
  args: { page: 'settings', backups: 'scheduled' },
  play: showBackup(automatic.interval),
};
export const LostFolderAccess: Story = {
  name: 'Folder permission lost',
  args: { page: 'settings', backups: 'permission' },
  play: showBackup(automatic.permission),
};
export const ManualBackupOnly: Story = {
  name: 'Manual backup only',
  args: { page: 'settings', backups: 'unavailable' },
  play: showBackup(automatic.unsupported),
};
