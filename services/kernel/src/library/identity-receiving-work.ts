import type { Pool } from 'pg';
import { NativeCollectionWork } from './collection-native-work.ts';
import type { WorkAllowance } from './contract/work-dimensions.ts';
import { bindLibraryIdentityDeadline, bounded, withLibraryIdentityWork } from './identity-native-planner-work.ts';

export {
  allowance as remainingLibraryWork,
  bounded as readWithBoundLibraryWork,
  deadlineOf,
  libraryIdentityFootprint,
} from './identity-native-planner-work.ts';

/** Pending Source reads use independent allowances. The prepaid binding stays with Library. */
export function createPendingLibraryWork(allowance: WorkAllowance, deadline: number): NativeCollectionWork {
  return bindLibraryIdentityDeadline(new NativeCollectionWork(allowance, deadline), deadline);
}

/** Bind this pool before instrumenting the read, including checkout and cleanup. */
export function withPendingLibrarySourceRead<T>(
  pool: Pool,
  work: NativeCollectionWork,
  body: () => Promise<T>,
): Promise<T> {
  return withLibraryIdentityWork(pool, work, () => bounded(work, body));
}
