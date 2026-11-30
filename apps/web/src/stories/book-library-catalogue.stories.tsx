import { useLayoutEffect, useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { getLocale } from '../paraglide/runtime.js';
import { PageStory } from './page';
import { bookReviewCursor, selectBookListReview, type BookListScenario } from '../kernel/fake/a-collection-review';

/** The actual entry, Search, Subject and Library routes share one router for the whole visit. */
function BookListVisit({
  path = '/books',
  member = false,
  scenario = 'ready',
}: {
  path?: string;
  member?: boolean;
  scenario?: BookListScenario;
}) {
  const locale = getLocale();
  useMemo(() => selectBookListReview(scenario), [scenario, locale, member, path]);
  useLayoutEffect(() => {
    selectBookListReview(scenario, false);
    return () => {
      selectBookListReview(undefined, false);
    };
  }, [scenario, locale, member, path]);
  return <PageStory previewNewTabs visitor={member ? 'Signed In' : 'Signed Out'} path={path} />;
}

const meta = {
  title: 'Library/Books/Book Catalogue Visit',
  id: 'pages-books-catalogue',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The installed Books, Search, Subject and Library routes render the shelves and result cards together. The public fixtures provide illustrative books, series and editions with local artwork. Browse the full collection, expand sort or filters, open a book, and use its reading or library actions. The shared locale, theme and viewport controls apply to each story.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Existing IDs remain the public entry and member shelf handoff, without an automatic navigation walk. */
export const AnonymousBrowse: Story = {
  render: () => <BookListVisit key={getLocale()} />,
};
export const MemberShelfHandoff: Story = {
  render: () => <BookListVisit key={getLocale()} member />,
};
export const CompleteBookList: Story = {
  name: 'Book list, public catalogue',
  render: () => <BookListVisit key={getLocale()} path="/search?type=schema%3ABook" />,
};
export const Empty: Story = {
  render: () => <BookListVisit key={getLocale()} path="/search?q=unwritten&type=schema%3ABook" scenario="empty" />,
};
export const Sparse: Story = {
  render: () => <BookListVisit key={getLocale()} path="/search?type=schema%3ABook" scenario="sparse" />,
};
export const UnavailableRecovery: Story = {
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={`/search?type=schema%3ABook&cursor=${encodeURIComponent(bookReviewCursor)}`}
      scenario="unavailable"
    />
  ),
};
