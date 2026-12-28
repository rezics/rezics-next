import type { KernelClient } from '@rezics/client';
import { record, uuid } from './follow-count-shape';

type TargetRead = NonNullable<Awaited<ReturnType<ReturnType<ReturnType<KernelClient['followCounts']>>['get']>>['data']>;
export type FollowCountTarget = Pick<TargetRead, 'targetType' | 'targetId'>;
export type FollowCountsSearch = Partial<FollowCountTarget> & { invalidContext?: true };

/** A single current resource query is context, never a grant or an account selector. */
export function followCountsSearch(input: unknown): FollowCountsSearch {
  if (!record(input) || Object.keys(input).some((key) => key !== 'targetType' && key !== 'targetId'))
    return { invalidContext: true };
  if (input.targetType === undefined && input.targetId === undefined) return {};
  if (
    typeof input.targetType !== 'string' ||
    !['subject', 'collection', 'realm'].includes(input.targetType) ||
    typeof input.targetId !== 'string' ||
    !uuid.test(input.targetId)
  )
    return { invalidContext: true };
  return { targetType: input.targetType as FollowCountTarget['targetType'], targetId: input.targetId };
}
