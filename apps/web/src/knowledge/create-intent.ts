import { publicNoteStart, type PublicNoteStart } from './public-reference';
import { isKnowledgeId, parseKnowledgeChildNoteAddress, type KnowledgeChildNoteAddress } from './private-knowledge';

type CreationSearch = PublicNoteStart | { rootNotebookId: string } | KnowledgeChildNoteAddress;

/** Check the whole address before projecting it. Only an empty search can start a memo. */
export function knowledgeCreationSearch(search: Record<string, unknown>): CreationSearch | null {
  const keys = Object.keys(search);
  if (keys.length === 1 && isKnowledgeId(search.rootNotebookId)) return { rootNotebookId: search.rootNotebookId };
  if (keys.length === 4) return parseKnowledgeChildNoteAddress(search);
  return publicNoteStart(search);
}

export function knowledgeCreationIntent(search: CreationSearch) {
  if ('rootNotebookId' in search) return { kind: 'create' as const, rootNotebookId: search.rootNotebookId };
  if ('notebookId' in search) return { kind: 'create' as const, child: search };
  if ('destination' in search) return { kind: 'choose' as const, chapter: undefined };
  if (search.subjectId) return { kind: 'create' as const, ...search, subjectId: search.subjectId };
  if (search.chapter) return { kind: 'choose' as const, chapter: search.chapter };
  return { kind: 'memo' as const };
}
