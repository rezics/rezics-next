import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { deriveAccess } from '../access/derived-access.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
} from '../command/command.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accessCheck, accessCommandAttempt, AuthenticationError, authorizeResource } from './domain-ports.ts';
import { withManagementReadConnection } from './management-read-connection.ts';
import { realmParticipationAnchor } from './participation.ts';
import { allowRealmRead, realmReadEligibility } from './realm-read.ts';
import { spaceReadEligibility } from './space-read.ts';
import type { RealmContext, RealmDependencies } from './realm.ts';
import bindingRead from './container-lifecycle-binding.sql';
import lockClaim from './realm-claim-approval-lock.sql';
import lockRealm from './realm-claim-approval-realm-lock.sql';
import withdrawClaim from './realm-claim-withdraw.sql';

export type RealmClaimWithdrawal = Readonly<{
  realmId: string;
  requestId: string;
  state: 'withdrawn';
  orphanedAt: string;
  requestedAt: string;
  withdrawnAt: string;
}>;

const notFound = () => new ProblemError('not_found');
const conflict = () =>
  new ProblemError('conflict', { detail: 'The Realm claim is no longer pending in the current orphan episode.' });

/** Only the actual applicant may end a pending claim, under the native approval locks. */
export function withdrawRealmClaim(
  deps: RealmDependencies,
  actor: Actor,
  { realmId, requestId }: { realmId: string; requestId: string },
  context: RealmContext,
) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(realmId);
  if (route === null || routeOf(requestId) !== route) throw notFound();
  const resource = { route, id: realmId };
  const reads = new WeakMap<AuthoritativeTime, { realm: AccessCheck; space: AccessCheck; spaceId: string }>();
  const binding = { ...resource, subject: null };
  const access = deriveAccess(deps.access, {
    async prepare(principal, action, target, preparation) {
      const attempt = accessCommandAttempt(preparation);
      if (!attempt) throw notFound();
      const at = authoritativeTimeValue(attempt.time);
      const located = await withManagementReadConnection(deps.pool, preparation.deadline, (client) =>
        bindingRead.run(client, { ...binding, at }),
      );
      if (!located) throw notFound();
      const space = { route, id: located.space_id };
      const evidence = await deps.access.prepare?.(principal, action, target, preparation);
      reads.set(attempt.time, {
        realm: await accessCheck(
          deps.access,
          principal,
          'realm:read',
          { ...resource, eligibility: realmReadEligibility(resource) },
          preparation,
        ),
        space: await accessCheck(
          deps.access,
          principal,
          'space:read',
          { ...space, eligibility: spaceReadEligibility(space) },
          preparation,
        ),
        spaceId: space.id,
      });
      return evidence;
    },
  });
  const authorization = authorizeResource({
    access,
    actor,
    action: 'realm:participate',
    anchor: {
      resource: realmParticipationAnchor(resource).resource,
      async validate(client, time) {
        const prepared = reads.get(time);
        if (!prepared) return false;
        const current = await bindingRead.run(client, { ...binding, at: authoritativeTimeValue(time) });
        if (
          current?.space_id !== prepared.spaceId ||
          !(await allowRealmRead(prepared.realm, client, time)) ||
          !(await prepared.space(client, time))
        )
          throw notFound();
        return true;
      },
    },
    context: { pool: deps.pool, deadline: context.deadline, partition: partitionOf(route) },
  });
  const identity = principalCommandIdentity(actor);
  const kind = 'community.realm.claim-withdraw';
  return runCommand<RealmClaimWithdrawal>(
    deps.pool,
    {
      ...identity,
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt: {
        kind,
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, kind, realmId, requestId])!)
          .digest(),
      },
      authorization,
    },
    async (tx, command) => {
      const at = authoritativeTimeValue(command.time);
      const key = { route, realm: realmId, request: requestId, at };
      // Same lock and order as approval. Whichever terminal write wins leaves a conflicting source for the other.
      const realm = await lockRealm.run(tx, key);
      if (!realm?.active) throw notFound();
      const claim = await lockClaim.run(tx, key);
      if (claim?.account_id !== actor.accountId) throw notFound();
      const current = await bindingRead.run(tx, { ...binding, at });
      if (!current || current.space_id !== reads.get(command.time)?.spaceId) throw notFound();
      if (
        realm.ownership_state !== 'orphaned' ||
        !realm.eligible ||
        !claim.current_request ||
        claim.state !== 'pending' ||
        claim.orphaned_at !== realm.orphaned_at
      )
        throw conflict();
      const accountRoute = routeOf(actor.accountId);
      if (accountRoute === null) throw notFound();
      const accounts = [{ accountId: actor.accountId, accountRoute, roles: ACCOUNT_ROLE_BITS.subject }];
      await declareCommandHistory(tx, kind, {
        response: { artifactType: 'command-receipt/v1', accounts },
        events: [{ artifactType: 'outbox-event/v1', accounts }],
      });
      const changed = await withdrawClaim.run(tx, {
        ...key,
        account: actor.accountId,
        orphaned: claim.orphaned_at,
        requested: claim.requested_at,
      });
      if (!changed?.withdrawn_at) throw conflict();
      const value: RealmClaimWithdrawal = {
        realmId,
        requestId,
        state: 'withdrawn',
        orphanedAt: claim.orphaned_at,
        requestedAt: claim.requested_at,
        withdrawnAt: changed.withdrawn_at,
      };
      return {
        value,
        events: [{ type: 'com.rezics.community.realm.claim-withdrawn.v1', subject: realmId, data: value }],
      };
    },
  );
}
