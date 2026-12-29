import { PAGE_GLOBAL_CONTEXT, pickLanguage } from '@rezics/composition';
import { subjectAboutTranslations, supportsSubjectAbout } from '@rezics/definitions/about-post';
import type { SubjectPageData } from '../features/pages/page-model';
import { subjectCatalogueTagDefinitions } from '../features/pages/subject-catalogue-metadata';
import { originalLanguage } from './language';
import type { Subject } from './read-contract';

/** Only the ordinary selected Subject projection can place an article. A translation is its own decision. */
export function subjectIntroduction(
  page: Pick<SubjectPageData, 'subject' | 'account' | 'context' | 'catalogue'>,
  subject: Subject,
  locale: string,
  requestedLanguage?: string,
) {
  if (page.account || page.subject !== subject.id || (page.context?.id ?? PAGE_GLOBAL_CONTEXT) !== subject.context)
    return;
  const release = subjectCatalogueTagDefinitions(subject, page.catalogue);
  if (!supportsSubjectAbout(subject.type, release)) return;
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
