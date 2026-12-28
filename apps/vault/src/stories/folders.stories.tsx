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
export const LocationConflict: Story = {
  name: 'Two devices moved folders into each other',
  args: { page: 'conflicts', scenario: 'folderCycle' },
};
export const SharedLogin: Story = { name: 'Organize a read-only item', args: { page: 'all', scenario: 'reader' } };
export const RepeatedItems: Story = {
  name: 'Same login in different folders',
  args: { page: 'all', scenario: 'repeatedItems' },
  parameters: {
    docs: {
      description: {
        story:
          'Search for client, then 0000001f. Compare the two Item references. Enter Item 0000001f-15cf, open the result and check its reference in Organize. Try Notes to exclude it, then clear the search.',
      },
    },
  },
};
export const RepeatedLabels: Story = {
  name: 'Same folder and tag names after offline edits',
  args: { page: 'all', scenario: 'repeatedLabels' },
};
export const SavedFilters: Story = {
  name: 'Work logins without visible passkeys',
  args: { page: 'filters', scenario: 'studio' },
};
export const LargeLibrary: Story = {
  name: 'Shared accounts and two pages of notes',
  args: { page: 'all', scenario: 'largeLibrary' },
  parameters: {
    docs: {
      description: {
        story:
          'Open the next page, then sort by Title from Z to A. The first page now starts with Quarterly filing 53. Open it and return to the same row and order.',
      },
    },
  },
};
