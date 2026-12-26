export { customMethod } from './custom-method.ts';
export { defineRateLimit, type RateLimitDeclaration } from './rate-limit.ts';
export type { createApp } from './app.ts';

/** The mounted method and explicit operation semantics determine the default. Access scopes do not. */
export function isReadOnlyOperation(method: string, detail?: Record<string, unknown>): boolean {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) || detail?.['x-read-only'] === true;
}
