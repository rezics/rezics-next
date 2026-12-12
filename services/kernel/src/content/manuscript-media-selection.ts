import { canonicalLanguageKey } from '@rezics/definitions/language';
import { routeOf } from '../route/contract.ts';
import type { HostedDocumentTarget } from './hosted-chapters-model.ts';

export type ManuscriptMediaSelection = HostedDocumentTarget &
  Readonly<{
    publicationId?: string;
    occurrenceId?: string;
    language?: string;
  }>;

/** Missing release coordinates select owner-only chapter access. A partial
 * release must never degrade to that path, including for a signed-in author. */
export function validManuscriptSelection(selection: ManuscriptMediaSelection): boolean {
  const { catalogueId, documentId, revisionId, sha256, publicationId, occurrenceId, language } = selection;
  const route = routeOf(catalogueId);
  if (
    route === null ||
    routeOf(documentId) !== route ||
    routeOf(revisionId) !== route ||
    typeof sha256 !== 'string' ||
    !/^[0-9a-f]{64}(?![\s\S])/.test(sha256)
  )
    return false;
  if (publicationId === undefined) return occurrenceId === undefined && language === undefined;
  return (
    catalogueId !== documentId &&
    routeOf(publicationId) === route &&
    occurrenceId !== undefined &&
    routeOf(occurrenceId) === route &&
    (language === undefined || (typeof language === 'string' && canonicalLanguageKey(language) === language))
  );
}

export function manuscriptMediaSelectionFromQuery(
  query: Readonly<{
    manuscriptCatalogueId?: string;
    manuscriptDocumentId?: string;
    manuscriptRevisionId?: string;
    manuscriptSha256?: string;
    manuscriptPublicationId?: string;
    manuscriptOccurrenceId?: string;
    manuscriptLanguage?: string;
  }>,
): ManuscriptMediaSelection | undefined {
  const {
    manuscriptCatalogueId: catalogueId,
    manuscriptDocumentId: documentId,
    manuscriptRevisionId: revisionId,
    manuscriptSha256: sha256,
    manuscriptPublicationId: publicationId,
    manuscriptOccurrenceId: occurrenceId,
    manuscriptLanguage: language,
  } = query;
  if (
    [catalogueId, documentId, revisionId, sha256, publicationId, occurrenceId, language].every(
      (field) => field === undefined,
    )
  )
    return undefined;
  if (!catalogueId || !documentId || !revisionId || !sha256) throw new TypeError('Incomplete manuscript selection');
  const selection = {
    catalogueId,
    documentId,
    revisionId,
    sha256,
    ...(publicationId !== undefined ? { publicationId } : {}),
    ...(occurrenceId !== undefined ? { occurrenceId } : {}),
    ...(language !== undefined ? { language } : {}),
  };
  if (!validManuscriptSelection(selection)) throw new TypeError('Invalid manuscript selection');
  return selection;
}
