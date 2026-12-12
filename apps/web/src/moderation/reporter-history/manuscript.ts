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

/** The release in this action is independent of the submitted document revision. */
export function reportedChapter(documentId: string, href: string) {
  const match = publishedChapter.exec(href);
  if (!match) return null;
  const [, catalogueId, occurrence, release, language] = match;
  if (
    !catalogueId ||
    !occurrence ||
    !release ||
    catalogueId === documentId ||
    !sameManuscriptRoute(documentId, catalogueId) ||
    !sameManuscriptRoute(documentId, occurrence) ||
    !sameManuscriptRoute(documentId, release) ||
    (language !== undefined && canonicalLanguageKey(language) !== language)
  )
    return null;
  return { catalogueId, occurrence, release, language };
}

export function isManuscriptHistoryHref(documentId: string, href: string): boolean {
  return isManuscriptOpeningHref(documentId, href) || reportedChapter(documentId, href) !== null;
}
