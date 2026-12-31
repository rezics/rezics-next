import { BOOK_REVIEW_QUESTION_ID } from '@rezics/composition';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { PersonalAnswer, RatingQuestion } from '../index.ts';
import { resourceId } from './community-common.ts';
import { invalid } from './library-requests.ts';
import { AgentError, closed } from './runtime.ts';

export const state = t.Enum(['active', 'retired'] as const);
export const revision = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const lifecycle = t.Object({ state, revision }, closed);
export const label = t.String({ minLength: 1, maxLength: 200, pattern: '\\S' });
export const meaning = t.String({ minLength: 1, maxLength: 2000, pattern: '\\S' });
export const prefix = t.Optional(t.String({ maxLength: 64 }));
export const grain = t.Enum(['work', 'release', 'episode', 'character'] as const);
export const pair = { questionId: resourceId, targetId: resourceId };
export const standardScale = t.Object({ min: t.Literal(0), max: t.Literal(20), displayStep: t.Literal(1) }, closed);
export const standardQuestion = t.Object(
  { id: t.Literal(BOOK_REVIEW_QUESTION_ID), revision, label, grain: t.Literal('work'), scale: standardScale },
  closed,
);
const scale = t.Object(
  {
    min: t.Integer({ minimum: 0, maximum: 4096 }),
    max: t.Integer({ minimum: 0, maximum: 4096 }),
    displayStep: t.Integer({ minimum: 1, maximum: 4096 }),
  },
  closed,
);
const shared = { id: resourceId, revision, label, grain, scale };
const question = t.Union([
  t.Object(shared, closed),
  t.Object(
    { ...shared, realmId: resourceId, meaning, canonicalLabel: label, labelRevision: revision, lifecycle },
    closed,
  ),
]);

export function unexpected(): never {
  throw new AgentError('The rating response does not match the selection. Read the original selection again.', {
    code: 'invalid_response',
    next: 'review_state',
  });
}

export function checkPrefix(value = '') {
  if (value.includes('\0') || !value.isWellFormed() || [...value.normalize('NFKC')].length > 64)
    invalid('Use a literal prefix of up to 64 characters before and after normalization.');
}

export function checkQuestion(row: RatingQuestion, questionId: string): RatingQuestion {
  if (!Value.Check(question, row) || row.id !== questionId) unexpected();
  const { min, max, displayStep } = row.scale;
  if (
    max < min ||
    (max - min) % displayStep !== 0 ||
    (questionId === BOOK_REVIEW_QUESTION_ID && !Value.Check(standardQuestion, row))
  )
    unexpected();
  return row;
}

// Preserve the original vote key separately. A merged summary names only the current destination.
export const subjectIdentity = t.Object(
  {
    id: resourceId,
    type: t.String({ minLength: 1, maxLength: 1024 }),
    label: t.Union([
      t.Null(),
      t.Object({ value: t.String({ maxLength: 4096 }), language: t.String({ maxLength: 128 }) }, closed),
    ]),
  },
  closed,
);
export function subjectIdentityOf({ id, type, label }: Pick<PersonalAnswer['subject'], 'id' | 'type' | 'label'>) {
  const subject = { id, type, label };
  if (!Value.Check(subjectIdentity, subject)) unexpected();
  return subject;
}

export function checkWindow<T>(items: T[], next: string | null, key: (item: T) => string, cursor?: string, limit = 20) {
  if (
    !Array.isArray(items) ||
    items.length > limit ||
    new Set(items.map(key)).size !== items.length ||
    (next !== null &&
      (typeof next !== 'string' ||
        !next ||
        next.length > 4096 ||
        next === cursor ||
        /[\u0000-\u001f\u007f]/u.test(next)))
  )
    unexpected();
}

export function concealed(error: unknown) {
  return (
    error instanceof AgentError &&
    error.cause?.kind === 'problem' &&
    error.cause.status === 404 &&
    error.cause.problem.code === 'not_found'
  );
}
