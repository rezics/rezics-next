import { type CollectionTarget, type ResourceSummary } from '@rezics/operations/resource';
import type { Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import type { SubjectAnchorDependencies } from './subject-anchor.ts';
export type MemberDependencies = SubjectAnchorDependencies & {
    readResources?: ResourceReader;
};
export { memberTarget } from '@rezics/operations/resource';
export { sameResource as sameMemberTarget } from '@rezics/operations/resource';
/** Resolve one page by native identity. Repeated occurrences keep their original positions and captions. */
export declare function memberResources(deps: Pick<MemberDependencies, 'readResources'>, viewer: Actor, targets: readonly CollectionTarget[], deadline: number, mode?: 'owner' | 'public'): Promise<readonly (ResourceSummary | null)[]>;
/** Subject admission uses the original key even when its current presentation follows a redirect. */
export declare function readableMemberTargets(deps: MemberDependencies, viewer: Actor, targets: readonly CollectionTarget[], deadline: number): Promise<readonly boolean[]>;
