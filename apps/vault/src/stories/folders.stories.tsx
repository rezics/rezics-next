import type { Meta } from '@storybook/react-vite';
import { studioFolder } from './fixture';
import { VaultPreview, type Story } from './preview';

export default {
  title: 'Items/Folders',
  id: 'folders',
  component: VaultPreview,
  args: { page: 'folders', scenario: 'codes' },
} satisfies Meta<typeof VaultPreview>;

export const StudioLibrary: Story = { name: 'Studio library' };
export const NestedFolders: Story = { name: 'Studio tools and subfolders', args: { page: `folder:${studioFolder}` } };
export const FirstFolder: Story = { name: 'No folders yet', args: { scenario: 'noCodes' } };
