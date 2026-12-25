import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Trash', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const DeletedNote: Story = {
  name: 'Deleted printer note',
  args: { page: 'trash' },
  play: openItem(/^Old printer setup/),
};

export const LoginCopies: Story = {
  name: 'Recover a login by item ID',
  args: { page: 'trash', scenario: 'siteTrash' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole('searchbox'), 'mina');
  },
};
