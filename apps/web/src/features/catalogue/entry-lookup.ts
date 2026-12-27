import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { catalogueIsbn, lookUpBookIsbn, type ReadBookIsbn } from '../../books/catalogue/isbn-intake';
import { readWithin } from '../../kernel/read-deadline';
import { m } from '../../paraglide/messages.js';
import { searchReadTimeout } from '../../search/search-read-timeout';
import { validSuggestionText } from '../../search/typeahead';
import { browserPublicOrigin } from '../../shell/origin';
import { referenceId } from '../../subject/pasted-reference';
import { pollSubjectLookup } from '../../threads/community-poll-subject';
import { siteLink } from '../../threads/post-link';

type Rejected = { kind: 'invalid' | 'limit' };
export type EntryInput =
  | Rejected
  | { kind: 'exact'; id: string }
  | { kind: 'isbn'; isbn: string }
  | { kind: 'name'; text: string };

export type EntryChoice = EntityPickerSubject & { isbn?: string };
export type EntryMatches<T extends EntryChoice = EntryChoice> =
  | Rejected
  | { kind: 'unavailable' | 'isbn-unavailable' }
  | { kind: 'ready'; items: readonly T[]; incomplete?: boolean };

/** Only a plain Subject address or an explicit Global context can enter an anonymous reader. */
function publicEntryLink(text: string, origin: string) {
  const link = siteLink(text, origin);
  if (!link || link.parts.length > 3 || /[#\s]/u.test(text)) return false;
  // The URL parser can silently discard a path segment or an empty authority.
  if (/^https?:\/\/(?:\/|[^/?]*@)|\/(?:\.|%2e){1,2}(?:[/?]|$)/i.test(text)) return false;
  try {
    const slug = link.parts[2];
    if (slug !== undefined && !/^[\p{L}\p{M}\p{N}_-]+$/u.test(decodeURIComponent(slug))) return false;
  } catch {
    return false;
  }
  const query = text.indexOf('?');
  return query === -1 || text.slice(query) === `?context=${PAGE_GLOBAL_CONTEXT}`;
}

// Broken IDs and scheme-less catalogue paths can look like short titles to the prefix reader.
function brokenReference(text: string) {
  const compact = text.replace(/[\s-]/g, '');
  return (
    /^(?:\d{9}[\dX]|\d{13}|[a-f\d]{32})$/i.test(compact) ||
    /^(?:(?:urn:)?uuid:|\{?[a-f\d]{8}-[a-f\d]{4}(?:-|$)|\{?[a-z\d]{7,9}(?:-[a-z\d]{4}){3}-)/i.test(text) ||
    /(?:^|[\\/])(?:subjects|id)[\\/]|^https?\s*[:/\\]/i.test(text)
  );
}

/** Classify once before any network call. Never retry a rejected reference as a title. */
export function entryInput(input: string, origin = browserPublicOrigin()): EntryInput {
  const text = input.trim();
  if (!text || text.length > 2048 || !text.isWellFormed()) return { kind: 'invalid' };
  const lookup = pollSubjectLookup(text, origin);
  if (lookup.kind === 'exact') {
    if (!referenceId.test(text) && !publicEntryLink(text, origin)) return { kind: 'invalid' };
    return { kind: 'exact', id: lookup.subjectId };
  }
  // Catalogue also recognizes an Open Library ISBN address. Only the checked number leaves this field.
  const isbn = catalogueIsbn(text);
  if (isbn) return { kind: 'isbn', isbn };
  if (isbn === null || lookup.kind === 'invalid' || brokenReference(text)) return { kind: 'invalid' };
  return validSuggestionText(text) ? { kind: 'name', text } : { kind: 'limit' };
}

/** The ISBN owner admits unique results only on a complete read and preserves distinct ambiguous choices. */
export async function editionChoices(
  isbn: string,
  locale: string,
  read: ReadBookIsbn,
  signal: AbortSignal,
): Promise<EntryMatches> {
  const result = await readWithin((signal) => lookUpBookIsbn(isbn, read, locale, signal), signal, searchReadTimeout);
  if (result.state === 'unavailable') return { kind: 'isbn-unavailable' };
  if (result.state === 'invalid') return { kind: 'invalid' };
  const editions = result.state === 'unique' ? [result.edition] : result.state === 'ambiguous' ? result.editions : [];
  const o = { locale: locale as never };
  const items = editions.map((edition) => {
    if (!referenceId.test(edition.id) || edition.id !== edition.id.toLowerCase())
      throw new Error('Invalid edition identity');
    return {
      id: edition.id,
      title: edition.label || m.subject_value_unlabelled({}, o),
      isbn,
      types: ['bf:Instance'],
      typeLabel: m.bd_list_edition({}, o),
      detail: [edition.format, edition.language, `ISBN ${isbn}`].filter(Boolean).join(' · '),
      cover: null,
    };
  });
  return { kind: 'ready', items, incomplete: result.state === 'ambiguous' && !result.complete };
}

export type EntryFeedback = { validation?: string; notice?: string };

export function entryFeedback(result: EntryMatches, locale: string): EntryFeedback | undefined {
  const o = { locale: locale as never };
  if (result.kind === 'invalid') return { validation: m.subject_compare_invalid({}, o) };
  if (result.kind === 'limit') return { validation: m.library_copy_lookup_limit({}, o) };
  if (result.kind === 'isbn-unavailable' || (result.kind === 'ready' && result.incomplete))
    return { notice: m.subject_compare_incomplete({}, o) };
}
