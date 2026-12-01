import type { Meta, StoryObj } from '@storybook/react-vite';
import { lazy, Suspense } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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
export const IndexBookReturn: Story = {
  tags: ['!dev', 'interaction'],
  args: { path: 'works', search: 'q=chamber' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = (name: string) =>
      waitFor(() => expect(canvas.getByRole('heading', { name, level: 1 })).toBeVisible());
    const follow = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    const title = 'Dream of the Red Chamber';
    const zonePath = `/${getLocale()}/zones/preview/books`;
    await heading('All Books');
    const book = canvas.getByRole('link', { name: title });
    expect(book).toHaveAttribute('href', `${zonePath}/works/book/dream-of-the-red-chamber?q=chamber`);
    await follow(book);
    await heading(title);

    const back = canvas.getByRole('link', { name: 'Back to Books index' });
    expect(back).toHaveAttribute('href', `${zonePath}/works?q=chamber#entry-work-dream-of-the-red-chamber`);
    await follow(back);
    await heading('All Books');
    expect(canvas.getByRole('searchbox', { name: 'Search' })).toHaveValue('chamber');
    const returnedBook = canvas.getByRole('link', { name: title });
    const entry = returnedBook.closest('li');
    expect(entry).toHaveAttribute('id', 'entry-work-dream-of-the-red-chamber');
    await waitFor(() => expect(entry).toHaveFocus());

    const zone = within(canvas.getByRole('region', { name: 'Books Zone sample' }));
    await follow(zone.getByRole('link', { name: 'Books' }));
    await heading('Books');
  },
};
export const SerialUpdates: Story = {
  ...zonePreviewState('works/updates', 'Explore the contents', '', '120 chapters in the Cheng–Jia edition'),
};
export const ShortReads: Story = { ...zonePreviewState('works/short', 'A chapter at a time') };
export const ReadingGuide: Story = {
  ...zonePreviewState(
    'guides/read-classics',
    'Explore the classics',
    '',
    'Follow the Jia household through its family relationships.',
  ),
};
