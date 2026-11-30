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
  args: { path: 'works', search: 'q=harbours' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = (name: string) =>
      waitFor(() => expect(canvas.getByRole('heading', { name, level: 1, exact: true })).toBeVisible());
    const follow = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    const title = 'The Quiet Harbours Atlas';
    const zonePath = `/${getLocale()}/zones/preview/books`;
    await heading('All Books');
    const book = canvas.getByRole('link', { name: title, exact: true });
    expect(book).toHaveAttribute('href', `${zonePath}/works/book/quiet-harbours?q=harbours`);
    await follow(book);
    await heading(title);

    const back = canvas.getByRole('link', { name: 'Back to Books index' });
    expect(back).toHaveAttribute('href', `${zonePath}/works?q=harbours#entry-work-quiet-harbours`);
    await follow(back);
    await heading('All Books');
    expect(canvas.getByRole('searchbox', { name: 'Search', exact: true })).toHaveValue('harbours');
    const returnedBook = canvas.getByRole('link', { name: title, exact: true });
    const entry = returnedBook.closest('li');
    expect(entry).toHaveAttribute('id', 'entry-work-quiet-harbours');
    await waitFor(() => expect(entry).toHaveFocus());

    const navigation = within(canvas.getByRole('navigation', { name: 'Books Zone' }));
    await follow(navigation.getByRole('link', { name: 'Books', exact: true }));
    await heading('Books');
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
