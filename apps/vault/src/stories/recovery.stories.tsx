import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';
import { within } from 'storybook/test';
import { recovery } from '../messages';

export default { title: 'Recovery', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const RegisterDevice: Story = {
  args: { page: 'settings' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: recovery.enroll }));
  },
};
export const CompareDevices: Story = { args: { scenario: 'assist' } };
export const ReviewRequest: Story = {
  args: { scenario: 'recovery' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: recovery.request }));
    await userEvent.click(await within(canvas.getByRole('main')).findByRole('button', { name: recovery.request }));
  },
};
export const ResetAfterApproval: Story = { args: { scenario: 'assisted' } };
export const TakeOverProfile: Story = {
  args: { scenario: 'takeover', page: 'settings' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: recovery.take }));
  },
};
