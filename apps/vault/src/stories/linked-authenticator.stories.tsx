import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Authenticator/Linked account', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const Authenticator: Story = { name: 'Studio verification', play: openItem(/^Studio verification/) };
