import { PAGE_GLOBAL_CONTEXT, pickLanguage } from '@rezics/composition';
import { ABOUT_POST, aboutPostStatement } from '@rezics/definitions/about-post';
import type { SubjectPageData } from '../features/pages/page-model';
import { subjectCatalogueTagDefinitions } from '../features/pages/subject-catalogue-metadata';
import { originalLanguage } from './language';
import type { Subject } from './types';

/** Only the ordinary selected Subject projection can place an article. A translation is its own decision. */
export function subjectIntroduction(
  page: Pick<SubjectPageData, 'subject' | 'account' | 'context' | 'catalogue'>,
  subject: Subject,
  locale: string,
  requestedLanguage?: string,
) {
  const slot = ABOUT_POST;
  if (
    page.account ||
    page.subject !== subject.id ||
    (page.context?.id ?? PAGE_GLOBAL_CONTEXT) !== subject.context ||
    subject.resolution?.[slot]
  )
    return;
  const rows = subject.statements[slot];
  if (!Array.isArray(rows) || !rows.length) return;
  const release = subjectCatalogueTagDefinitions(subject, page.catalogue);
  const property = release?.properties[slot];
  if (
    !release?.types[subject.type]?.properties.includes(slot) ||
    property?.datatype !== 'monolingualtext' ||
    !property.multivalued
  )
    return;
  const translations = new Map<string, NonNullable<ReturnType<typeof aboutPostStatement>> & { candidate: string }>();
  for (const row of rows) {
    if (row?.rank === 'deprecated') continue;
    const target = aboutPostStatement(row);
    if (
      !target ||
      !row.id ||
      (row.rank !== 'preferred' && row.rank !== 'normal') ||
      row.property?.id !== slot ||
      row.property.data_type !== 'monolingualtext' ||
      translations.size >= 32 ||
      translations.has(target.language)
    )
      return;
    translations.set(target.language, { ...target, candidate: row.id });
  }
  const language = requestedLanguage ?? pickLanguage(translations.keys(), locale, originalLanguage(subject));
  const target = language && translations.get(language);
  if (!target) return;
  return {
    owner: { kind: 'subject' as const, id: subject.id, context: subject.context },
    ...target,
    release: subject.release,
    revision: subject.revision,
  };
}
