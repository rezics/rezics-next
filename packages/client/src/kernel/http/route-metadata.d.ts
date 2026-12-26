import { defineRateLimit, type OperationRateLimit } from '@rezics/operations';
export type RateLimitFamily = OperationRateLimit['family'];
export type RateLimitDeclaration = OperationRateLimit;
export { defineRateLimit };
export { customMethod, customMethodPath } from './custom-method.ts';
export { RATE_LIMIT_FAMILIES } from '@rezics/operations';
export type { createApp } from './app.ts';
/** The mounted method and explicit operation semantics determine the default. Access scopes do not. */
export declare function isReadOnlyOperation(method: string, detail?: Record<string, unknown>): boolean;
/**
 * Resolves cost after native body validation, before any spend or command effects.
 * The result is the full request cost: charge a bulk once, without adding an ordinary write unit.
 * The declaration comes exclusively from registered route hooks, never request JSON or headers.
 * This helper neither charges a budget nor proves that a request was charged.
 */
export declare function rateLimitUnits(declaration: RateLimitDeclaration, validatedBody: unknown): number;
