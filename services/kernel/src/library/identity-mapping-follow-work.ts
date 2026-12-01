import { withSingleCommandAttempt } from '../command/command.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import type { LiveLibrarySource } from './identity-epoch-participant.ts';

export async function withMappingFollowWork<T>(
  source: LiveLibrarySource,
  bound: WorkDimensions,
  body: () => Promise<T>,
  used?: (result: T) => WorkDimensions,
): Promise<T | null> {
  if (Object.entries(bound).some(([axis, cost]) => source.work.available(axis as keyof WorkDimensions) < cost))
    return null;
  const prepaid = source.work.reserve(bound);
  prepaid.dispatch();
  let charged = bound;
  try {
    const result = await withSingleCommandAttempt(body);
    if (used) charged = used(result);
    return result;
  } finally {
    prepaid.settle({ ...charged, nativeRows: bound.nativeRows });
  }
}
