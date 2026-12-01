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
  name: 'Catalogue',
  ...zonePreviewState('works', 'All Books'),
  parameters: { __id: 'pages-books-catalogue--anonymous-browse' },
};
export const Home: Story = {};
export const IndexBookReturn: Story = {
  name: 'Catalogue Book Return',
  tags: ['!dev', 'interaction'],
  args: { path: 'works', search: 'q=harbours' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = (name: string) =>
      waitFor(() => expect(canvas.getByRole('heading', { name, level: 1 })).toBeVisible());
    const follow = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    const title = 'The Quiet Harbours Atlas';
    const zonePath = `/${getLocale()}/zones/preview/books`;
    await heading('All Books');
    const results = within(canvas.getByRole('list', { name: 'Book results' }));
    const book = results.getByRole('link', { name: title });
    expect(results.getByRole('listitem').querySelector('[data-slot="cover"]')).toHaveAttribute('data-ratio', '5:7');
    expect(book).toHaveAttribute('href', `${zonePath}/works/book/quiet-harbours?q=harbours`);
    await follow(book);
    await heading(title);

    const back = canvas.getByRole('link', { name: 'Back to Books catalogue' });
    expect(back).toHaveAttribute('href', `${zonePath}/works?q=harbours#entry-work-quiet-harbours`);
    await follow(back);
    await heading('All Books');
    expect(canvas.getByRole('searchbox', { name: 'Search' })).toHaveValue('harbours');
    const returnedBook = canvas.getByRole('link', { name: title });
    const entry = returnedBook.closest('li');
    expect(entry).toHaveAttribute('id', 'entry-work-quiet-harbours');
    await waitFor(() => expect(entry).toHaveFocus());

    const zone = within(canvas.getByRole('region', { name: 'Books Zone sample' }));
    await follow(zone.getByRole('link', { name: 'Books' }));
    await heading('Books');
  },
};
export const HomeTabCarousel: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tabs = within(await canvas.findByRole('tablist', { name: 'Discover' }));
    expect(tabs.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'New arrivals',
      'Serial updates',
      'Short reads',
      'Completed picks',
    ]);
    const newBooks = within(canvas.getByRole('region', { name: 'New arrivals' }));
    const first = newBooks.getAllByRole('group')[0]!;
    const next = newBooks.getByRole('button', { name: 'Next books' });
    await waitFor(() => expect(next).toBeEnabled());
    const start = first.getBoundingClientRect().left;
    await userEvent.click(next);
    await waitFor(() => expect(first.getBoundingClientRect().left).toBeLessThan(start - 8));

    await userEvent.click(tabs.getByRole('tab', { name: 'Serial updates' }));
    const updates = within(await canvas.findByRole('region', { name: 'Serial updates' }));
    await userEvent.click(updates.getByRole('link', { name: 'The Midnight Train' }));
    const results = within(await canvas.findByRole('list', { name: 'Book results' }));
    expect(results.getAllByRole('listitem')).toHaveLength(1);
    expect(results.getByRole('link', { name: 'The Midnight Train' })).toBeVisible();
  },
};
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
