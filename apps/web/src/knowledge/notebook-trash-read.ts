import { isKnowledgeId } from './private-knowledge';

export const KNOWLEDGE_NOTEBOOK_TRASH_LIMIT = 20;
export const KNOWLEDGE_NOTEBOOK_TRASH_QUERY_MAX = 128;
export type KnowledgeNotebookTrashRequest = Readonly<{ q: string; cursor: string | null }>;
type KnowledgeNotebookTrashRow = Readonly<{
  documentId: string;
  title: string;
  trashedAt: string;
  restoreUntil: string;
}>;
export type KnowledgeNotebookTrashPage = Readonly<{
  documents: readonly KnowledgeNotebookTrashRow[];
  next: string | null;
}>;
export type KnowledgeNotebookTrashRead =
  | { state: 'ready'; page: KnowledgeNotebookTrashPage }
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'not-found'; status: 404 }
  | { state: 'stale'; status: 400 | 409 }
  | { state: 'unavailable'; status: number };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function timestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 20 && value.length <= 40 && Number.isFinite(Date.parse(value));
}

export function admitKnowledgeNotebookTrash(
  status: number,
  value: unknown,
  cursor: string | null = null,
): KnowledgeNotebookTrashRead {
  if (status === 401 || status === 403) return { state: 'denied', status };
  if (status === 404) return { state: 'not-found', status };
  if (status === 409 || (status === 400 && cursor !== null)) return { state: 'stale', status };
  if (status !== 200) return { state: 'unavailable', status: status >= 400 && status <= 599 ? status : 502 };
  if (!record(value)) return { state: 'unavailable', status: 502 };
  const { documents, next } = value;
  if (
    !Array.isArray(documents) ||
    documents.length > KNOWLEDGE_NOTEBOOK_TRASH_LIMIT ||
    !(next === null || (typeof next === 'string' && next.length > 0 && next.length <= 4096 && next !== cursor))
  )
    return { state: 'unavailable', status: 502 };

  const rows: KnowledgeNotebookTrashRow[] = [];
  const seen = new Set<string>();
  for (const row of documents) {
    if (!record(row)) return { state: 'unavailable', status: 502 };
    const { documentId, title, trashedAt, restoreUntil } = row;
    if (
      !isKnowledgeId(documentId) ||
      seen.has(documentId) ||
      typeof title !== 'string' ||
      title.length < 1 ||
      title.length > 512 ||
      !timestamp(trashedAt) ||
      !timestamp(restoreUntil) ||
      Date.parse(restoreUntil) <= Date.parse(trashedAt)
    )
      return { state: 'unavailable', status: 502 };
    seen.add(documentId);
    rows.push({ documentId, title, trashedAt, restoreUntil });
  }
  return { state: 'ready', page: { documents: rows, next } };
}
