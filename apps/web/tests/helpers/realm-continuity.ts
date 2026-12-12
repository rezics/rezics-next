import type { RealmClaimSnapshot } from '../../src/community/realm-claim';

export const catalogueContext = '0192f3a0-6c1e-7b2a-9d4e-000000000092';

export function realmContinuity(realmId: string, contextId: string | null): RealmClaimSnapshot {
  return {
    realmId,
    contextId,
    headRevisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000093',
    ownershipState: 'owned',
    orphanedAt: null,
    claimEligibleAt: null,
    governanceReadOnly: false,
  };
}
