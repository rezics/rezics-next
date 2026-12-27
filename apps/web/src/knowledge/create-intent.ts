import { chapterSource } from './chapter-source';
import { citationSource } from './reference-paste';
import { isKnowledgeId, parseKnowledgeChildNoteAddress, type KnowledgeChildNoteAddress } from './private-knowledge';

type CreationSearch =
  | { subjectId?: string; chapter?: string; citation?: string }
  | { destination: 'notebook' }
  | { rootNotebookId: string }
  | KnowledgeChildNoteAddress;

/** Check the whole address before projecting it. Only an empty search can start a memo. */
export function knowledgeCreationSearch(search: Record<string, unknown>): CreationSearch | null {
  const keys = Object.keys(search);
  if (!keys.length) return {};
  if (keys.length === 1 && search.destination === 'notebook') return { destination: 'notebook' };
  if (keys.length === 1 && isKnowledgeId(search.rootNotebookId)) return { rootNotebookId: search.rootNotebookId };
  if (keys.length === 4) return parseKnowledgeChildNoteAddress(search);
  if ('citation' in search) {
    const citation = citationSource(search.citation, search.subjectId);
    return keys.length === 2 && citation && isKnowledgeId(search.subjectId)
      ? { subjectId: search.subjectId, citation }
      : null;
  }
  if (keys.some((key) => key !== 'chapter' && key !== 'subjectId')) return null;
  const chapter = chapterSource(search.chapter);
  if ('chapter' in search && !chapter) return null;
  if ('subjectId' in search && !isKnowledgeId(search.subjectId)) return null;
  return {
    ...(chapter ? { chapter } : {}),
    ...(isKnowledgeId(search.subjectId) ? { subjectId: search.subjectId } : {}),
  };
}

export function knowledgeCreationIntent(search: CreationSearch) {
  if ('rootNotebookId' in search) return { kind: 'create' as const, rootNotebookId: search.rootNotebookId };
  if ('notebookId' in search) return { kind: 'create' as const, child: search };
  if ('destination' in search) return { kind: 'choose' as const, chapter: undefined };
  if (search.subjectId) return { kind: 'create' as const, ...search, subjectId: search.subjectId };
  if (search.chapter) return { kind: 'choose' as const, chapter: search.chapter };
  return { kind: 'memo' as const };
}
