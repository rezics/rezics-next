import { isDeepStrictEqual } from 'node:util';
import type { OperationalTransaction } from '../command/operational.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { IdentityScopeObservation } from '../semantic/identity-scope-closure.ts';
import type { CollectionSourceObservation } from './collection-source.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import type { NativeSourceIdentity, NativeSourceCustody } from './native-source-custody.ts';
import { readAdmittedCollectionKindDefinition } from './collection-kind-definition.ts';
import {
  admitCollectionKindPreparationStep,
  currentInvocation,
  retainedCollectionKindInput,
  type CollectionKindPreparationLocator,
} from './collection-kind-native-admission.ts';

export { collectionKindInputAdmissionWork } from './collection-kind-input-bounds.ts';
export { bindCollectionKindPreparationStep } from './collection-kind-native-admission.ts';
export { currentCollectionKindInputAdmission } from './collection-kind-admission.ts';
export { admitCollectionKindPreparationStep, type CollectionKindPreparationLocator };

export type CollectionKindWorkDefinition = Readonly<{
  releaseDigest: string;
  audience: string;
  sourceIdentity: NativeSourceIdentity;
  observation: CollectionSourceObservation;
  identityObservation: IdentityScopeObservation;
  repairReceipt: IdentityNativeReceipt;
  custody: NativeSourceCustody;
}>;

/** Reread the original Source, then hold its real committed identity receipt through this home. */
export async function readCollectionKindWorkDefinition(
  tx: OperationalTransaction,
  locator: CollectionKindPreparationLocator,
  work: NativeCollectionWork,
): Promise<CollectionKindWorkDefinition | null> {
  const invocation = currentInvocation(tx, locator, work);
  if (!invocation || !(await admitCollectionKindPreparationStep(tx, locator, work))) return null;
  const admitted = retainedCollectionKindInput(work);
  if (
    !admitted ||
    admitted.tx !== tx ||
    admitted.locator.route !== locator.route ||
    admitted.locator.ownerAccountId !== locator.ownerAccountId ||
    admitted.locator.collectionId !== locator.collectionId ||
    admitted.locator.preparationId !== locator.preparationId ||
    !isDeepStrictEqual(admitted.custody.identity, admitted.sourceIdentity)
  )
    return null;
  return readAdmittedCollectionKindDefinition(tx, locator, work);
}
