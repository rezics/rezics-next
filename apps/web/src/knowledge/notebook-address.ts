import { isKnowledgeId, isRecord, type KnowledgePrivateAddress } from './private-knowledge';

// Unlike public links, notebook IDs and repair tokens must already be lowercase.
export function privateKnowledgeId(value: unknown): string | null {
  return isKnowledgeId(value) ? value : null;
}

export function parseKnowledgePrivateAddress(value: unknown): KnowledgePrivateAddress | null {
  if (!isRecord(value) || !isKnowledgeId(value.notebookId) || !isKnowledgeId(value.documentId)) return null;
  return { notebookId: value.notebookId, documentId: value.documentId };
}
