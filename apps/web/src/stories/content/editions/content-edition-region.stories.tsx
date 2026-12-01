import type { Meta, StoryObj } from '@storybook/react-vite';
import { ContentEditionExample, editionViewports } from './content-edition-fixtures';
import * as page from './content-edition.stories';

const meta = {
  title: 'Commerce/Entitlements/Content Edition Reader Workflow',
  id: 'patterns-commerce-contenteditionreader',
  tags: ['!dev', '!test'],
  component: ContentEditionExample,
  parameters: { layout: 'fullscreen', viewport: { options: editionViewports } },
  args: { state: 'published', shell: false },
} satisfies Meta<typeof ContentEditionExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Published: Story = { ...page.Published };
export const Publishedimages: Story = { ...page.Publishedimages };
export const Missingimage: Story = { ...page.Missingimage };
export const Longtext: Story = { ...page.Longtext };
export const Loading: Story = { ...page.Loading };
export const Unavailable: Story = { ...page.Unavailable };
export const Retryrecovers: Story = { ...page.Retryrecovers };
export const Refused: Story = { ...page.Refused };
export const Withdrawn: Story = { ...page.Withdrawn };
export const Versionmismatch: Story = {
  ...page.Versionmismatch,
  name: 'Version mismatch restarts current purchases when no same-tab origin is admitted',
};
