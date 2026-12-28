import type { SubjectRead } from '@rezics/client';
import { bestRank, pageText, spoilerLevel, type Stmt } from '../features/pages/reading-values';
import { editionDescriptionLabel } from '../features/pages/work-description';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { languageName } from '../subject/language';

/** Only facts on this record can distinguish it from other editions. Never infer a particular edition from a work. */
export function saveLinkFacts(
  { subject, related, summary }: Pick<SubjectRead, 'subject' | 'related'> & { summary?: SubjectRead['summary'] | null },
  locale: Locale,
) {
  function scalar(property: string, kind: string) {
    const statements = subject.statements as unknown as Record<string, Stmt[]>;
    const visible = bestRank((statements[property] ?? []).filter((row) => spoilerLevel(row) === 0));
    if (visible.length !== 1) return;
    const row = visible[0]!;
    if (row.property.data_type !== kind || row.value.type !== 'value') return;
    return typeof row.value.content === 'string' ? row.value.content.trim() : undefined;
  }
  const format = scalar('wdt:P437', 'wikibase-item');
  const language = scalar('schema:inLanguage', 'string');
  const isbn = scalar('schema:isbn', 'external-id');
  const translator = subject.type === 'bf:Instance' && scalar('schema:translator', 'wikibase-item');
  const name = translator && Object.hasOwn(related, translator) && pageText(related[translator]?.labels, locale).text;
  // Keep the short name from the edition list when a translator does not already distinguish the choice.
  const listing =
    subject.type === 'bf:Instance' && !name && summary?.id === subject.id
      ? editionDescriptionLabel(summary.description, pageText(subject.labels, locale).text)
      : undefined;
  return [
    listing,
    language && languageName(language, locale),
    format && Object.hasOwn(related, format) && pageText(related[format]?.labels, locale).text,
    name && `${m.literary_edition_compare_translator({}, { locale })} ${name}`,
    isbn && m.library_goodreads_isbn({ value: isbn }, { locale }),
  ].filter((fact): fact is string => !!fact);
}
