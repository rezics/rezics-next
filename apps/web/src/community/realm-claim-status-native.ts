import type { KernelClient } from '@rezics/client';
import { MediaProblem } from '../media/kernel';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { realmClaimSnapshot, sameRealmClaimSource } from './realm-claim';
import {
  realmClaimStatusResponse,
  realmClaimWithdrawalReceipt,
  validateRealmClaimWithdrawal,
  validateRealmClaimStatusRead,
  type RealmClaimStatusInput,
  type RealmClaimStatusRead,
  type RealmClaimWithdrawalInput,
  type RealmClaimWithdrawalResult,
} from './realm-claim-status';

export type RealmClaimStatusEnv = Partial<SessionEnv>;

/** Read the requester's own mine/exact receipt through the installed generated methods. */
export async function readRealmClaimStatus(
  client: KernelClient,
  request: Request,
  env: RealmClaimStatusEnv,
  input: RealmClaimStatusInput,
): Promise<RealmClaimStatusRead> {
  input = validateRealmClaimStatusRead(input);
  try {
    const stale = await prepareSession(request, env);
    const authorization = viewerCredential(request);
    if (stale || !authorization) return { kind: 'signed-out' };
    const target = client.realms({ realmId: input.realmId });
    const auth = { headers: { authorization } };
    async function access(): Promise<RealmClaimStatusRead> {
      const realm = await target.get(auth);
      if (isPlatformClosedProblem(realm.status, realm.error?.value)) return { kind: 'closed' };
      if (realm.status === 401) return { kind: 'signed-out' };
      if (realm.status === 403 || realm.status === 404) return { kind: 'denied' };
      const source = realm.status === 200 && !realm.error && realm.data ? realmClaimSnapshot(realm.data.realm) : null;
      if (!source || source.realmId !== input.realmId) return { kind: 'unavailable' };
      const participation = await target.participation.get(auth);
      if (isPlatformClosedProblem(participation.status, participation.error?.value)) return { kind: 'closed' };
      if (participation.status === 401) return { kind: 'signed-out' };
      if (participation.status === 403 || participation.status === 404) return { kind: 'denied' };
      if (participation.status !== 204 || participation.error) return { kind: 'unavailable' };
      return {
        kind: 'ready',
        source,
        claimRequest: null,
        ...(input.requestId && realm.data?.realm.title ? { realmTitle: realm.data.realm.title } : {}),
      };
    }
    const before = await access();
    if (before.kind !== 'ready') return before;
    if (input.requestId === undefined && before.source.ownershipState !== 'orphaned') return { kind: 'unavailable' };
    const result =
      input.requestId === undefined
        ? await target.claimRequests.mine.get(auth)
        : await target.claimRequests({ requestId: input.requestId }).get(auth);
    if (isPlatformClosedProblem(result.status, result.error?.value)) return { kind: 'closed' };
    if (result.status === 401) return { kind: 'signed-out' };
    if (result.status === 404) return { kind: 'denied' };
    if (result.status === 403) return { kind: 'denied' };
    if (result.status !== 200 || result.error || !result.data) return { kind: 'unavailable' };
    const claimRequest = realmClaimStatusResponse({ claimRequest: result.data.claimRequest }, input);
    if (claimRequest === undefined) return { kind: 'unavailable' };
    const final = await access();
    if (final.kind !== 'ready') return final;
    const nativeSource = result.data.currentRealm;
    if (
      !sameRealmClaimSource(before.source, final.source) ||
      !nativeSource ||
      nativeSource.ownershipState !== final.source.ownershipState ||
      nativeSource.orphanedAt !== final.source.orphanedAt ||
      nativeSource.claimEligibleAt !== final.source.claimEligibleAt
    )
      return { kind: 'unavailable' };
    if (
      claimRequest?.currentEpisode &&
      (final.source.ownershipState !== 'orphaned' || claimRequest.orphanedAt !== final.source.orphanedAt)
    )
      return { kind: 'unavailable' };
    return { ...final, claimRequest };
  } catch (error) {
    return { kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}

/** The mounted native command owns claimant identity, current admission and case locks. */
export async function writeRealmClaimWithdrawal(
  client: KernelClient,
  request: Request,
  env: RealmClaimStatusEnv,
  input: RealmClaimWithdrawalInput,
): Promise<RealmClaimWithdrawalResult> {
  input = validateRealmClaimWithdrawal(input);
  try {
    const stale = await prepareSession(request, env);
    const authorization = viewerCredential(request);
    if (stale || !authorization) return { kind: 'signed-out' };
    const headers = { authorization, 'idempotency-key': JSON.stringify(input.idempotencyKey) };
    const result = await client
      .realms({ realmId: input.realmId })
      .claimRequests({ requestId: input.requestId })
      .$withdraw.post(undefined, { headers });
    if (isPlatformClosedProblem(result.status, result.error?.value)) return { kind: 'closed' };
    if (result.status === 401) return { kind: 'signed-out' };
    if (result.status === 403 || result.status === 404) return { kind: 'denied' };
    if (result.status === 409 || result.status === 422) return { kind: 'conflict' };
    const receipt = result.status === 200 && !result.error ? realmClaimWithdrawalReceipt(result.data, input) : null;
    return receipt ? { kind: 'withdrawn', receipt } : { kind: 'unavailable' };
  } catch (error) {
    if (error instanceof MediaProblem && error.problem.status === 403) return { kind: 'denied' };
    return { kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
