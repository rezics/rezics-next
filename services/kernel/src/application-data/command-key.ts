import { t } from 'elysia';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import { ProblemError } from '../http/problem-error.ts';

export function commandHeaders() {
  return t.Object({
    [IDEMPOTENCY_HEADER]: t.String({
      minLength: 3,
      maxLength: 1024,
      description: 'Use a UUID with 8-4-4-4-12 hexadecimal digits.',
    }),
  });
}

export function commandKey(header: string) {
  const key = idempotencyKeyOf(header);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(key)) throw new ProblemError('invalid_request');
  return key;
}
