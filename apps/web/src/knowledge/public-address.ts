// Only fixed start names can travel between product sites. A name never conveys access.
export type KnowledgeStart = 'notebooks' | 'table' | 'journal' | 'templates' | 'tasks';

export function isKnowledgeStart(view: unknown): view is KnowledgeStart {
  return view === 'notebooks' || view === 'table' || view === 'journal' || view === 'templates' || view === 'tasks';
}

/** Native Knowledge identifiers are lowercase UUID strings. */
export const knowledgeIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const sha256Pattern = /^[0-9a-f]{64}$/;

export type KnowledgeReadRequest = {
  documentId: string;
  revisionId: string | null;
  locale: string;
  citation?: KnowledgeExactCitation;
};
export type KnowledgeExactCitation = Readonly<{ sha256: string; blockId?: string; publicationId?: string }>;

export type KnowledgePassage = Omit<KnowledgeReadRequest, 'locale'>;
export const sharedSourceLimit = 4;

export function samePassage(left: KnowledgePassage, right: KnowledgePassage) {
  return (
    left.documentId === right.documentId &&
    left.revisionId === right.revisionId &&
    left.citation?.blockId === right.citation?.blockId
  );
}

/** Admit one native identifier at the route or query boundary. */
export function knowledgeId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  return knowledgeIdPattern.test(id) ? id : null;
}

/** Live reads omit revisionId; an explicit exact address must carry one native identifier. */
export function knowledgeRevisionQuery(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return knowledgeId(value);
}

export function knowledgeLiveHref(locale: string, documentId: string): string {
  return `/${encodeURIComponent(locale)}/knowledge/documents/${encodeURIComponent(documentId)}`;
}

export function knowledgeExactHref(
  locale: string,
  documentId: string,
  revisionId: string,
  citation?: KnowledgeExactCitation,
): string {
  const search = new URLSearchParams({ revisionId });
  if (citation) {
    search.set('sha256', citation.sha256);
    if (citation.blockId !== undefined) search.set('blockId', citation.blockId);
    if (citation.publicationId !== undefined) search.set('publicationId', citation.publicationId);
  }
  return `${knowledgeLiveHref(locale, documentId)}?${search}`;
}

export function parseKnowledgeExactCitation(
  sha256: unknown,
  blockId: unknown,
  publication?: unknown,
): KnowledgeExactCitation | null {
  if (typeof sha256 !== 'string' || !sha256Pattern.test(sha256)) return null;
  if (blockId !== undefined && (typeof blockId !== 'string' || blockId.length === 0 || blockId.length > 256))
    return null;
  const publicationId = knowledgeId(publication);
  if (publication !== undefined && publicationId === null) return null;
  return {
    sha256,
    ...(blockId === undefined ? {} : { blockId }),
    ...(publicationId === null ? {} : { publicationId }),
  };
}

export function knowledgeDocumentRequest(
  documentId: string,
  revisionId: string | undefined,
  locale: string,
  search?: Partial<KnowledgeExactCitation>,
): KnowledgeReadRequest | null {
  const id = knowledgeId(documentId);
  if (!id) return null;
  const pinned = search?.sha256 !== undefined || search?.blockId !== undefined || search?.publicationId !== undefined;
  const citation = pinned ? parseKnowledgeExactCitation(search?.sha256, search?.blockId, search?.publicationId) : null;
  if (pinned && !citation) return null;
  if (revisionId === undefined) return pinned ? null : { documentId: id, revisionId: null, locale };
  const exact = knowledgeId(revisionId);
  return exact ? { documentId: id, revisionId: exact, locale, ...(citation ? { citation } : {}) } : null;
}
