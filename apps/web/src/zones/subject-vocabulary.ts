import { isAssetShelf } from '@rezics/client/distribution';
import { gameTypes } from '../features/catalogue/contract/media-types';
import type { SubjectPageData } from '../features/pages/page-model';
import { subjectBody } from '../features/pages/subject-read';
import { subjectCatalogueTagDefinitions } from '../features/pages/subject-catalogue-metadata';

/** The public overview may supply vocabulary only. Keep the Zone's own admitted record and actions. */
export function corroborateZoneSubject(page: SubjectPageData, overview: SubjectPageData): SubjectPageData {
  if (!page.subject || page.subject !== overview.subject || page.account || overview.account || page.catalogue)
    return page;
  const { catalogue } = overview;
  if (!catalogue || catalogue.state !== 'released') return page;
  if (
    catalogue.type !== 'schema:Event' &&
    !isAssetShelf(catalogue.type) &&
    !gameTypes.some((type) => type === catalogue.type)
  )
    return page;
  const local = subjectBody(page);
  const native = subjectBody(overview);
  if (!local || !native || local.account || native.account) return page;
  const { subject } = local;
  const definitions = subjectCatalogueTagDefinitions(subject, catalogue);
  if (
    !subject.context ||
    !Number.isSafeInteger(subject.revision) ||
    subject.type !== native.subject.type ||
    subject.revision !== native.subject.revision ||
    subject.release !== native.subject.release ||
    subject.context !== native.subject.context ||
    (page.context && subject.context !== page.context.id) ||
    (overview.context && subject.context !== overview.context.id) ||
    !definitions?.types[subject.type]
  )
    return page;
  return {
    ...page,
    zoneSubjectVocabulary: { state: 'released', type: subject.type, digest: subject.release, definitions },
  };
}
