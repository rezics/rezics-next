import { notFound } from '@tanstack/react-router';
import { knowledgeDiscoverySearch } from './discovery-visit';
import { knowledgeRevisionQuery, parseKnowledgeExactCitation, type KnowledgeExactCitation } from './public-address';
export { knowledgeDocumentRequest } from './public-address';

type KnowledgeDocumentSearch = { revisionId?: string; returnTo?: string } & Partial<KnowledgeExactCitation>;

export function knowledgeDocumentSearch(search: Record<string, unknown>): KnowledgeDocumentSearch {
  const returning = knowledgeDiscoverySearch(search);
  const pinned = search.sha256 !== undefined || search.blockId !== undefined || search.publicationId !== undefined;
  if (!pinned && (search.revisionId === undefined || search.revisionId === '')) return returning;
  const revisionId = knowledgeRevisionQuery(search.revisionId);
  if (!revisionId) throw notFound();
  if (!pinned) return { revisionId, ...returning };
  const citation = parseKnowledgeExactCitation(search.sha256, search.blockId, search.publicationId);
  if (!citation) throw notFound();
  return { revisionId, ...citation, ...returning };
}
