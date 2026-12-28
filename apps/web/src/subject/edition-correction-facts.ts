import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { bestRank, pageText, spoilerLevel } from '../features/pages/reading-values';
import { languageName } from './language';
import { quantityPresentation } from './native-quantity';
import { defaultReader } from './reader-settings';
import { readingDateText, timePresentation } from './time-presentation';

/** The picker and editor use the same unambiguous, public Global facts. */
export function editionCorrectionReading({ subject, related }: SubjectRead, locale: string) {
  if (subject.type !== 'bf:Instance' || subject.context !== PAGE_GLOBAL_CONTEXT) return null;
  // null means several public statements. Never reveal the presence of a withheld alternative.
  function field(property: string, datatype: string, present: (content: unknown) => string) {
    const selected = bestRank(subject.statements[property] ?? []);
    if (!selected.length) return '';
    for (const fact of selected) {
      if (
        fact.property.id !== property ||
        fact.property.data_type !== datatype ||
        fact.qualifiers.length ||
        spoilerLevel(fact) > defaultReader.spoilerLevel ||
        fact.value.type !== 'value'
      )
        return '';
    }
    if (selected.length > 1) return null;
    const value = selected[0]!.value;
    return value.type === 'value' ? present(value.content) : '';
  }
  function label(value: unknown) {
    return typeof value === 'string' && Object.hasOwn(related, value)
      ? pageText(related[value]?.labels, locale).text
      : '';
  }
  return {
    format: field('wdt:P437', 'wikibase-item', label),
    publisher: field('schema:publisher', 'wikibase-item', label),
    date: field('schema:datePublished', 'time', (value) => {
      const date = timePresentation(value, locale);
      return date.state === 'supported' ? readingDateText(date, locale) : '';
    }),
    language: field('schema:inLanguage', 'string', (value) =>
      typeof value === 'string' ? (languageName(value, locale) ?? '') : '',
    ),
    isbn: field('schema:isbn', 'external-id', (value) => (typeof value === 'string' ? value.trim() : '')),
    pages: field('schema:numberOfPages', 'quantity', (value) => {
      const count = quantityPresentation(value, related, locale);
      return count?.unitLabel === '' && /^\+[1-9]\d*$/.test(count.numbers) ? count.numbers.slice(1) : '';
    }),
  };
}

export function editionCorrectionSummary({
  format,
  date,
  language,
  isbn,
}: NonNullable<ReturnType<typeof editionCorrectionReading>>) {
  return [format, date, language, isbn && 'ISBN\u00a0' + isbn].filter(Boolean).join(' · ');
}

export function editionCorrectionFacts(reading: SubjectRead, locale: string) {
  const fields = editionCorrectionReading(reading, locale);
  return fields && editionCorrectionSummary(fields);
}
