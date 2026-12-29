import {
  bookCharacters,
  bookChapters,
  bookWords,
  bookCountProperties,
  type BookCount,
} from '../subject/book-count-properties';
import { canonicalQuantityDecimal } from '@rezics/filter';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

export function bookCountNumber(property: string, digits: string, locale: string) {
  if (
    property === bookCharacters &&
    digits.length > 4 &&
    digits.endsWith('00') &&
    (locale === 'zh-Hans' || locale === 'zh-Hant')
  ) {
    const fraction = digits.slice(-4).replace(/0+$/, '');
    return digits.slice(0, -4) + (fraction ? '.' + fraction : '') + (locale === 'zh-Hans' ? '万' : '萬');
  }
  return BigInt(digits).toLocaleString(locale);
}

/** A catalogue total belongs to one holder. A range, an unknown or an unavailable statement has no point value. */
export function bookLengthLabels(type: string, locale: string, read: (property: BookCount) => unknown): string[] {
  if (type !== 'schema:Book' && type !== 'bf:Instance') return [];
  const options = { locale: locale as Locale };
  const messages = {
    [bookCharacters]: [m.book_overview_character, m.book_overview_characters],
    [bookWords]: [m.book_overview_word, m.book_overview_words],
    [bookChapters]: [m.studio_release_chapters_one, m.studio_release_chapters_other],
  } as const;
  return bookCountProperties.flatMap((property) => {
    const raw = read(property);
    if (!raw || typeof raw !== 'object' || !('unit' in raw) || raw.unit !== '1' || !('amount' in raw)) return [];
    const digits = canonicalQuantityDecimal(raw.amount);
    if (
      digits === undefined ||
      !/^\d+$/.test(digits) ||
      ('lowerBound' in raw && canonicalQuantityDecimal(raw.lowerBound) !== digits) ||
      ('upperBound' in raw && canonicalQuantityDecimal(raw.upperBound) !== digits)
    )
      return [];
    const count = bookCountNumber(property, digits, locale);
    if (property === bookCharacters && (locale === 'zh-Hans' || locale === 'zh-Hant'))
      return [m.search_book_band_chip({ range: count }, options)];
    const message = messages[property][digits === '1' ? 0 : 1];
    return [message({ count }, options)];
  });
}

export function BookLength({ lengths, label }: { lengths: readonly string[]; label?: string }) {
  if (!lengths.length) return null;
  return (
    <p
      data-slot="book-length"
      className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground tabular-nums wrap-anywhere"
    >
      {label && <span>{label}</span>}
      {lengths.map((text) => (
        <bdi key={text}>{text}</bdi>
      ))}
    </p>
  );
}
