import {
  collectionTargetIdentity,
  isCollectionTarget,
  resourceKey,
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

/** Charge the raw page before deduplication. A withheld target occupies its original slot. */
export function createResourceReader(owners: ResourceOwners): ResourceReader {
  return async (actor, targets, deadline, mode = 'public') => {
    if (targets.length > RESOURCE_PAGE_LIMIT) throw new RangeError('At most 100 resource references per page');
    const unique = new Map<string, CollectionTarget>();
    const keys = targets.map((target) => {
      if (!isCollectionTarget(target)) return null;
      const identity = resourceKey(target);
      unique.set(identity, collectionTargetIdentity(target));
      return identity;
    });

    const groups = Map.groupBy(unique.values(), ({ family }): keyof ResourceOwners =>
      family === 'post' || family === 'thread' ? 'discussions' : family === 'conversation' ? 'conversations' : 'pages',
    );
    const byKey = new Map<string, ResourceSummary>();
    for (const [owner, group] of groups) {
      const rows = await owners[owner](actor, group, deadline, mode);
      if (rows.length !== group.length) throw new ProblemError('dependency_unavailable');
      for (const [index, target] of group.entries()) {
        const row = rows[index];
        if (row === null) continue;
        if (!row || !sameResource(row, target)) throw new ProblemError('dependency_unavailable');
        byKey.set(resourceKey(target), row);
      }
    }
    return keys.map((identity) => (identity === null ? null : (byKey.get(identity) ?? null)));
  };
}
