import type { CollectionMembership, CollectionTarget } from '@rezics/operations/resource';
import type { Actor } from '../request/access.ts';
import type { SubjectSummary } from '../semantic/summaries.ts';
import type { Fact } from '../search/hits.ts';
import { type CollectionListFactsDependencies } from './collection-list-facts.ts';
import { type MemberDependencies } from './member-target.ts';
type Occurrence = {
    id: string;
    addedAt: string | null;
    note: string | null;
} & ({
    targetFamily: string;
    targetId: string;
} | {
    target: CollectionTarget;
});
export type PresentedMember = CollectionMembership & {
    subject?: SubjectSummary;
    facts?: Record<string, Fact[]>;
};
/** An unavailable placement and its caption are only for the curator managing their own list. */
export declare function canManageUnavailable(viewer: Actor, curatorAccountId: string | null): boolean;
/** The raw prefix determines the cursor. Missing targets never shift an adjacent note to another occurrence. */
export declare function discloseOccurrences(deps: MemberDependencies, viewer: Actor, rows: readonly Occurrence[], deadline: number, manage?: boolean, full?: Pick<CollectionListFactsDependencies, 'routeKey'> & {
    languages?: readonly string[];
    revalidate: () => Promise<void>;
}): Promise<PresentedMember[]>;
export {};
