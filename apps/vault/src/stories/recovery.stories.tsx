import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';
import { within } from 'storybook/test';
import { recovery } from '../messages';

export default { title: 'Access/Device approval', id: 'recovery', component: VaultPreview } satisfies Meta<
  typeof VaultPreview
>;

export const RegisterDevice: Story = {
  name: 'Register a trusted device',
  args: { page: 'settings' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: recovery.enroll }));
  },
};
export const CompareDevices: Story = { name: 'Requesting device', args: { scenario: 'assist' } };
export const ReviewRequest: Story = {
  name: 'Review a device request',
  args: { scenario: 'recovery' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: recovery.request }));
    await userEvent.click(await within(canvas.getByRole('main')).findByRole('button', { name: recovery.request }));
  },
};
export const ResetAfterApproval: Story = { name: 'Reset after approval', args: { scenario: 'assisted' } };
export const TakeOverProfile: Story = {
  name: 'Take over a profile',
  args: { scenario: 'takeover', page: 'settings' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: recovery.take }));
  },
};
