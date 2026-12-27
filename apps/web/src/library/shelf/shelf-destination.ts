import { createContext, useContext } from 'react';
import { bookContentsFragment, bookReadLink } from '../../books/reader/book-link';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import type { PersonalLibraryEntry } from './entries-read';
import type { ShelfPreferences } from '../settings-contract';
import { displayLibraryTitle } from '../title';

type BookAction = NonNullable<ShelfPreferences['bookAction']>;
type ShelfDestination = { href: string; alternatives: { label: string; href: string }[] };

export const ShelfBookAction = createContext<BookAction>('read');

/** A title follows the shelf preference. A named destination in the menu never does. */
export function shelfDestination(
  { subject }: Pick<PersonalLibraryEntry, 'subject'>,
  locale: string,
  action: BookAction,
): ShelfDestination {
  if (!subject) return { href: `/${locale}/library`, alternatives: [] };
  const details = subjectHref({ id: subject.id, label: displayLibraryTitle(subject.label, locale).text }, locale).href;
  const read = bookReadLink(details, subject);
  const options = { locale: locale as Locale };
  const overview = { href: details, label: m.library_menu_open({}, options) };
  if (!read) return { href: details, alternatives: [overview] };
  const destinations = {
    read: { href: read, label: m.book_subject_read({}, options) },
    contents: { href: `${details}/contents${bookContentsFragment}`, label: m.book_reader_contents({}, options) },
    details: overview,
  };
  const primary = destinations[action];
  return {
    href: primary.href,
    alternatives: Object.values(destinations).filter((target) => target !== primary),
  };
}

export function useShelfDestination() {
  const action = useContext(ShelfBookAction);
  return (entry: Pick<PersonalLibraryEntry, 'subject'>, locale: string) => shelfDestination(entry, locale, action);
}
