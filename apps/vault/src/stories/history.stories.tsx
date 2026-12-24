import type { Meta } from '@storybook/react-vite';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Devices/History',
  id: 'history',
  component: VaultPreview,
  args: { page: 'history' },
} satisfies Meta<typeof VaultPreview>;

export const PendingRevisions: Story = { name: 'Pending revisions', args: { scenario: 'offline' } };
export const BeforePasswordRotation: Story = {
  name: 'Before password rotation',
  play: async ({ canvas, userEvent }) => {
    const commit = await canvas.findByRole('combobox', { name: /^Commit/ });
    await userEvent.selectOptions(commit, canvas.getByRole('option', { name: /^#8 ·/ }));
  },
};
