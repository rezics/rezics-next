import {
  isCatalogueTarget,
  sameResource,
  type CollectionTarget,
  type ResourceSummary,
} from '@rezics/operations/resource';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import { requireLibraryPresentation } from './domain-binding.ts';
import type { SubjectAnchorDependencies } from './subject-anchor.ts';

export type MemberDependencies = SubjectAnchorDependencies & { readResources?: ResourceReader };

export { memberTarget } from '@rezics/operations/resource';

export { sameResource as sameMemberTarget } from '@rezics/operations/resource';

/** Resolve one page by native identity. Repeated occurrences keep their original positions and captions. */
export async function memberResources(
  deps: Pick<MemberDependencies, 'readResources'>,
  viewer: Actor,
  targets: readonly CollectionTarget[],
  deadline: number,
  mode: 'owner' | 'public' = 'public',
): Promise<readonly (ResourceSummary | null)[]> {
  if (!targets.length) return [];
  if (!deps.readResources) throw new ProblemError('dependency_unavailable');
  const resources = await deps.readResources(viewer, targets, deadline, mode);
  if (
    resources.length !== targets.length ||
    resources.some((resource, index) => resource !== null && !sameResource(resource, targets[index]!))
  )
    throw new ProblemError('dependency_unavailable');
  return resources;
}

/** Subject admission uses the original key even when its current presentation follows a redirect. */
export async function readableMemberTargets(
  deps: MemberDependencies,
  viewer: Actor,
  targets: readonly CollectionTarget[],
  deadline: number,
): Promise<readonly boolean[]> {
  const subjectIds = [...new Set(targets.flatMap((target) => (isCatalogueTarget(target) ? [target.id] : [])))];
  const others = targets.filter((target) => !isCatalogueTarget(target));
  const resources = await memberResources(deps, viewer, others, deadline);
  const subjects = new Set(
    subjectIds.length
      ? await requireLibraryPresentation().identity.readable(
          { pool: deps.pool, access: deps.access, actor: viewer, context: { pool: deps.pool, deadline } },
          subjectIds,
        )
      : [],
  );
  let index = 0;
  return targets.map((target) => (isCatalogueTarget(target) ? subjects.has(target.id) : !!resources[index++]));
}
