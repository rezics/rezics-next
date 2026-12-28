import { isDeepStrictEqual } from 'node:util';
import type { OperationalTransaction } from '../command/operational.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import {
  currentInvocation,
  retainedCollectionKindInput,
  type CollectionKindPreparationLocator,
} from './collection-kind-native-admission.ts';

export type { CollectionKindPreparationLocator };

/** Retained pre-Type owner operands only; no repair receipt or disclosure closure. */
export function currentCollectionKindInputAdmission(
  tx: OperationalTransaction,
  locator: CollectionKindPreparationLocator,
  work: NativeCollectionWork,
) {
  const invocation = currentInvocation(tx, locator, work);
  const held = retainedCollectionKindInput(work);
  return invocation && held?.tx === tx && Date.now() < held.expiresAt && isDeepStrictEqual(held.locator, locator)
    ? Object.freeze({ ...held, pool: invocation.pool, deadline: invocation.deadline })
    : undefined;
}
