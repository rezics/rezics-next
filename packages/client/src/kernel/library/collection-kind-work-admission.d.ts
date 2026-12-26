import type { OperationalTransaction } from '../command/operational.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { IdentityScopeObservation } from '../semantic/identity-scope-types.ts';
import type { CollectionSourceObservation } from './collection-source.ts';
import { NativeCollectionWork } from './collection-native-work.ts';
import { type NativeSourceIdentity, type NativeSourceCustody } from './native-source-custody.ts';
export { collectionKindInputAdmissionWork } from './collection-kind-input-bounds.ts';
export type CollectionKindPreparationLocator = Readonly<{
    route: number;
    ownerAccountId: string;
    collectionId: string;
    preparationId: string;
}>;
export type CollectionKindWorkDefinition = Readonly<{
    releaseDigest: string;
    audience: string;
    sourceIdentity: NativeSourceIdentity;
    observation: CollectionSourceObservation;
    identityObservation: IdentityScopeObservation;
    repairReceipt: IdentityNativeReceipt;
    custody: NativeSourceCustody;
}>;
/** Bind one native frame to one live Core transaction and one immutable episode. */
export declare function bindCollectionKindPreparationStep(tx: OperationalTransaction, locator: CollectionKindPreparationLocator, work: NativeCollectionWork): void;
/** Locks the exact current enrolled episode, committed Source scope and retained custody. */
export declare function admitCollectionKindPreparationStep(tx: OperationalTransaction, locator: CollectionKindPreparationLocator, work: NativeCollectionWork): Promise<boolean>;
/** Reread the original Source, then hold its real committed identity receipt through this home. */
export declare function readCollectionKindWorkDefinition(tx: OperationalTransaction, locator: CollectionKindPreparationLocator, work: NativeCollectionWork): Promise<CollectionKindWorkDefinition | null>;
/** Retained pre-Type owner operands only; no repair receipt or disclosure closure. */
export declare function currentCollectionKindInputAdmission(tx: OperationalTransaction, locator: CollectionKindPreparationLocator, work: NativeCollectionWork): Readonly<{
    tx: OperationalTransaction;
    locator: CollectionKindPreparationLocator;
    originId: string;
    referenceId: string;
    committed: boolean;
    releaseDigest: string;
    audience: string;
    expiresAt: number;
    sourceFence: string;
    identityObservation: IdentityScopeObservation;
    sourceIdentity: NativeSourceIdentity;
    custody: NativeSourceCustody;
    pool: import("pg").Pool;
    deadline: number;
}> | undefined;
