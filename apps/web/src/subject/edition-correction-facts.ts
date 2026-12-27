import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { languageName } from './language';
import { readingDateText, timePresentation } from './time-presentation';
import { defaultReader } from './reader-settings';
import { bestRank, pageText, spoilerLevel } from '../features/pages/reading-values';

/** The picker and editor use the same unambiguous, public Global facts. */
export function editionCorrectionFacts(reading: SubjectRead, locale: string) {
  const { subject, related } = reading;
  if (subject.type !== 'bf:Instance' || subject.context !== PAGE_GLOBAL_CONTEXT) return null;
  const parts = ['wdt:P437', 'schema:datePublished', 'schema:inLanguage', 'schema:isbn']
    .flatMap((property) => {
      const selected = bestRank(subject.statements[property] ?? []);
      const fact = selected[0];
      if (
        selected.length !== 1 ||
        !fact ||
        fact.property.id !== property ||
        fact.qualifiers.length ||
        spoilerLevel(fact) > defaultReader.spoilerLevel ||
        fact.value.type !== 'value'
      )
        return [];
      const content = fact.value.content;
      if (property === 'schema:datePublished' && fact.property.data_type === 'time') {
        const date = timePresentation(content, locale);
        return date.state === 'supported' ? [readingDateText(date, locale)] : [];
      }
      if (typeof content !== 'string') return [];
      if (property === 'schema:inLanguage' && fact.property.data_type === 'string')
        return [languageName(content, locale)];
      if (property === 'wdt:P437' && fact.property.data_type === 'wikibase-item' && Object.hasOwn(related, content))
        return [pageText(related[content]?.labels, locale).text];
      return property === 'schema:isbn' && fact.property.data_type === 'external-id' ? ['ISBN\u00a0' + content] : [];
    })
    .filter(Boolean);
  return parts.join(' · ');
}
