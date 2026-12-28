import { PAGE_GLOBAL_CONTEXT, pickLanguage } from '@rezics/composition';
import { ABOUT_POST, aboutTranslations } from '@rezics/definitions/about-post';
import type { SubjectPageData } from '../features/pages/page-model';
import { subjectCatalogueTagDefinitions } from '../features/pages/subject-catalogue-metadata';
import { originalLanguage } from './language';
import type { Subject } from './read-contract';

/** An unresolved choice, an invalid statement or an ambiguous language cannot supply an introduction. */
export function subjectAboutTranslations(subject: Subject) {
  if (subject.resolution?.[ABOUT_POST]) return;
  const rows = subject.statements[ABOUT_POST];
  if (!Array.isArray(rows) || !rows.length) return;
  return aboutTranslations(
    rows.map((row) => ({
      candidate: row?.property?.id === ABOUT_POST && row.property.data_type === 'monolingualtext' ? row.id : null,
      statement: row,
    })),
  );
}

/** Only the ordinary selected Subject projection can place an article. A translation is its own decision. */
export function subjectIntroduction(
  page: Pick<SubjectPageData, 'subject' | 'account' | 'context' | 'catalogue'>,
  subject: Subject,
  locale: string,
  requestedLanguage?: string,
) {
  const slot = ABOUT_POST;
  if (page.account || page.subject !== subject.id || (page.context?.id ?? PAGE_GLOBAL_CONTEXT) !== subject.context)
    return;
  const release = subjectCatalogueTagDefinitions(subject, page.catalogue);
  const property = release?.properties[slot];
  if (
    !release?.types[subject.type]?.properties.includes(slot) ||
    property?.datatype !== 'monolingualtext' ||
    !property.multivalued
  )
    return;
  const translations = subjectAboutTranslations(subject);
  if (!translations) return;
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
