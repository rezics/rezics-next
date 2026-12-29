import type { ContextDirectoryEntry } from '../../kernel/context-directory';

export type ContextChoiceFailure = { kind: 'denied' | 'unavailable' | 'invalid'; field?: 'query' | 'cursor' };
export type ContextChoices = { contexts: ContextDirectoryEntry[]; next: string | null };
export type ContextChoiceRead = { context: ContextDirectoryEntry } | ContextChoiceFailure;

export const contextChoiceId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function contextChoiceInput(input: { query: string; cursor?: string }): ContextChoiceFailure | null {
  if (typeof input.query !== 'string' || input.query.length > 256) return { kind: 'invalid', field: 'query' };
  if (input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 4096))
    return { kind: 'invalid', field: 'cursor' };
  return null;
}
