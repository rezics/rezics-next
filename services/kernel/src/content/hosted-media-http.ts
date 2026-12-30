import { withHeaders } from '@elysia/openapi';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { Type as t, type TSchema } from 'typebox';
import type { HostedMediaAuthorityAction } from '../access/contract/index.ts';
import { AppliedCommandResponseError } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { memoizedValue } from '../memoized.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { strictContentSchema } from './schema-validation.ts';

type Action = HostedMediaAuthorityAction | 'account:read' | 'subject:read';

export const cacheControl = 'private, no-store';
export function authority(action: Action) {
  if (action === 'subject:read')
    return {
      'x-exposure': 'public',
      'x-resource-types': ['semantic.subject'],
      security: [{ bearerAuth: [] }, {}],
    };
  const security = [{ bearerAuth: [] }];
  // These reads span several roles. Only the selected record, queue or verified
  // handle tells the native operation which independent grants to check.
  if (action === 'account:read')
    return {
      'x-exposure': 'public',
      'x-account-authority': 'self',
      'x-authority-resource-types': ['access.account'],
      security,
    };
  return {
    'x-exposure': 'gate:' + action.replace(':', '_'),
    'x-authority-resource-types': ['semantic.context'],
    'x-authority-resource-id': GLOBAL_CONTEXT,
    security,
  };
}

// A bad private readback is a server failure. In particular, a successful
// command must not turn into a 400 suggesting the caller can issue a new key.
export function success<S extends TSchema>(schema: S, write: boolean) {
  const standard = memoizedValue(schema, () => strictContentSchema(schema)['~standard']);
  const reply = {
    '~standard': {
      ...standard,
      validate(value: unknown) {
        const result = standard.validate(value);
        if (!result.issues) return result;
        const failure = new ProblemError('internal_error');
        throw write ? new AppliedCommandResponseError(failure) : failure;
      },
    },
  };
  return withHeaders(reply, { 'cache-control': t.Literal(cacheControl) });
}

export function commandHeaders() {
  return t.Object(
    { [IDEMPOTENCY_HEADER]: t.String({ description: 'Quoted structured field string of 1 to 255 characters.' }) },
    { additionalProperties: true },
  );
}

export function hostedMediaFailures() {
  return memoizedValue(hostedMediaFailures, () => {
    const unavailable = [
      'overloaded',
      'dependency_unavailable',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ] as const;
    const read = {
      400: problemSchema('invalid_request', 'invalid_cursor'),
      401: problemSchema('authentication_required', 'invalid_credentials'),
      403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
      404: problemSchema('not_found'),
      409: problemSchema('conflict', 'stale_cursor', 'media_unavailable'),
      413: problemSchema('content_too_large'),
      500: problemSchema('internal_error'),
      503: problemSchema(...unavailable),
    };
    const write = {
      ...read,
      400: problemSchema('invalid_request'),
      409: problemSchema('conflict', 'media_unavailable'),
      410: problemSchema('command_result_erased'),
      412: problemSchema('precondition_failed'),
      422: problemSchema('idempotency_conflict', 'too_many_events'),
      429: problemSchema('rate_limited'),
      503: problemSchema(...unavailable, 'rate_limit_unavailable'),
    };
    return { read, write };
  });
}
