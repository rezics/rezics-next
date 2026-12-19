import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default { title: 'Onboarding', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const CreateLocalProfile: Story = { args: { scenario: 'new' } };
export const FirstVault: Story = { args: { scenario: 'empty' } };
export const LockedDevice: Story = { args: { scenario: 'locked' } };
