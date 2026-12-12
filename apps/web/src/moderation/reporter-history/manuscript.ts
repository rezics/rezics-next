import { canonicalLanguageKey } from '@rezics/definitions/language';

const hostedId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-([0-9a-f]{4})[0-9a-f]{8}$/;

/** The document, submitted revision and public selection share one native route. */
export function sameManuscriptRoute(documentId: string, id: string | null | undefined): boolean {
  const route = hostedId.exec(documentId)?.[1];
  return route !== undefined && !!id && hostedId.exec(id)?.[1] === route;
}

export function isManuscriptOpeningHref(documentId: string, href: string): boolean {
  return hostedId.test(documentId) && href === `/v1/hostedCatalogues/${documentId}/opening`;
}

const publishedChapter =
  /^\/v1\/hostedCatalogues\/([^/]+)\/occurrences\/([^/]+)\/body\?kind=publication&revisionId=([^&]+)(?:&language=([^&]+))?$/;

/** Only the opening is its own catalogue. A chapter's URL names the frozen release,
 * independently of the submitted document revision. History supplies no digest for a reader pin. */
export function isManuscriptHistoryHref(documentId: string, href: string): boolean {
  if (isManuscriptOpeningHref(documentId, href)) return true;
  const match = publishedChapter.exec(href);
  if (!match) return false;
  const [, catalogueId, occurrenceId, releaseId, language] = match;
  return (
    catalogueId !== documentId &&
    sameManuscriptRoute(documentId, catalogueId) &&
    sameManuscriptRoute(documentId, occurrenceId) &&
    sameManuscriptRoute(documentId, releaseId) &&
    (language === undefined || canonicalLanguageKey(language) === language)
  );
}
