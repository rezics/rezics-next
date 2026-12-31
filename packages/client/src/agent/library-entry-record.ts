import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { Kernel } from '../index.ts';
import { revision, unexpected } from './library-requests.ts';
import { AgentError, id, result, type AgentContext } from './runtime.ts';
import { reviewHash } from './subject-review.ts';

export type Entries = Kernel['~Routes']['v1']['libraryEntries'];
export type Entry = Entries[':subjectId']['get']['response'][200]['libraryEntry'];
export const audience = t.Enum(['private', 'public']);
export const incarnationId = t.Union([id, t.Null()]);
export const priority = t.Integer({ minimum: 1, maximum: 100 });
export const view = t.Optional(t.Enum(['BASIC', 'FULL']));

export function changed(): never {
  throw new AgentError('The selected entry or revision changed. Read the exact Subject and review again.', {
    code: 'review_required',
    next: 'review_state',
  });
}

// Generate the key before approval. A different account, address, change or key needs a fresh review.
export function reviewed<T extends object>(context: AgentContext, operation: string, review: T) {
  const key = crypto.randomUUID();
  return { key, review, reviewSha256: reviewHash(context, operation, { key, review }) };
}

export function validEntry(value: Entry, subjectId: string) {
  return (
    value?.subjectId === subjectId &&
    Value.Check(id, subjectId) &&
    (value.incarnationId === undefined || Value.Check(incarnationId, value.incarnationId)) &&
    Value.Check(revision, value.revision) &&
    Value.Check(audience, value.audience) &&
    typeof value.state === 'string' &&
    value.state.length > 0 &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string'
  );
}

export function entrySubject(subjectId: string, subject: Entry['subject']) {
  if (!subject) return null;
  if (subject.id !== subjectId) unexpected();
  const { label } = subject;
  return {
    id: subject.id,
    type: subject.type,
    label: label && typeof label === 'object' ? { value: label.value, language: label.language } : label,
  };
}

// Viewer facts, list filters and embedded resources never supply the status or its write guard.
export function entryRecord(row: Entry) {
  if (!validEntry(row, row?.subjectId)) unexpected();
  const { subjectId, incarnationId, revision, state, audience, createdAt, updatedAt, subject } = row;
  return {
    subjectId,
    ...(incarnationId !== undefined && { incarnationId }),
    revision,
    state,
    audience,
    createdAt,
    updatedAt,
    ...(subject !== undefined && { subject: entrySubject(subjectId, subject) }),
  };
}

export async function readEntry(context: AgentContext, subjectId: string, view: 'BASIC' | 'FULL' = 'BASIC') {
  const { libraryEntry } = result(await context.kernel().libraryEntries({ subjectId }).get({ query: { view } }));
  // A point read may resolve a redirect if the selected slot is empty. Never edit its successor.
  if (libraryEntry?.subjectId !== subjectId) changed();
  return entryRecord(libraryEntry);
}
