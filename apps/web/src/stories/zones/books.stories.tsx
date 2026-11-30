import type { Meta, StoryObj } from '@storybook/react-vite';
import { lazy, Suspense } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { PendingPage } from '../../shell/pending';
import { createBooksPreview } from '../../zones/previews/books';
import { zonePreviewState, ZonePreview } from './preview';

const SampleBookOverview = lazy(() =>
  import('./book-overview').then(({ SampleBookOverview }) => ({ default: SampleBookOverview })),
);

const preview = createBooksPreview((work) => (
  <Suspense fallback={<PendingPage />}>
    <SampleBookOverview work={work} locale={getLocale()} />
  </Suspense>
));

const meta = {
  title: 'Zones/Books',
  id: 'zones-books',
  component: ZonePreview,
  args: { kind: 'books' },
  render: (args) => <ZonePreview {...args} preview={preview} />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Browse the Books Zone sample catalogue and open the shared Book overview for a selected work.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Index: Story = {
  ...zonePreviewState('works', 'All Books'),
  parameters: { __id: 'pages-books-catalogue--anonymous-browse' },
};
export const Home: Story = {};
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
