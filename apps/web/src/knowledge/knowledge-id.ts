/** Native Knowledge identifiers are lowercase UUID strings. */
export const knowledgeIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const knowledgeSha256Pattern = /^[0-9a-f]{64}$/;

export type KnowledgeExactCitation = Readonly<{ sha256: string; blockId?: string }>;

export function isKnowledgeId(value: unknown): value is string {
  return typeof value === 'string' && knowledgeIdPattern.test(value);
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

export function parseKnowledgeExactCitation(sha256: unknown, blockId: unknown): KnowledgeExactCitation | null {
  if (typeof sha256 !== 'string' || !knowledgeSha256Pattern.test(sha256)) return null;
  if (blockId === undefined) return { sha256 };
  return typeof blockId === 'string' && blockId.length > 0 && blockId.length <= 256 ? { sha256, blockId } : null;
}
