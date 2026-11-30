import { languageRanges, MAX_LANGUAGE_KEY_LENGTH, MAX_LANGUAGE_PREFERENCES } from '@rezics/definitions/language';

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
