export { systemCommunityAmbient, type CommunityAmbient } from './ambient.ts';
export { createCommunityDeclaration, type CommunityDeclaration } from './declaration.ts';
/** Community-owned Realm discovery producer entry. Source readiness and incarnation remain native. */
export { readRealmDiscoverySummaries, realmDiscoverySource } from './realm-discovery.ts';
export type {
  IndexedRealm,
  RealmDiscoveryDependencies,
  RealmDiscoveryKey,
  RealmDiscoverySnapshot,
  RealmDiscoverySource,
  RealmDiscoverySummary,
  RealmDiscoveryTupleWitness,
  RealmDiscoveryTupleWitnessInput,
  RealmDiscoveryTupleSource,
} from './realm-discovery.ts';
export {
  companionRealmDependencyReader,
  type RealmDiscoveryDependencyReadiness,
} from './realm-discovery-dependencies.ts';
export type { RealmEntryPage, RealmEntryPresentation } from './realm-discovery-entry-contract.ts';

/** Native transaction-bound claim custody consumed by Access composition. */
export {
  applyRealmClaimApproval,
  lockRealmClaimApprovalSource,
  type LockedRealmClaimApproval,
  type RealmClaimApprovalResult,
} from './realm-claim-approval.ts';

export { readPublication } from './publication.ts';
export { resolveRealmAddress } from './realm-address.ts';
