import { documentTextWithoutSpoilers } from '@rezics/document';
import type { MemoIntent, MemoSummary } from './memo';
import type { MemoOperations } from './memo-workspace';
import { readWithin } from '../kernel/read-deadline';

export const batchLimit = 20;
export type BatchRow = {
  memo: MemoSummary;
  replace?: string;
  state?: 'saved' | 'conflict' | 'missing' | 'rejected' | 'failed' | 'fresh' | 'uncertain';
  retry?: MemoIntent;
};

export function tagChange(tags: string[], from: string, to: string) {
  const index = (label: string) => tags.findIndex((tag) => tag.toLowerCase() === label.toLowerCase());
  const source = index(from);
  const target = index(to);
  if (from && source < 0) return { skip: 'absent' } as const;
  if (!from) {
    if (target >= 0) return { skip: 'duplicate' } as const;
    if (tags.length >= 12) return { skip: 'full' } as const;
    return { tags: [...tags, to] };
  }
  if (tags[source] === to) return { skip: 'duplicate' } as const;
  // Keep the existing destination spelling and position when both labels occur.
  const merge = target >= 0 && target !== source;
  return { tags: merge ? tags.filter((_, i) => i !== source) : tags.map((tag, i) => (i === source ? to : tag)), merge };
}

/** A lost response stays unresolved even when a later attempt is refused. */
export async function writeTags(
  operations: MemoOperations,
  row: BatchRow,
  tags: string[],
  current: () => boolean,
): Promise<BatchRow> {
  const { memo, retry } = row;
  let intent = retry;
  if (!intent) {
    const prepared = await operations.prepare();
    if (prepared.state !== 'ready' || !current()) return { ...row, state: 'failed' };
    intent = {
      binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() },
      change: { kind: 'revise', memoId: memo.memoId, expectedVersionId: memo.versionId, tags },
    };
  }
  const result = await operations.write(intent);
  if (result.state === 'acknowledged')
    return { memo, state: 'saved', ...(row.replace ? { replace: row.replace } : {}) };
  if (retry || result.state === 'uncertain') return { ...row, state: 'uncertain', retry: intent };
  if (result.state === 'conflict' || result.state === 'missing' || result.state === 'rejected')
    return { ...row, state: result.state };
  return { ...row, state: 'failed' };
}

/** Only the user can adopt a newer head. Keep the short summary, never the body. */
export async function reviewCurrent(operations: MemoOperations, row: BatchRow): Promise<BatchRow> {
  const result = await readWithin(
    (signal) => operations.read({ kind: 'read', memoId: row.memo.memoId, resolveLinks: false }, signal),
    undefined,
    15_000,
  ).catch(() => ({ state: 'unavailable' as const }));
  if (result.state !== 'detail') return { ...row, state: result.state === 'missing' ? 'missing' : 'failed' };
  const { body, links: _, ...head } = result.detail;
  const excerpt = Array.from(documentTextWithoutSpoilers(body).slice(0, 320)).slice(0, 160).join('');
  return { state: 'fresh', memo: { ...head, excerpt, deletedAt: null, restoreUntil: null } };
}
