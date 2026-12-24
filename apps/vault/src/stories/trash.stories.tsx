import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Trash', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const DeletedNote: Story = {
  name: 'Deleted printer note',
  args: { page: 'trash' },
  play: openItem(/^Old printer setup/),
};
