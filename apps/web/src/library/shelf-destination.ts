import { createContext, useContext } from 'react';
import { bookContentsFragment, bookReadLink } from '../books/reader/book-link';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import type { PersonalLibraryEntry } from './entries-read';
import type { ShelfPreferences } from './settings-contract';
import { displayLibraryTitle } from './title';

type BookAction = NonNullable<ShelfPreferences['bookAction']>;
type ShelfDestination = { href: string; alternative?: { label: string; href: string } };

export const ShelfBookAction = createContext<BookAction>('read');

/** A title follows the shelf preference. A named destination in the menu never does. */
export function shelfDestination(
  { subject }: Pick<PersonalLibraryEntry, 'subject'>,
  locale: string,
  action: BookAction,
): ShelfDestination {
  if (!subject) return { href: `/${locale}/library` };
  const details = subjectHref({ id: subject.id, label: displayLibraryTitle(subject.label, locale).text }, locale).href;
  const read = bookReadLink(details, subject);
  if (!read) return { href: details };
  const contents = `${details}/contents${bookContentsFragment}`;
  const options = { locale: locale as Locale };
  return action === 'read'
    ? { href: read, alternative: { href: contents, label: m.book_reader_contents({}, options) } }
    : {
        href: action === 'contents' ? contents : details,
        alternative: { href: read, label: m.book_subject_read({}, options) },
      };
}

export function useShelfDestination() {
  const action = useContext(ShelfBookAction);
  return (entry: Pick<PersonalLibraryEntry, 'subject'>, locale: string) => shelfDestination(entry, locale, action);
}
