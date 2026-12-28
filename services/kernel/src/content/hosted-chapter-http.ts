import { t } from 'elysia';
import { choiceLimits } from '@rezics/narrata';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { memoizedValue } from '../memoized.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit } from '../http/route-metadata.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { contentRequestId } from './adapters/bind.ts';
import {
  ContentNotFoundError as CommandNotFoundError,
  ContentForbiddenError,
  RevisionPreconditionError,
} from './command-errors.ts';
import { ContentNotFoundError } from './read-errors.ts';
import {
  InvalidHostedStructureError,
  InvalidHostedCursorError,
  HostedOwnerInventoryUnavailableError,
} from './hosted-chapters-model.ts';
import { HostedIdSchema, HostedLanguageKeySchema } from './hosted-chapters-schemas.ts';
import { InvalidGamebookError } from './hosted-gamebook.ts';

export function gamebookFailure() {
  return memoizedValue(gamebookFailure, () =>
    problemSchema('invalid_request', {
      gamebook: t.Optional(
        t.Object(
          {
            reason: t.Union([
              t.Literal('missing_entry'),
              t.Literal('empty_entry'),
              t.Literal('invalid_choice'),
              t.Literal('missing_destination'),
              t.Literal('translation_mismatch'),
            ]),
            occurrenceId: HostedIdSchema,
            destinationId: t.Optional(HostedIdSchema),
            markerId: t.Optional(t.String({ minLength: 1, maxLength: 256 })),
            choicePointId: t.Optional(t.String({ pattern: '^choice-point:[0-9a-f]{32}$' })),
            optionId: t.Optional(t.String({ pattern: '^option:[0-9a-f]{32}$' })),
            variantId: t.Optional(t.String({ pattern: '^variant:[0-9a-f]{32}$' })),
            alternativeId: t.Optional(t.String({ pattern: '^alternative:[0-9a-f]{32}$' })),
            ruleGroup: t.Optional(
              t.Union([t.Literal('visibleIf'), t.Literal('enabledIf'), t.Literal('effects'), t.Literal('when')]),
            ),
            ruleRow: t.Optional(t.Integer({ minimum: 0, maximum: choiceLimits.rules - 1 })),
            rulePart: t.Optional(t.Union([t.Literal('key'), t.Literal('op'), t.Literal('value')])),
            language: t.Optional(HostedLanguageKeySchema),
          },
          { additionalProperties: false },
        ),
      ),
    }),
  );
}

export function rethrowInvalidGamebook(error: unknown) {
  if (error instanceof InvalidGamebookError)
    throw new ProblemError('invalid_request', {
      effectStatus: 'not_applied',
      extensions: { gamebook: error.problem },
    });
}

export function params() {
  return memoizedValue(params, () => t.Object({ id: HostedIdSchema }, { additionalProperties: false }));
}
export function occurrenceParams() {
  return memoizedValue(occurrenceParams, () =>
    t.Object({ id: HostedIdSchema, occurrenceId: HostedIdSchema }, { additionalProperties: false }),
  );
}
export function ownerParams() {
  return memoizedValue(ownerParams, () => t.Object({ accountId: HostedIdSchema }, { additionalProperties: false }));
}
export function ownerReadParams() {
  return memoizedValue(ownerReadParams, () =>
    t.Object({ accountId: HostedIdSchema, id: HostedIdSchema }, { additionalProperties: false }),
  );
}
export function createHostedHeaders() {
  return {
    headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
    responseHeaders: { [SESSION_HEADER]: t.String(), 'cache-control': t.String() },
  };
}

export function hostedHeaders() {
  return memoizedValue(hostedHeaders, createHostedHeaders);
}

export function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    412: problemSchema('precondition_failed'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  }));
}
const readSecurity: Record<string, string[]>[] = [{}, { bearerAuth: [] }];
export const readDetail = {
  'x-exposure': 'public',
  'x-resource-types': ['content.post'],
  'x-action': 'post:read',
  'x-alternate-resource-actions': { 'content.manuscript': 'manuscript:read' },
  security: readSecurity,
};
export const ownerDetail = { 'x-exposure': 'public', 'x-action': 'account:read', security: [{ bearerAuth: [] }] };
const postAuthorDetail = {
  'x-exposure': 'public',
  'x-resource-types': ['content.post'],
  'x-action': 'post:revise',
  security: [{ bearerAuth: [] }],
};
export const authorDetail = {
  ...postAuthorDetail,
  'x-alternate-resource-actions': { 'content.manuscript': 'manuscript:revise' },
};
export function createDetail() {
  return memoizedValue(createDetail, () => ({
    ...postAuthorDetail,
    'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
  }));
}
export function writeDetail() {
  return memoizedValue(writeDetail, () => ({
    ...authorDetail,
    'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
  }));
}

export async function operation<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof CommandNotFoundError)
      throw new ProblemError('not_found');
    if (error instanceof ContentForbiddenError || error instanceof GrantDeniedError)
      throw new ProblemError('forbidden');
    if (error instanceof RevisionPreconditionError) throw new ProblemError('precondition_failed');
    if (error instanceof InvalidHostedCursorError) throw new ProblemError('invalid_cursor');
    rethrowInvalidGamebook(error);
    if (error instanceof InvalidHostedStructureError) throw new ProblemError('invalid_request');
    if (error instanceof HostedOwnerInventoryUnavailableError)
      throw new ProblemError('dependency_unavailable', { detail: error.message });
    throw error;
  }
}
export function commandContext(request: Request, deadline: number) {
  return {
    deadline,
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    requestId: contentRequestId(),
  };
}
