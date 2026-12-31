import { Type as t } from 'typebox';
import { AgentError, result, type AgentContext } from './runtime.ts';

export const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096, pattern: '^[^\\x00-\\x1f\\x7f]+$' }));
export const revision = t.Integer({ minimum: 0, maximum: 2_147_483_647 });
// Content and Realm resource IDs are routed. Approval keys and local meeting IDs can also be UUIDv4.
export const resourceId = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
export const invalid = () => new AgentError('Invalid or incorrectly scoped community response.');

export function nextCursor(next: string | null, previous?: string, limit = 4096) {
  if (
    next !== null &&
    (typeof next !== 'string' ||
      !next ||
      next.length > limit ||
      /[\u0000-\u001f\u007f]/u.test(next) ||
      next === previous)
  )
    throw invalid();
  return next;
}

// When one tool has independent branches, a grant for one route must never admit another.
export function alternatives(access: 'read' | 'private' | 'draft', operations: readonly string[]) {
  return { access, operations, anyOf: operations };
}

export function requireOperations(context: AgentContext, ...operations: string[]) {
  if (!operations.every((operation) => context.allows(operation)))
    throw new AgentError('The selected operation is unavailable to this host.');
}

// The native thread watch and individual acknowledgement return no content.
export function requireNoContent(response: { status: number; data: unknown; error: unknown; response?: Response }) {
  if (response.status === 204 && response.response && !response.error) return;
  result(response);
  throw new AgentError('Unexpected receipt. Read current state before retrying.', {
    code: 'unexpected_receipt',
    next: 'reconcile',
  });
}
