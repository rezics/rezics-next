import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Recovery codes', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const SpentRecoveryCode: Story = { name: 'Mail codes after one use', play: openItem(/^Mail recovery codes/) };
