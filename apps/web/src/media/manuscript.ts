import { canonicalLanguageKey } from '@rezics/definitions/language';
import { coverSrc, variantPath } from './cover-src';

export type ManuscriptMediaSelection = Readonly<{
  catalogueId: string;
  documentId: string;
  revisionId: string;
  sha256: string;
  publicationId?: string;
  occurrenceId?: string;
  language?: string;
}>;

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Build only the exact native selector. Never serialize the caller's enclosing document. */
export function manuscriptMediaQuery(selection: ManuscriptMediaSelection) {
  const { catalogueId, documentId, revisionId, sha256, publicationId, occurrenceId, language } = selection;
  if (
    typeof sha256 !== 'string' ||
    !id.test(catalogueId) ||
    !id.test(documentId) ||
    !id.test(revisionId) ||
    !/^[0-9a-f]{64}$/.test(sha256)
  )
    throw new TypeError('Invalid manuscript target');
  const target = {
    manuscriptCatalogueId: catalogueId,
    manuscriptDocumentId: documentId,
    manuscriptRevisionId: revisionId,
    manuscriptSha256: sha256,
  };
  if (publicationId === undefined && occurrenceId === undefined && language === undefined) return target;
  if (
    documentId === catalogueId ||
    !publicationId ||
    !occurrenceId ||
    !id.test(publicationId) ||
    !id.test(occurrenceId) ||
    (language !== undefined && (typeof language !== 'string' || canonicalLanguageKey(language) !== language))
  )
    throw new TypeError('Invalid manuscript release selection');
  return {
    ...target,
    manuscriptPublicationId: publicationId,
    manuscriptOccurrenceId: occurrenceId,
    ...(language === undefined ? {} : { manuscriptLanguage: language }),
  };
}

export function manuscriptMediaFromUrl(params: URLSearchParams): ManuscriptMediaSelection | undefined {
  const get = (name: string) => {
    const values = params.getAll(name);
    if (values.length > 1) throw new TypeError('Duplicate manuscript selector');
    return values[0];
  };
  const catalogueId = get('manuscriptCatalogueId');
  const documentId = get('manuscriptDocumentId');
  const revisionId = get('manuscriptRevisionId');
  const sha256 = get('manuscriptSha256');
  const publicationId = get('manuscriptPublicationId');
  const occurrenceId = get('manuscriptOccurrenceId');
  const language = get('manuscriptLanguage');
  if (
    [catalogueId, documentId, revisionId, sha256, publicationId, occurrenceId, language].every(
      (field) => field === undefined,
    )
  )
    return undefined;
  if (!catalogueId || !documentId || !revisionId || !sha256) throw new TypeError('Incomplete manuscript target');
  return {
    catalogueId,
    documentId,
    revisionId,
    sha256,
    ...(publicationId === undefined ? {} : { publicationId }),
    ...(occurrenceId === undefined ? {} : { occurrenceId }),
    ...(language === undefined ? {} : { language }),
  };
}

export function documentImageSrc(
  image: { id: string; manuscript?: ManuscriptMediaSelection },
  variant: { format: 'avif' | 'webp'; width: number },
) {
  if (!image.manuscript) return coverSrc(image.id, variant.format, variant.width);
  const path = variantPath(image.id, variant.format, variant.width);
  return `${path}?${new URLSearchParams(manuscriptMediaQuery(image.manuscript))}`;
}
