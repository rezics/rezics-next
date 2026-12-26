import { assertRateLimit, defineRateLimit, type OperationRateLimit } from '@rezics/operations';

export type RateLimitFamily = OperationRateLimit['family'];
export type RateLimitDeclaration = OperationRateLimit;
export { defineRateLimit };

export { customMethod, customMethodPath } from './custom-method.ts';
export { RATE_LIMIT_FAMILIES } from '@rezics/operations';
export type { createApp } from './app.ts';

/** The mounted method and explicit operation semantics determine the default. Access scopes do not. */
export function isReadOnlyOperation(method: string, detail?: Record<string, unknown>): boolean {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) || detail?.['x-read-only'] === true;
}

/**
 * Resolves cost after native body validation, before any spend or command effects.
 * The result is the full request cost: charge a bulk once, without adding an ordinary write unit.
 * The declaration comes exclusively from registered route hooks, never request JSON or headers.
 * This helper neither charges a budget nor proves that a request was charged.
 */
export function rateLimitUnits(declaration: RateLimitDeclaration, validatedBody: unknown): number {
  assertRateLimit(declaration);
  const { units } = declaration;
  if (units === 1) return 1;
  if (typeof validatedBody !== 'object' || validatedBody === null || Array.isArray(validatedBody))
    throw new TypeError('Commands rate limit requires a validated command body');
  const commands = (validatedBody as { commands?: unknown }).commands;
  if (!Array.isArray(commands)) throw new TypeError('Commands rate limit requires an array');
  const count = commands.length;
  if (!Number.isInteger(count) || count < 1 || count > 100)
    throw new RangeError('Commands rate limit requires 1 to 100 commands');
  return count;
}
