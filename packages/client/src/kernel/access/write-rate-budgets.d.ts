import { RATE_LIMIT_FAMILIES as families } from '../http/route-metadata.ts';
export declare const principalClasses: readonly ['anonymous', 'new-account', 'member', 'trusted', 'service'];
export type PrincipalClass = (typeof principalClasses)[number];
export { families };
export type RateLimitFamily = (typeof families)[number];
export interface Budget {
    maximum: number;
    seconds: number;
}
export type Budgets = Record<PrincipalClass, Record<RateLimitFamily, Budget>>;
/** Versioned write policy. Safety intake has independent counters. */
export declare const RATE_LIMIT_V1: Budgets;
/** Apply strict partial startup overrides while keeping each result independent. */
export declare function rateLimitBudgets(json?: string): Budgets;
