/** Structured header decoding shared by command route adapters. */
import { parseItem } from 'structured-headers';
import { ProblemError } from './problem-error.ts';
import { normalizeCommandKey, type CommandPrincipal } from '../command/key.ts';

/** OpenAPI parameter values are already serialized. Both double quotes belong on the wire. */
export const idempotencyParameter = {
  description:
    'Send a double-quoted Structured Field string of 1 to 255 printable ASCII characters. Escape double quotes and backslashes. Reuse the exact key and payload on retry.',
  example: '"720aea8c-1677-4727-bb63-73b86a94e55c"',
} as const;

export function idempotencyKeyOf(header: string | null | undefined, principal?: CommandPrincipal): string {
  if (typeof header !== 'string')
    throw new ProblemError('invalid_request', { detail: 'Idempotency-Key must be a structured field string.' });

  let value: unknown;
  try {
    [value] = parseItem(header);
  } catch {
    throw new ProblemError('invalid_request', { detail: 'Idempotency-Key must be a structured field string.' });
  }
  if (typeof value !== 'string' || value.length < 1 || value.length > 255)
    throw new ProblemError('invalid_request', { detail: 'Idempotency-Key must be a string of 1 to 255 characters.' });
  try {
    return principal ? normalizeCommandKey(principal, value) : value;
  } catch {
    throw new ProblemError('invalid_request', {
      detail: 'Anonymous commands require a client-generated UUIDv4 Idempotency-Key.',
    });
  }
}
