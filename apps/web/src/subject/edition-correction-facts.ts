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
  function value(property: string, datatype: string) {
    const selected = bestRank(subject.statements[property] ?? []);
    const fact = selected[0];
    if (
      selected.length !== 1 ||
      !fact ||
      fact.property.id !== property ||
      fact.property.data_type !== datatype ||
      fact.qualifiers.length ||
      spoilerLevel(fact) > defaultReader.spoilerLevel ||
      fact.value.type !== 'value'
    )
      return;
    return fact.value.content;
  }

  const format = value('wdt:P437', 'wikibase-item');
  const date = timePresentation(value('schema:datePublished', 'time'), locale);
  const language = value('schema:inLanguage', 'string');
  const isbn = value('schema:isbn', 'external-id');
  const count = quantityPresentation(value('schema:numberOfPages', 'quantity'), related, locale);
  return {
    format:
      typeof format === 'string' && Object.hasOwn(related, format)
        ? pageText(related[format]?.labels, locale).text
        : '',
    date: date.state === 'supported' ? readingDateText(date, locale) : '',
    language: typeof language === 'string' ? (languageName(language, locale) ?? '') : '',
    isbn: typeof isbn === 'string' ? isbn.trim() : '',
    pages: count?.unitLabel === '' && /^\+[1-9]\d*$/.test(count.numbers) ? count.numbers.slice(1) : '',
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
