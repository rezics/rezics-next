import type { Meta, StoryObj } from '@storybook/react-vite';
import { selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { book, bookEditions, bookId, editionSpecs } from '../../../kernel/fixtures/book-showcase';
import type { ReviewItem } from '../../../kernel/fixtures/collection-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { BookStory, prepareBookVisit } from '../../support/book-showcase-story';

const editions = bookEditions.map<ReviewItem>((edition, index) => ({
  id: edition.id,
  type: 'bf:Instance',
  labels: edition.labels,
  description: edition.descriptions.en ?? '',
  language: editionSpecs[index]![1],
  exampleOfWork: { id: book.id, labels: { en: book.label } },
  color: '#29455c',
  ...(index === 2 && { characters: 687300, chapters: 16 }),
  ...(index === 4 && { characters: 900000, chapters: 100 }),
  ...(index === 5 && { characters: 950000, chapters: 120 }),
}));

// A different Work has an identically named translation with the same language and length.
const namesake = { ...editions[5]!, id: bookId(8001), exampleOfWork: { id: bookId(8002), labels: { en: book.label } } };
function prepare() {
  const release = prepareBookVisit('rich', false);
  selectBookListReview({ catalogue: [...editions, namesake] });
  return () => {
    selectBookListReview(undefined, false);
    release();
  };
}
const meta = {
  title: 'Book/Works/Linked Editions',
  id: 'book-linked-editions',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const FromWork: Story = {
  name: 'Find a translation across edition pages',
  parameters: {
    docs: {
      description: {
        story:
          'On the second page, search this work’s editions. Choose zh-Hans, 800,000–1,200,000 characters and at least 101 chapters. Only this work’s Simplified Chinese translation should remain. Open it, then go back to the original page of three editions.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed Out"
      credentialMode="anonymous"
      prepareFixture={prepare}
      path={subjectViewHref(book, getLocale(), 'editions')}
      ratingsFixture="book-showcase-ratings"
    />
  ),
};
export const InRealm: Story = {
  name: 'A Realm keeps its own edition list',
  render: () => <BookStory realm view="editions" member={false} />,
};
