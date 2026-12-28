import type { KernelClient } from '@rezics/client';

export type NativeRealm = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['realms']>['get']>>['data']>['realm'];
export type RealmClaimSnapshot = Pick<
  NativeRealm,
  | 'realmId'
  | 'contextId'
  | 'headRevisionId'
  | 'ownershipState'
  | 'orphanedAt'
  | 'claimEligibleAt'
  | 'governanceReadOnly'
>;
export type RealmClaimInput = { realmId: string; idempotencyKey: string };

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validateRealmClaimRead(input: { realmId: string }) {
  if (typeof input?.realmId !== 'string' || !uuid.test(input.realmId)) throw new Error('Invalid Realm claim read');
  return { realmId: input.realmId.toLowerCase() };
}
export function validateRealmClaimInput(input: RealmClaimInput): RealmClaimInput {
  if (typeof input?.idempotencyKey !== 'string' || !uuid.test(input.idempotencyKey))
    throw new Error('Invalid Realm claim request');
  return { ...validateRealmClaimRead(input), idempotencyKey: input.idempotencyKey };
}
