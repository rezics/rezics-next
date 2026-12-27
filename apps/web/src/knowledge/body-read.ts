import type { PageTrail } from '../search/visited-pages';
import { isKnowledgeId } from './private-knowledge';

export type BodyRequest = { q: string; cursor: string | null };
export type BodyPosition = BodyRequest & {
  trail: PageTrail;
  structureRevisionId?: string;
  resume?: { cursor: string; examined: number; windows: number };
};
export type BodyRow = {
  documentId: string;
  revisionId: string;
  title: string;
  before: string;
  text: string;
  after: string;
};
export type BodyRead =
  | { state: 'ready'; rows: BodyRow[]; examined: number; next: string | null; structureRevisionId: string }
  | { state: 'changed' | 'unavailable' | 'denied' | 'signed-out' | 'retired' };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function validBodyQuery(value: string) {
  return !!value.trim() && value.length <= 256 && !/[\p{Cc}\p{Cs}]/u.test(value);
}

export function admitBodyPage(status: number, value: unknown, notebookId: string, request: BodyRequest): BodyRead {
  if (status === 401 || status === 403 || status === 404) return { state: 'denied' };
  if (status === 409 || (status === 400 && request.cursor !== null)) return { state: 'changed' };
  const failed = { state: 'unavailable' } as const;
  if (status !== 200 || !record(value) || value.notebookId !== notebookId || !validBodyQuery(request.q)) return failed;
  const { structureRevisionId, examined, items, next } = value;
  if (
    !isKnowledgeId(structureRevisionId) ||
    typeof examined !== 'number' ||
    !Number.isInteger(examined) ||
    examined < 0 ||
    examined > 64 ||
    !Array.isArray(items) ||
    items.length > Math.min(12, examined) ||
    !(
      next === null ||
      (examined && typeof next === 'string' && next.length && next.length <= 4096 && next !== request.cursor)
    )
  )
    return failed;
  const rows: BodyRow[] = [];
  const exact = new RegExp('^' + request.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'iu');
  for (const item of items) {
    if (!record(item)) return failed;
    const { documentId, revisionId, title, before, text, after } = item;
    if (
      !isKnowledgeId(documentId) ||
      !isKnowledgeId(revisionId) ||
      typeof title !== 'string' ||
      title.length > 512 ||
      !title.trim() ||
      title.includes('\0') ||
      typeof before !== 'string' ||
      before.length > 49 ||
      typeof after !== 'string' ||
      after.length > 61 ||
      typeof text !== 'string' ||
      text.length > 256 ||
      !exact.test(text) ||
      rows.some((row) => row.documentId === documentId)
    )
      return failed;
    rows.push({ documentId, revisionId, title, before, text, after });
  }
  return { state: 'ready', structureRevisionId, rows, examined, next };
}
