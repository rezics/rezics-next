import type { Pool } from 'pg';
import canonicalize from 'canonicalize';
import { accessCheck, AuthenticationError } from './domain-ports.ts';
import { AccessUnavailableError, CommandUnavailableError } from '../access/unavailable.ts';
import {
  authoritativeTimeValue,
  mintReadTime,
  releaseOperationalTime,
  type AuthoritativeTime,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { realmParticipationAnchor } from './participation.ts';
import { realmReadEligibility } from './realm-read.ts';
import { spaceReadEligibility } from './space-read.ts';
import bindingRead from './container-lifecycle-binding.sql';
import continuityRead from './realm-continuity-read.sql';
import exactRead from './realm-claim-status-read.sql';
import currentRead from './realm-claim-status-mine.sql';
import { withManagementReadSnapshot } from './management-read-connection.ts';

type RealmClaimStatusIdentity = Readonly<{
  realmId: string;
  requestId: string;
  orphanedAt: string;
  requestedAt: string;
  currentEpisode: boolean;
}>;

export type RealmClaimStatus = RealmClaimStatusIdentity &
  (
    | Readonly<{ state: 'pending'; approvedAt: null }>
    | Readonly<{ state: 'approved'; approvedAt: string }>
    | Readonly<{ state: 'withdrawn'; approvedAt: null; withdrawnAt: string }>
  );

export type RealmClaimCurrentContext = Readonly<{
  ownershipState: 'owned' | 'orphaned';
  orphanedAt: string | null;
  claimEligibleAt: string | null;
}>;

export type RealmClaimRequestAdvice = Readonly<{
  available: boolean;
  method: 'POST';
  destination: string;
  requiredAction: 'realm:participate';
  requiredHeader: 'Idempotency-Key';
  body: Readonly<Record<string, never>>;
}>;

export type OwnRealmClaimPage = Readonly<{
  claimRequest: RealmClaimStatus | null;
  currentRealm: RealmClaimCurrentContext;
  requestAdvice: RealmClaimRequestAdvice;
}>;

/** Own exact receipt, or the own request in the current native orphan episode.
 * Null means an authorized, active point has no matching request. Inaccessible
 * containers throw not_found; unavailable native authority throws its typed error.
 */
export type ReadOwnRealmClaim = (
  deps: Readonly<{ pool: Pool; access: Access; clock: () => Date }>,
  actor: Actor,
  input: Readonly<{ realmId: string; requestId?: string }>,
  context: Readonly<{ deadline: number }>,
) => Promise<RealmClaimStatus | null>;

export type ReadOwnRealmClaimPage = (
  deps: Readonly<{ pool: Pool; access: Access; clock: () => Date }>,
  actor: Actor,
  input: Readonly<{ realmId: string; requestId?: string }>,
  context: Readonly<{ deadline: number }>,
) => Promise<OwnRealmClaimPage>;

export const readOwnRealmClaimPage: ReadOwnRealmClaimPage = async (deps, actor, input, context) => {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const { realmId, requestId } = input;
  const route = routeOf(realmId);
  if (route === null || (requestId !== undefined && routeOf(requestId) !== route)) throw new ProblemError('not_found');
  const resource = { route, id: realmId };
  const partitionNo = partitionOf(route);
  const unavailable = () =>
    new ProblemError('dependency_unavailable', { detail: 'Native Realm claim source changed.' });

  const snapshot = async <T>(read: (client: AccessClient, time: AuthoritativeTime) => Promise<T>) => {
    let time: AuthoritativeTime | undefined;
    try {
      return await withManagementReadSnapshot(deps.pool, context.deadline, async (client) => {
        time = await mintReadTime(client, deps.clock);
        return read(client, time);
      });
    } finally {
      if (time) releaseOperationalTime(time);
    }
  };

  const source = async (client: AccessClient, time: AuthoritativeTime) => {
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new ProblemError('partition_unavailable');
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
    const at = authoritativeTimeValue(time);
    const binding = await bindingRead.run(client, { ...resource, subject: null, at });
    const continuity = await continuityRead.run(client, { ...resource, at });
    if (!binding || !continuity) throw new ProblemError('not_found');
    return { binding, continuity, epoch: partition.epoch };
  };

  try {
    // This point locates the native host; it supplies no permission. Release its
    // checkout before Access prepares current identity, roles and source anchors.
    const located = await snapshot(source);
    const admitted = async () => {
      const host = { route, id: located.binding.space_id };
      const accessContext = { pool: deps.pool, deadline: context.deadline };
      const read = await accessCheck(
        deps.access,
        actor,
        'realm:read',
        { ...resource, eligibility: realmReadEligibility(resource) },
        accessContext,
      );
      const participate = await accessCheck(
        deps.access,
        actor,
        'realm:participate',
        realmParticipationAnchor(resource).resource,
        accessContext,
      );
      const space = await accessCheck(
        deps.access,
        actor,
        'space:read',
        { ...host, eligibility: spaceReadEligibility(host) },
        accessContext,
      );
      return snapshot(async (client, time) => {
        const current = await source(client, time);
        if (canonicalize(current) !== canonicalize(located)) throw unavailable();
        if (!(await read(client, time)) || !(await participate(client, time)) || !(await space(client, time)))
          throw new ProblemError('not_found');
        const ownershipState =
          current.continuity.ownership_state === 'orphaned'
            ? 'orphaned'
            : current.continuity.ownership_state === 'owned'
              ? 'owned'
              : null;
        if (!ownershipState) throw unavailable();
        const orphaned = current.continuity.ownership_state === 'orphaned' ? current.continuity.orphaned_at : null;
        const key = { route, realm: realmId, account: actor.accountId, orphaned };
        const claim =
          requestId !== undefined
            ? await exactRead.run(client, { ...key, request: requestId })
            : orphaned === null
              ? null
              : await currentRead.run(client, { ...key, orphaned });
        const currentClaim =
          claim && !claim.current_episode && orphaned !== null
            ? await currentRead.run(client, { ...key, orphaned })
            : claim;
        const at = authoritativeTimeValue(time);
        const claimEligibleAt = current.continuity.claim_eligible_at;
        const canRequest =
          ownershipState === 'orphaned' &&
          claimEligibleAt !== null &&
          Date.parse(claimEligibleAt) <= Date.parse(at) &&
          !currentClaim?.current_episode;
        return {
          claim,
          currentRealm: {
            ownershipState,
            orphanedAt:
              current.continuity.orphaned_at === null ? null : new Date(current.continuity.orphaned_at).toISOString(),
            claimEligibleAt: claimEligibleAt === null ? null : new Date(claimEligibleAt).toISOString(),
          } satisfies RealmClaimCurrentContext,
          canRequest,
        };
      });
    };
    const first = await admitted();
    // Fresh native admission after releasing the request's source checkout.
    // Re-read even absence so erasure, approval and episode replacement cannot
    // disclose a stale result. Neither round holds a checkout across preparation.
    const final = await admitted();
    if (canonicalize(first) !== canonicalize(final)) throw unavailable();
    const claim = final.claim;
    let claimRequest: RealmClaimStatus | null = null;
    if (claim) {
      const identity: RealmClaimStatusIdentity = {
        realmId,
        requestId: claim.request_id,
        orphanedAt: new Date(claim.orphaned_at).toISOString(),
        requestedAt: new Date(claim.requested_at).toISOString(),
        currentEpisode: claim.current_episode,
      };
      if (claim.state === 'pending') claimRequest = { ...identity, state: 'pending', approvedAt: null };
      else if (claim.state === 'approved' && claim.approved_at)
        claimRequest = { ...identity, state: 'approved', approvedAt: new Date(claim.approved_at).toISOString() };
      else if (claim.state === 'withdrawn' && claim.withdrawn_at)
        claimRequest = {
          ...identity,
          state: 'withdrawn',
          approvedAt: null,
          withdrawnAt: new Date(claim.withdrawn_at).toISOString(),
        };
      else throw unavailable();
    }
    return {
      claimRequest,
      currentRealm: final.currentRealm,
      requestAdvice: {
        available: final.canRequest,
        method: 'POST',
        destination: `/v1/realms/${realmId}/claimRequests`,
        requiredAction: 'realm:participate',
        requiredHeader: 'Idempotency-Key',
        body: {},
      },
    };
  } catch (error) {
    if (
      error instanceof ProblemError ||
      error instanceof AuthenticationError ||
      error instanceof AccessUnavailableError ||
      error instanceof CommandUnavailableError
    )
      throw error;
    throw new ProblemError('dependency_unavailable', { detail: 'Native Realm claim status is unavailable.' });
  }
};

export const readOwnRealmClaim: ReadOwnRealmClaim = async (deps, actor, input, context) =>
  (await readOwnRealmClaimPage(deps, actor, input, context)).claimRequest;
