import type { Meta } from '@storybook/react-vite';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Everyday', component: VaultPreview, tags: ['api-owner'] } satisfies Meta<typeof VaultPreview>;

export const StudioAccounts: Story = { name: 'Studio accounts', play: openItem(/^Studio mail\b/) };
export const EditLogin: Story = {
  play: async (context) => {
    await openItem(/^Studio mail\b/)(context);
    await context.userEvent.click(await context.canvas.findByRole('button', { name: 'Edit' }));
  },
};
export const Authenticator: Story = { name: 'Linked authenticator', play: openItem(/^Studio verification/) };
export const SpentRecoveryCode: Story = { play: openItem(/^Mail recovery codes/) };
export const DeletedNote: Story = { args: { page: 'trash' }, play: openItem(/^Old printer setup/) };
