import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { GoodreadsImportPage } from '../library/personal-goodreads-import/page';
import { GoodreadsPortContext, type GoodreadsPort } from '../library/personal-goodreads-import/port';
import type { VndbVisit } from '../library/personal-list-import/visit';
import { PatternStory } from './page';

const sample =
  'Title,Author,Exclusive Shelf\r\nWar and Peace,Leo Tolstoy,read\r\nIllustrative Unmatched Title,,to-read\r\n';
const edition = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const port: GoodreadsPort = {
  preview: async () => ({
    kind: 'ok',
    value: {
      after: -1,
      next: null,
      total: 2,
      rows: [
        {
          ordinal: 0,
          title: 'War and Peace',
          author: 'Leo Tolstoy',
          isbn: null,
          isbn13: null,
          exclusiveShelf: 'read',
          match: 'exact',
          rowToken: 'matched-title',
          candidates: [
            { id: edition, label: 'War and Peace', states: [{ id: 'completed', label: 'Read' }], existingState: null },
          ],
        },
        {
          ordinal: 1,
          title: 'Illustrative Unmatched Title',
          author: null,
          isbn: null,
          isbn13: null,
          exclusiveShelf: 'to-read',
          match: 'unmatched',
          rowToken: null,
          candidates: [],
        },
      ],
    },
  }),
  review: async ({ targetId, state }) => ({
    kind: 'ok',
    value: { ordinal: 0, targetId, state, reviewToken: 'reviewed-title' },
  }),
  apply: async () => ({
    kind: 'ok',
    value: { rows: [{ ordinal: 0, targetId: edition, state: 'completed', outcome: 'applied' }] },
  }),
};

function GoodreadsStory() {
  const visit = useMemo<VndbVisit>(() => {
    const controller = new AbortController();
    return {
      subject: 'story-reader',
      csrfToken: 'story-csrf',
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
    };
  }, []);
  return (
    <PatternStory path="/library/import-goodreads" visitor="Signed In">
      <aside className="mx-auto max-w-4xl space-y-2 border-b p-4 text-sm">
        <p>
          Preview the CSV, choose an edition and state, and confirm the change. The second row has no catalogue match.
        </p>
        <a className="underline" download="goodreads-sample.csv" href={`data:text/csv,${encodeURIComponent(sample)}`}>
          Download sample CSV
        </a>
      </aside>
      <GoodreadsPortContext.Provider value={port}>
        <GoodreadsImportPage visit={visit} />
      </GoodreadsPortContext.Provider>
    </PatternStory>
  );
}

const meta = {
  title: 'Library/Imports/Goodreads Import',
  component: GoodreadsStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof GoodreadsStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PreviewAndConfirm: Story = {};
