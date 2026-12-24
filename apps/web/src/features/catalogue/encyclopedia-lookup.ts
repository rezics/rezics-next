import { loadGlobalHeaderSuggestions, type HeaderSuggestionLoader } from '../../search/header-search/suggestions';
import { isWithinGlobalSearchQueryLimit } from '../../search/query-text-limit';
import { localizedLabel } from '../../search/results';
import { searchPageHref } from '../../search/search-address';
import { validSuggestionText } from '../../search/typeahead';

/** Only an explicit handoff sends the literal text to the Search page. */
export function encyclopediaSearchHref(locale: string, query: string) {
  if (!query.trim() || !query.isWellFormed() || !isWithinGlobalSearchQueryLimit(query)) return undefined;
  return searchPageHref(locale, new URLSearchParams({ q: query }));
}

/** Header Search owns delivery, cancellation, timeout, limits and admission of the full native page. */
export const lookupEntries: HeaderSuggestionLoader = async (text, locale, signal) => {
  if (!text.isWellFormed() || !validSuggestionText(text)) throw new TypeError('Invalid suggestion prefix');
  const page = await loadGlobalHeaderSuggestions(text, locale, signal);
  for (const { labels, type } of page.subjects) {
    const title = localizedLabel(labels, locale).text;
    if (!title.trim() || !title.isWellFormed() || !type.trim()) throw new TypeError('Invalid entry suggestion');
  }
  return page;
};
