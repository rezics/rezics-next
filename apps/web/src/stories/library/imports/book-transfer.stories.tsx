import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { BookTransferContext } from '../../../library/personal-goodreads-import/books/port';
import { PageStory } from '../../page';
import { bookTransferFixture, prepareBookCatalogue, storyGraphCsv } from './book-transfer';

const download = 'data:text/csv;charset=utf-8,' + encodeURIComponent(storyGraphCsv);

function BookTransferStory({ interrupted = false }: { interrupted?: boolean }) {
  const port = useMemo(() => bookTransferFixture(interrupted), [interrupted]);
  return (
    <BookTransferContext.Provider value={port}>
      <aside className="mx-auto max-w-4xl px-4 py-2 text-sm">
        <a className="underline" download="storygraph-1000.csv" href={download}>
          Download 1,000-book StoryGraph CSV
        </a>
        <span className="text-muted-foreground"> · Synthetic sample</span>
      </aside>
      <PageStory
        key={String(interrupted)}
        path="/library/import-goodreads"
        visitor="Signed In"
        prepareSessionOnEntry
        prepareFixture={prepareBookCatalogue}
      />
    </BookTransferContext.Provider>
  );
}

const meta = {
  title: 'Library/Imports/Book Transfer',
  component: BookTransferStory,
  parameters: {
    layout: 'fullscreen',
    admitted: [
      'personal_library',
      'library_portability',
      'library_import_goodreads.preview',
      'reading_progress',
      'library_label.create',
      'library_label.list',
      'library_label.assign',
      'library_label.assignment_list',
    ],
  },
} satisfies Meta<typeof BookTransferStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const StoryGraph: Story = { name: 'StoryGraph' };
export const Interrupted: Story = { args: { interrupted: true } };
