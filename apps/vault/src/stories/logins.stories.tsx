import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Logins', id: 'everyday', component: VaultPreview, tags: ['api-owner'] } satisfies Meta<
  typeof VaultPreview
>;

export const StudioAccounts: Story = { name: 'Studio mail login', play: openItem(/^Studio mail\b/) };
export const EditLogin: Story = {
  name: 'Edit Studio mail',
  play: async (context) => {
    await openItem(/^Studio mail\b/)(context);
    await context.userEvent.click(await context.canvas.findByRole('button', { name: 'Edit' }));
  },
};

export const SimilarLogins: Story = {
  name: 'Same name, different accounts',
  args: { scenario: 'similar' },
};
