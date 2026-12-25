import {
  isCollectionTarget,
  sameResource,
  type CollectionTarget,
  type ResourceSummary,
} from '@rezics/operations/resource';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';

export const RESOURCE_PAGE_LIMIT = 100;

/** The viewer always determines disclosure. Only a private owner view may request Post attribution. */
export type ResourceReader = (
  actor: Actor,
  targets: readonly CollectionTarget[],
  deadline: number,
  mode?: 'owner' | 'public',
) => Promise<readonly (ResourceSummary | null)[]>;

type ResourceOwners = Readonly<{
  discussions: ResourceReader;
  conversations: ResourceReader;
  pages: ResourceReader;
}>;

const key = ({ family, id }: CollectionTarget) => family + '/' + id;

/** Charge the raw page before deduplication. A withheld target occupies its original slot. */
export function createResourceReader(owners: ResourceOwners): ResourceReader {
  return async (actor, targets, deadline, mode = 'public') => {
    if (targets.length > RESOURCE_PAGE_LIMIT) throw new RangeError('At most 100 resource references per page');
    const unique = new Map<string, CollectionTarget>();
    const keys = targets.map((target) => {
      if (!isCollectionTarget(target)) return null;
      const identity = key(target);
      unique.set(identity, { family: target.family, id: target.id });
      return identity;
    });

    // Only discussions share parent resolution. Page summaries accept homogeneous native families
    // so two families using the same UUID can never alias in an owner's id-keyed map.
    const groups = Map.groupBy(unique.values(), ({ family }) => (family === 'post' ? 'thread' : family));
    const byKey = new Map<string, ResourceSummary>();
    for (const [family, group] of groups) {
      const read =
        family === 'thread' ? owners.discussions : family === 'conversation' ? owners.conversations : owners.pages;
      const rows = await read(actor, group, deadline, mode);
      if (rows.length !== group.length) throw new ProblemError('dependency_unavailable');
      for (const [index, target] of group.entries()) {
        const row = rows[index];
        if (row === null) continue;
        if (!row || !sameResource(row, target)) throw new ProblemError('dependency_unavailable');
        byKey.set(key(target), row);
      }
    }
    return keys.map((identity) => (identity === null ? null : (byKey.get(identity) ?? null)));
  };
}
