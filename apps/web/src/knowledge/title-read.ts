import type { PageTrail } from '../search/visited-pages';
import { isKnowledgeId } from './private-knowledge';

export type TitleRequest = { titlePrefix: string; cursor: string | null };
type TitleRow = { documentId: string; placementId: string; title: string; ancestors: string[] };
type TitleRevision = { structureRevisionId: string; titleRevisionId: string };
export type TitlePosition = TitleRequest & { trail: PageTrail; revision?: TitleRevision };
export type TitleRead =
  | { state: 'ready'; rows: TitleRow[]; next: string | null; revision: TitleRevision }
  | { state: 'changed' | 'unavailable' | 'denied' | 'signed-out' | 'retired' };

const unavailable = { state: 'unavailable' } as const;
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function title(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 512 && !!value.trim() && !value.includes('\0');
}
function folded(value: string) {
  return Array.from(value.trim(), (letter) => letter.toLowerCase()).join('');
}

/** Ordinary outline pages can share the endpoint, never the result shape or scope. */
export function admitTitlePage(status: number, value: unknown, notebookId: string, request: TitleRequest): TitleRead {
  if (status === 401 || status === 403 || status === 404) return { state: 'denied' };
  if (status === 409 || (status === 400 && request.cursor !== null)) return { state: 'changed' };
  if (status !== 200 || !record(value)) return unavailable;
  const { placements, next, titleRevisionId, structureRevisionId } = value;
  if (
    value.notebookId !== notebookId ||
    value.titlePrefix !== request.titlePrefix ||
    value.parentPlacementId !== null ||
    !isKnowledgeId(structureRevisionId) ||
    !isKnowledgeId(titleRevisionId) ||
    !Array.isArray(placements) ||
    placements.length > 20 ||
    !(next === null || (typeof next === 'string' && next.length > 0 && next.length <= 4096 && next !== request.cursor))
  )
    return unavailable;
  const rows: TitleRow[] = [];
  const prefix = folded(request.titlePrefix);
  for (const row of placements) {
    if (
      !record(row) ||
      !isKnowledgeId(row.documentId) ||
      !isKnowledgeId(row.placementId) ||
      !title(row.title) ||
      !folded(row.title).startsWith(prefix) ||
      !Array.isArray(row.ancestors) ||
      row.ancestors.length > 31 ||
      !row.ancestors.every(title) ||
      (row.ancestors.length === 0 ? row.parentPlacementId !== null : !isKnowledgeId(row.parentPlacementId)) ||
      rows.some((seen) => seen.documentId === row.documentId || seen.placementId === row.placementId)
    )
      return unavailable;
    rows.push({ documentId: row.documentId, placementId: row.placementId, title: row.title, ancestors: row.ancestors });
  }
  return { state: 'ready', rows, next, revision: { structureRevisionId, titleRevisionId } };
}
