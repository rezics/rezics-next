import type { BookAudience } from '../../features/pages/book-audience';
import { book } from '../../kernel/fixtures/book-showcase';

const labels: BookAudience['labels'] = {
  language: 'en',
  friends: 'Friends & Following',
  emptyFriends: 'No one you know has read this book.',
  friendActivity: { reading: 'Currently reading', read: 'Read this book' },
  recommend: 'Recommend it to a friend',
};

const friends = [
  { id: 'mika', initials: 'MO', name: 'Mika Orrell', state: 'reading' },
  { id: 'rowan', initials: 'RV', name: 'Rowan Vale', state: 'read' },
] satisfies BookAudience['friends'];

/** Only a member can receive the Atlas friends result, including an explicitly empty list. */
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
  if (!member || subjectId !== book.id) return;

  return {
    subjectId,
    labels,
    friends: followedReaders ? friends : [],
    ...(recommendationHref ? { recommendation: { href: recommendationHref, title: book.label } } : {}),
  };
}
