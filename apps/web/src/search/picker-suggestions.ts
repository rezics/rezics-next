import type { FilterDocument } from '@rezics/filter';

/** A field either requires its complete predicate or asks for choices within current Search access. */
export function pickerSuggestionHref(
  text: string,
  locale: string,
  target: FilterDocument | 'work' | 'subject' = 'subject',
) {
  const scope =
    typeof target === 'string' ? `picker=${target}` : `filter=${encodeURIComponent(JSON.stringify(target))}`;
  return `/api/search/suggestions?q=${encodeURIComponent(text)}&locale=${encodeURIComponent(locale)}&${scope}`;
}
