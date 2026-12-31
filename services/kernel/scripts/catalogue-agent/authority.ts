import { ADMIN_FRESH_SECONDS, isInteractiveAuthenticationMethods } from '@rezics/auth-contract';
import { decodeJwt } from 'jose';
import type { Pool } from 'pg';
import { defaultKernelActions, effectiveAccessActions } from '../../src/access/action-declarations.ts';
import { createAuthenticator } from '../../src/access/authenticate.ts';
import { readExplicitExposureGrant } from '../../src/access/gates/catalogue.ts';
import partitionRead from '../../src/access/gates/opening-partition-read.sql';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { withManagementReadSnapshot } from '../../src/access/management-read-connection.ts';
import accountRead from '../../src/access/platform-admin-account.sql';
import { resourceRoleHeld } from '../../src/access/resource-role-held.ts';
import { resolveResourceRoles } from '../../src/access/resource-roles.ts';
import { authoritativeTimeValue, mintReadTime, releaseOperationalTime } from '../../src/command/command.ts';
import type { AccessClient, Access } from '../../src/request/access.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { partitionOf, routeOf } from '../../src/route/contract.ts';
import { catalogueReviewClient, profile, requireReview, type Deployment } from './deployment.ts';
import installation from '../../src/access/catalogue-review-installation.sql';

const role = 'semantic.context.moderator';

async function requireInstallation(client: AccessClient, batch: Deployment) {
  const row = await installation.run(client, {});
  requireReview(row?.reader === true && row.installation === batch.installation && row.generation === batch.generation);
}

/** Verify the private store before opening a human session. No Main authority or replicated user projection. */
export async function preflight(pool: Pool, batch: Deployment) {
  const actions = effectiveAccessActions(defaultKernelActions());
  const permissions = resolveResourceRoles(actions).roles.get(role);
  requireReview(permissions?.length === 1 && permissions[0] === 'context:accept');
  await withManagementReadSnapshot(pool, deadlineFor(5_000), (client) => requireInstallation(client, batch));
}

export function dutyAuthority(pool: Pool, batch: Deployment, bearer: string) {
  const { issuer, audience } = profile;
  const jwksUrl = issuer + '/.well-known/jwks.json';
  const auth = createAuthenticator({
    issuer,
    audience,
    jwksUrl,
    fetch(url, init) {
      requireReview(String(url) === jwksUrl && (init.method ?? 'GET') === 'GET');
      return fetch(jwksUrl, { method: 'GET', redirect: 'error', credentials: 'omit', signal: init.signal });
    },
    async deviceStatusFetch() {
      throw new Error('Device sessions unavailable');
    },
  });
  return (expected: string) => authenticateDuty(pool, batch, bearer, expected, auth);
}

/** A native, freshly authenticated human and a current two-person Platform snapshot. */
export async function authenticateDuty(
  pool: Pool,
  batch: Deployment,
  bearer: string,
  expected: string,
  auth: Pick<Access, 'authenticate'>,
) {
  const deadline = deadlineFor(8_000);
  const actor = await auth.authenticate(bearer, { pool, deadline });
  requireReview(
    (expected === batch.operator || expected === batch.editor) &&
    actor.accountId === expected &&
    actor.requestedBy === null &&
    actor.clientId === catalogueReviewClient(batch) &&
    actor.scopes.length === 1 &&
    actor.scopes[0] === profile.scope,
  );
  // The native verifier has authenticated these exact bytes, including issuer, audience and expiry.
  const proof = decodeJwt(bearer);
  requireReview(isInteractiveAuthenticationMethods(proof.amr) && typeof proof.auth_time === 'number');
  const authenticated = proof.auth_time;
  return withManagementReadSnapshot(pool, deadline, async (client) => {
    await requireInstallation(client, batch);
    const time = await mintReadTime(client, undefined, pool);
    try {
      const at = authoritativeTimeValue(time);
      const seconds = Date.parse(at) / 1_000;
      requireReview(seconds >= authenticated && seconds < authenticated + ADMIN_FRESH_SECONDS);
      const pair = [batch.operator, batch.editor];
      for (const partition_no of new Set([0, ...pair.map((id) => partitionOf(routeOf(id)!))])) {
        const home = await partitionRead.run(client, { partition_no });
        requireReview(home?.writeState === 'active' && home.movedToBytes === null);
      }
      const evidence = [];
      for (const accountId of pair) {
        const current = await accountRead.run(client, { route: routeOf(accountId)!, account_id: accountId });
        requireReview(
          current?.kind === 'actor' &&
          current.state === 'active' &&
          !current.fenced &&
          !current.automated &&
          (accountId !== expected || BigInt(current.minimumAuthnEpoch) === BigInt(actor.authnEpoch)) &&
          (await resourceRoleHeld(client, { resource: PLATFORM_RESOURCE, role, accountId, at: time })) &&
          (await readExplicitExposureGrant(client, 'platform_agent', accountId, at)),
        );
        evidence.push([current.transactionId, current.minimumAuthnEpoch]);
      }
      return JSON.stringify(evidence);
    } finally {
      releaseOperationalTime(time);
    }
  });
}
