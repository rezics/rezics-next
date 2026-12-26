import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { PersonalLibraryEntry } from '../entries-read';
import type { LibrarySubject, LibraryTitleLabel } from '../reads';
import type { ShelfRow } from '../shelf-rows';
import { currentShelfWorkContext } from '../shelf-work-context/context';
import { displayLibraryTitle } from '../title';

export function shelfEdition(entry: PersonalLibraryEntry) {
  const subject: (LibrarySubject & { description?: Exclude<LibraryTitleLabel, string> }) | null = entry.subject;
  return subject?.id === entry.subjectId && (subject.type === 'bf:Instance' || subject.types.includes('bf:Instance'))
    ? subject
    : null;
}

function editionDetails(entry: PersonalLibraryEntry, locale: string) {
  const subject = shelfEdition(entry);
  if (!subject) return;
  const title = displayLibraryTitle(subject.label, locale).text;
  const description =
    subject.description?.value.trim() && subject.description.value !== title ? subject.description : null;
  const context = currentShelfWorkContext(entry, locale);
  const facts = context?.facts.map((fact) => fact.text) ?? [];
  return { id: subject.id, title, description, context, facts };
}

// Compare only the edition clues the shelf and the record can both show.
// A reader's status, activity and the language of a linked chapter are independent.
export function shelfEditionPeers(rows: readonly ShelfRow[], locale: string) {
  const editions = rows.flatMap(({ entry }) => {
    const details = editionDetails(entry, locale);
    return details ? [details] : [];
  });
  return identityPeers(
    editions,
    (item) => item.id,
    (item) => [item.title, item.description?.value, ...item.facts],
  );
}

export function recordEdition(entry: PersonalLibraryEntry, locale: string, peers?: readonly string[]) {
  const details = editionDetails(entry, locale);
  if (!details) return;
  const reference = peers && shortenIdentifier(details.id, peers);
  const clue = reference ?? [details.description?.value, ...details.facts].filter(Boolean).join(' · ');
  // Keep a long description in the heading and accessible names, out of compact menu actions.
  const actionClue = reference ?? (clue.length <= 36 ? clue : undefined);
  const name = [details.title, clue].filter(Boolean).join(' · ');
  return { ...details, peers, reference, actionClue, name };
}

export type RecordEdition = ReturnType<typeof recordEdition>;
