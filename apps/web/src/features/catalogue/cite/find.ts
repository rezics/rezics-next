import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { catalogueIsbn, lookUpBookIsbn, type ReadBookIsbn } from '../../../books/catalogue/isbn-intake';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { validSuggestionText } from '../../../search/typeahead';
import { browserPublicOrigin } from '../../../shell/origin';
import type { searchSubjectChoices } from '../../../subject/choice-search';
import { pollSubjectLookup } from '../../../threads/community-poll-subject';
import { siteLink } from '../../../threads/post-link';
import type { ReadSource } from './project';

export type Filter = 'all' | 'bf:Instance' | 'schema:MusicRecording';
export type Choice = EntityPickerSubject & { isbn?: string };
export type Finder = (text: string, filter: Filter, signal: AbortSignal) => Promise<readonly Choice[]>;
export function citationFinder(
  locale: Locale,
  read: ReadSource,
  byName: typeof searchSubjectChoices,
  byIsbn: ReadBookIsbn,
): Finder {
  return async (text, filter, signal) => {
    const isbn = catalogueIsbn(text);
    if (isbn) {
      if (filter === 'schema:MusicRecording') return [];
      const result = await lookUpBookIsbn(isbn, byIsbn, locale, signal);
      if (result.state === 'unavailable') throw new Error('ISBN unavailable');
      const editions =
        result.state === 'unique' ? [result.edition] : result.state === 'ambiguous' ? result.editions : [];
      return editions.map((edition) => ({
        id: edition.id,
        title: edition.label || m.subject_value_unlabelled({}, { locale }),
        isbn,
        types: ['bf:Instance'],
        typeLabel: m.bd_list_edition({}, { locale }),
        cover: null,
        detail: [edition.format, edition.language, `ISBN ${isbn}`].filter(Boolean).join(' · '),
      }));
    }
    const origin = browserPublicOrigin();
    const exact = pollSubjectLookup(text, origin);
    if (exact.kind === 'invalid') return [];
    if (exact.kind === 'exact') {
      const search = siteLink(text, origin)?.search;
      if (
        search &&
        (search.has('realm') ||
          search.has('board') ||
          search.getAll('context').some((id) => id !== PAGE_GLOBAL_CONTEXT))
      )
        return [];
      const result = await read(exact.subjectId, signal);
      if (!result || result.id !== exact.subjectId || (filter !== 'all' && result.subjectType !== filter)) return [];
      return [
        {
          id: result.id,
          title: result.title,
          typeLabel: result.type,
          types: [result.subjectType],
          cover: null,
          detail: result.isbn ? `ISBN ${result.isbn}` : (result.details ?? ''),
        },
      ];
    }
    if (isbn === null || !validSuggestionText(text) || !text.isWellFormed()) return [];
    return byName(text, signal, filter === 'all' ? undefined : filter);
  };
}
