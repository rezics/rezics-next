import {
  canonicalLanguageKey,
  languageRanges,
  MAX_LANGUAGE_KEY_LENGTH,
  MAX_LANGUAGE_PREFERENCES,
} from '@rezics/definitions/language';

// A matching explicit range proves chooseLabel returns before the original language.
// A primary subtag longer than one character also survives RFC 4647 truncation.
export function summaryLanguageProofKeys(languages: readonly string[]): string[] {
  const keys = new Set<string>();
  for (const range of languages.slice(0, MAX_LANGUAGE_PREFERENCES)) {
    if (range.length > MAX_LANGUAGE_KEY_LENGTH || languageRanges(null, range)[0] !== range) continue;
    keys.add(range);
    const primary = range.split('-', 1)[0]!;
    if (primary.length > 1) keys.add(primary.toLowerCase());
  }
  return [...keys];
}

/** Reuse only the complete requested-language batch plan without edition slots or publication dates. */
export function summaryStatementName(
  subjects: number,
  requestedLanguage: boolean,
  hasRepresentativeSlots: boolean,
  hasPublicationDates: boolean,
): string | undefined {
  if (subjects === 1) return requestedLanguage ? 'semantic_single_summary_language_v1' : 'semantic_single_summary_v1';
  if (requestedLanguage && subjects > 1 && !hasRepresentativeSlots && !hasPublicationDates)
    return 'semantic_batch_summary_language_v1';
}

/** Exact SQL keys must cover canonical and supplied spellings, including
 * lower-case stored terms. Reserve space for every explicit preference before
 * truncating or expanding any one tag. Definitions chooses the disclosed label.
 */
export function boundedLabelLanguages(languages: readonly string[]): string[] {
  const limit = 64;
  const keys = new Set<string>(['en']);
  const ranges = languages
    .slice(0, MAX_LANGUAGE_PREFERENCES)
    .filter((range) => range.length <= MAX_LANGUAGE_KEY_LENGTH && languageRanges(null, range)[0] === range);
  const include = (key: string) => {
    if (keys.size < limit && key.length <= MAX_LANGUAGE_KEY_LENGTH) keys.add(key);
  };
  const parents = (range: string) => {
    const parts = range.split('-');
    while (parts.length && keys.size < limit) {
      parts.pop();
      if (parts.at(-1)?.length === 1) parts.pop();
      if (parts.length) include(parts.join('-'));
    }
  };
  const canonical = ranges.map((range) => canonicalLanguageKey(range) ?? range.toLowerCase());
  for (const range of canonical) include(range);
  for (const range of ranges) {
    include(range.toLowerCase());
    include(range);
  }
  for (const range of canonical) parents(range);
  for (const range of ranges) {
    parents(range.toLowerCase());
    parents(range);
  }
  for (const range of [...canonical, 'en']) {
    if (keys.size === limit) break;
    // A valid HTTP language range need not be an Intl locale.
    const key = canonicalLanguageKey(range);
    if (!key) continue;
    const likely = new Intl.Locale(key).maximize().toString();
    include(likely);
    include(likely.toLowerCase());
    parents(likely);
    parents(likely.toLowerCase());
  }
  return [...keys];
}
