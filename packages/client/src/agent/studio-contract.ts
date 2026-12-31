import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { hostedIdPattern } from '../hosted-book.ts';
import { AgentError, closed, command, result } from './runtime.ts';

export const hostedId = t.String({ pattern: hostedIdPattern.source });
export const nullableId = t.Union([hostedId, t.Null()]);
export const title = t.String({ minLength: 1, maxLength: 256, pattern: '\\S' });
export const maxBytes = 2 * 1024 * 1024;
export const licence = t.String({ minLength: 1, maxLength: 128, pattern: '\\S' });
export const subjectIds = t.Array(hostedId, { maxItems: 128, uniqueItems: true });
export const privateTitle = t.Union([title, t.Literal('')]);
export const visibility = t.Union([t.Literal('draft'), t.Literal('published')]);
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
    throw new AgentError(
      'Studio could not verify this selection. Read the same resource again and check the version.',
      {
        code: 'selection_changed',
        next: 'review_state',
      },
    );
}

export function requireReceipt(matches: unknown): asserts matches {
  if (!matches)
    throw new AgentError('Uncertain Studio receipt. Retry only with the original key and unchanged arguments.', {
      code: 'invalid_receipt',
      next: 'reconcile',
      effect_status: 'unknown',
    });
}

const receipt = t.Object({ catalogueId: hostedId, revisionId: hostedId }, closed);

export function checkedChange(
  response: { status: number; data: { catalogueId: string; revisionId: string } | null },
  catalogueId: string,
  expectedRevisionId?: string,
) {
  const saved = result(response);
  requireReceipt(
    response.status === 200 &&
      Value.Check(receipt, saved) &&
      saved.catalogueId === catalogueId &&
      saved.revisionId !== expectedRevisionId &&
      sameRoute(catalogueId, saved.revisionId),
  );
  return saved;
}

export const etag = t.String({ pattern: '^"[\\x21\\x23-\\x7e]{1,2048}"$' });

export function checkedTag(headers?: HeadersInit) {
  const tag = new Headers(headers).get('etag');
  requireSelection(Value.Check(etag, tag));
  return tag;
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
