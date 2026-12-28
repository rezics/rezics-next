import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { EstimateProperty } from './estimate-comparison';
import type { HostedEstimates } from './native-api';

export function contentsEstimate({ chapterCount, characterCount, wordCount }: HostedEstimates, locale: Locale) {
  const numbers = new Intl.NumberFormat(locale);
  const plural = new Intl.PluralRules(locale);
  const chapters =
    plural.select(chapterCount) === 'one' ? m.studio_release_chapters_one : m.studio_release_chapters_other;
  const label = chapters({ count: numbers.format(chapterCount) }, { locale });
  if (wordCount !== undefined && (characterCount === undefined || ['en', 'fr', 'de', 'es'].includes(locale))) {
    const words = plural.select(wordCount) === 'one' ? m.book_reader_words_one : m.book_reader_words_other;
    return `${label} · ${words({ count: numbers.format(wordCount) }, { locale })}`;
  }
  if (characterCount === undefined) return label;
  const characters =
    plural.select(characterCount) === 'one' ? m.book_reader_characters_one : m.book_reader_characters_other;
  return `${label} · ${characters({ count: numbers.format(characterCount) }, { locale })}`;
}

export function estimateLabel(property: EstimateProperty, amount: number, locale: Locale) {
  const label = {
    'rezics:characterCount': m.search_book_characters,
    'schema:wordCount': m.search_book_words,
    'rezics:chapterCount': m.search_book_chapters,
  }[property];
  return `${label({}, { locale })} · ${new Intl.NumberFormat(locale).format(amount)}`;
}
