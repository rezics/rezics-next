import { expect, within } from 'storybook/test';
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
export const ReplacementFailed: Story = {
  name: 'First save failed in the new folder',
  args: { page: 'settings', backups: 'replace' },
  play: showBackup(automatic.write),
};
export const PickerRejected: Story = {
  name: 'Current folder retained when selection fails',
  args: { page: 'settings', backups: 'picker' },
  play: async ({ canvas }) => {
    const feedback = await canvas.findByText(automatic.unchanged);
    feedback.scrollIntoView({ block: 'center' });
    await expect(canvas.getByRole('button', { name: automatic.allow })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: 'Try again' })).toBeNull();
  },
};
export const StaleFolder: Story = {
  name: 'Another window turned off backups',
  args: { page: 'settings', backups: 'changed' },
  play: showBackup(automatic.changed),
};
export const ManualBackupOnly: Story = {
  name: 'Manual backup only',
  args: { page: 'settings', backups: 'unavailable' },
  play: showBackup(automatic.unsupported),
};

export const CheckBackup: Story = {
  name: 'Verify an offline copy before device loss',
  args: { page: 'settings', scenario: 'localProfile', backups: 'unavailable' },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Backups' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Check backup' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const chooser = dialog.getByLabelText('Encrypted backup');
    if (!(chooser instanceof HTMLInputElement)) throw Error('Expected a backup file input.');
    const sample = new DataTransfer();
    sample.items.add(new File([], 'storybook-sample.json'));
    chooser.files = sample.files;
    chooser.dispatchEvent(new Event('change', { bubbles: true }));
    await expect(await dialog.findByText('Backup verified for this profile')).toBeVisible();
    const partial = new DataTransfer();
    partial.items.add(new File([], 'storybook-partial.json'));
    chooser.files = partial.files;
    chooser.dispatchEvent(new Event('change', { bubbles: true }));
    await expect(await dialog.findByText(/This backup looks incomplete/)).toBeVisible();
    await expect(dialog.queryByText('Backup verified for this profile')).toBeNull();
  },
};
