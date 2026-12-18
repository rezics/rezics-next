import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { readWithin } from '../../kernel/read-deadline';
import { coverOf, coverSubject } from '../../media/summary';
import { loadGlobalHeaderSuggestions, readHeaderSuggestions } from '../../search/header-search/suggestions';
import { isWithinGlobalSearchQueryLimit } from '../../search/query-text-limit';
import { hitYear, localizedLabel } from '../../search/results';
import { searchPageHref } from '../../search/search-address';
import { searchReadTimeout } from '../../search/search-read-timeout';
import { validSuggestionText } from '../../search/typeahead';

/** Only an explicit handoff sends the literal text to the Search page. */
export function encyclopediaSearchHref(locale: string, query: string) {
  if (!query.trim() || !query.isWellFormed() || !isWithinGlobalSearchQueryLimit(query)) return undefined;
  return searchPageHref(locale, new URLSearchParams({ q: query }));
}

export async function lookupEntries(
  text: string,
  locale: string,
  signal: AbortSignal,
  current: () => boolean,
): Promise<EntityPickerSubject[]> {
  signal.throwIfAborted();
  if (!current()) return [];
  if (!text.isWellFormed() || !validSuggestionText(text)) throw new TypeError('Invalid suggestion prefix');
  const page = await readWithin(
    (request) => readHeaderSuggestions(loadGlobalHeaderSuggestions, text, locale, request),
    signal,
    searchReadTimeout,
  );
  signal.throwIfAborted();
  if (!current()) return [];
  return page.subjects.map(({ id, labels, summary, type, facts }) => {
    const title = localizedLabel(labels, locale).text;
    if (!title.trim() || !title.isWellFormed() || !type.trim()) throw new TypeError('Invalid entry suggestion');
    return {
      id,
      title,
      types: coverSubject(id, title, summary, type).types,
      typeLabel: localizedLabel(page.types[type] ?? {}, locale).text,
      year: hitYear(facts) ?? null,
      cover: coverOf(summary),
    };
  });
}
