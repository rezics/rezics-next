import type { BookAudience } from '../../features/pages/book-audience';
import { book } from '../../kernel/fixtures/book-showcase';
import { atlasReviewPopulation } from '../../kernel/fake/book-review-fixtures';

const labels: BookAudience['labels'] = {
  language: 'en',
  readingSummary: 'Reading status',
  reading: (formatted) => `${formatted} people are currently reading`,
  wantToRead: (formatted) => `${formatted} people want to read`,
  friends: 'Friends & Following',
  emptyFriends: 'No one you know has read this book.',
  friendActivity: { reading: 'Currently reading', read: 'Read this book' },
  recommend: 'Recommend it to a friend',
};

const reading = {
  count: { value: 1438, relation: 'exact' },
  portraits: [
    { id: 'sel', initials: 'SL' },
    { id: 'mika', initials: 'MO' },
    { id: 'rowan', initials: 'RV' },
  ],
} satisfies NonNullable<BookAudience['reading']>;

const wantToRead = {
  count: { value: 4094, relation: 'exact' },
  portraits: [
    { id: 'ren', initials: 'RT' },
    { id: 'juno', initials: 'JS' },
    { id: 'ezra', initials: 'EK' },
  ],
} satisfies NonNullable<BookAudience['wantToRead']>;

const friends = [
  { id: 'mika', initials: 'MO', name: 'Mika Orrell', state: 'reading' },
  { id: 'rowan', initials: 'RV', name: 'Rowan Vale', state: 'read' },
] satisfies NonNullable<BookAudience['friends']>;

/** The ordinary Atlas fixture starts with public counts and an admitted empty friends result. */
export function bookAudienceFixture({
  subjectId,
  member,
  followedReaders = false,
  recommendationHref,
}: {
  subjectId: string;
  member: boolean;
  followedReaders?: boolean;
  recommendationHref?: string | undefined;
}): BookAudience | undefined {
  if (subjectId !== book.id) return;

  return {
    subjectId,
    labels,
    reading,
    wantToRead,
    reviewTotal: atlasReviewPopulation.length,
    ...(member
      ? {
          friends: followedReaders ? friends : [],
          ...(recommendationHref ? { recommendation: { href: recommendationHref, title: book.label } } : {}),
        }
      : {}),
  };
}
