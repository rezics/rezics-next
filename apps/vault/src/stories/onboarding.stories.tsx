import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default { title: 'Access/Profile setup', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const CreateLocalProfile: Story = { name: 'Create a local profile', args: { scenario: 'new' } };
export const FirstVault: Story = { name: 'First vault', args: { scenario: 'empty' } };
export const LockedDevice: Story = { name: 'Unlock a device', args: { scenario: 'locked' } };
