import { type CollectionTarget, type ResourceSummary } from '@rezics/operations/resource';
import type { Actor } from '../request/access.ts';
export declare const RESOURCE_PAGE_LIMIT = 100;
/** The viewer always determines disclosure. Only a private owner view may request Post attribution. */
export type ResourceReader = (actor: Actor, targets: readonly CollectionTarget[], deadline: number, mode?: 'owner' | 'public') => Promise<readonly (ResourceSummary | null)[]>;
type ResourceOwners = Readonly<{
    discussions: ResourceReader;
    conversations: ResourceReader;
    pages: ResourceReader;
}>;
/** Charge the raw page before deduplication. A withheld target occupies its original slot. */
export declare function createResourceReader(owners: ResourceOwners): ResourceReader;
export {};
