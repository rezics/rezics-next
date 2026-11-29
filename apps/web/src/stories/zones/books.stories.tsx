import type { Meta, StoryObj } from '@storybook/react-vite';
import { zonePreviewState, ZonePreview } from './preview';

const meta = {
  title: 'Zones/Books',
  id: 'zones-books',
  component: ZonePreview,
  args: { kind: 'books' },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {};
export const Catalogue: Story = { ...zonePreviewState('works', 'All Books') };
export const SerialUpdates: Story = {
  ...zonePreviewState('works/updates', 'Serial updates', '', 'Chapter 8 · The Last Ferry'),
};
export const ShortReads: Story = { ...zonePreviewState('works/short', 'Read in one evening') };
export const ReadingGuide: Story = {
  ...zonePreviewState(
    'guides/harbour',
    'Where to start with the harbour stories',
    '',
    'Start with the harbour and its surveyor.',
  ),
};
