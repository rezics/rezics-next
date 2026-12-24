import type { Meta } from '@storybook/react-vite';
import { text } from '../messages';
import { VaultPreview, type Story } from './preview';

export default { title: 'Access/Profile recovery', id: 'onboarding', component: VaultPreview } satisfies Meta<
  typeof VaultPreview
>;

export const CheckSavedRecoveryCode: Story = {
  name: 'Wrong final digits',
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    for (const name of [text.newPassword, text.confirmPassword])
      await userEvent.type(await canvas.findByLabelText(name), 'sample for preview');
    await userEvent.click(canvas.getByRole('button', { name: text.create }));
    await userEvent.click(await canvas.findByRole('button', { name: text.kept }));
    await userEvent.type(await canvas.findByLabelText(text.lastFour), 'oops');
    await userEvent.click(canvas.getByRole('button', { name: text.confirmRecovery }));
    await canvas.findByRole('alert');
  },
};

export const RecoverWithOriginalAccount: Story = {
  name: 'Original account',
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.recoverSynced }));
  },
};

const openRecovery: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: text.useRecovery }));
};

export const RecoverAfterApproval: Story = {
  name: 'Approved device',
  args: { scenario: 'approved' },
  play: openRecovery,
};
export const RecoverLockedProfile: Story = { name: 'Locked profile', args: { scenario: 'locked' }, play: openRecovery };
export const RecoverFromBackup: Story = {
  name: 'Import a backup',
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.import }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: text.useRecovery }));
  },
};
