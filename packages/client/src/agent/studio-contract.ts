import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { hostedIdPattern } from '../hosted-book.ts';
import { AgentError, closed, command } from './runtime.ts';

export const hostedId = t.String({ pattern: hostedIdPattern.source });
export const nullableId = t.Union([hostedId, t.Null()]);
export const title = t.String({ minLength: 1, maxLength: 256, pattern: '\\S' });
export const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
export const documentAddress = { catalogueId: hostedId, documentId: hostedId };
export const target = t.Object({ ...documentAddress, revisionId: hostedId, sha256: digest }, closed);
const post = t.Object({ threadId: hostedId, postId: hostedId, revisionId: hostedId, sha256: digest }, closed);
export type DocumentTarget = Static<typeof target>;

export function sameRoute(home: string, ...ids: string[]) {
  return ids.every((id) => Value.Check(hostedId, id) && id.slice(24, 28) === home.slice(24, 28));
}

export function chapterFor(catalogueId: string, value: unknown) {
  return (
    (Value.Check(post, value) && sameRoute(value.threadId, value.postId, value.revisionId)) ||
    (Value.Check(target, value) &&
      value.catalogueId === catalogueId &&
      value.documentId !== catalogueId &&
      sameRoute(catalogueId, value.documentId, value.revisionId))
  );
}

export function requireSelection(matches: unknown): asserts matches {
  if (!matches)
    throw new AgentError('Studio could not verify this selection. Reopen the exact Book and check the versions.', {
      code: 'selection_changed',
      next: 'review_state',
    });
}

export function requireReceipt(matches: unknown): asserts matches {
  if (!matches)
    throw new AgentError('Uncertain Studio receipt. Retry only with the original key and unchanged arguments.', {
      code: 'invalid_receipt',
      next: 'reconcile',
      effect_status: 'unknown',
    });
}

export function conditional(key: string, etag: string) {
  return { headers: { ...command(key).headers, 'if-match': etag } };
}

const position = t.String({ minLength: 1, maxLength: 4096 });
export const cursor = t.Optional(position);
export const pageQuery = (cursor?: string) => ({ limit: '20', ...(cursor ? { cursor } : {}) });

export function checkedPage<T extends { items: unknown[]; nextCursor: string | null }>(page: T, cursor?: string): T {
  requireSelection(
    Array.isArray(page.items) &&
      page.items.length <= 20 &&
      (page.nextCursor === null || (Value.Check(position, page.nextCursor) && page.nextCursor !== cursor)),
  );
  return page;
}
