import type { Meta } from '@storybook/react-vite';
import { text } from '../messages';
import { VaultPreview, type Story } from './preview';

export default { title: 'Onboarding', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const CreateLocalProfile: Story = { args: { scenario: 'new' } };
export const FirstVault: Story = { args: { scenario: 'empty' } };
export const LockedDevice: Story = { args: { scenario: 'locked' } };

export const CheckSavedRecoveryCode: Story = {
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
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.recoverSynced }));
  },
};

const openRecovery: NonNullable<Story['play']> = async ({ canvas, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: text.useRecovery }));
};

export const RecoverAfterApproval: Story = { args: { scenario: 'approved' }, play: openRecovery };
export const RecoverLockedProfile: Story = { args: { scenario: 'locked' }, play: openRecovery };
export const RecoverFromBackup: Story = {
  args: { scenario: 'new' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: text.import }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: text.useRecovery }));
  },
};
