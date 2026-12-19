import type { Pool, PoolClient } from 'pg';
import { readAccount, readOrganizationRole } from './account-data.ts';
import {
  validDeveloperOrganization,
  type TrustedAccessPorts,
  type AuthSessionPort,
  type SessionProof,
  AUTH_MANAGEMENT_CLIENT_ID,
  AUTH_MANAGEMENT_SCOPES,
} from '@rezics/auth-contract';
import { accessCheck, type Access, type Actor } from './check.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { mintReadTime, authoritativeTimeValue, releaseOperationalTime } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { accessClock } from './access-clock.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';
import { AuthBindingDeniedError } from './auth-bindings.ts';
import actorSource from './management-membership-source-actor.sql';
import accountSource from './management-membership-source-account.sql';
import organizationSource from './management-membership-source.sql';

export type OrganizationMembershipSelection = { organizationId: string; memberAccountId: string };
export type OrganizationMembershipCommandState = OrganizationMembershipSelection & {
  membership: null | { role: 'owner' | 'member'; reservationId: string };
};
/** Trusted Auth composition only. human must be a live Auth proof, never HTTP input. */
export interface ManagementMembershipAccess {
  readOrganizationMembershipCommandState(
    input: OrganizationMembershipSelection & { human: SessionProof; deadline: number },
  ): Promise<OrganizationMembershipCommandState>;
}

/** Bounded command metadata under the SAME native formula as setMembership.
 * Each pass releases its time mint and preparation before source checkout. Two
 * current passes check source identity and authority; no receipt is readback.
 * Cost: fixed exact account/member/slot points plus the installed formula's
 * bounded actor/principal neighborhood. No list, inverse enumeration or profile.
 */
export function readOrganizationMembershipCommandState(
  deps: { pool: Pool; access: Access; clock?: () => Date },
  actor: Actor,
  selection: OrganizationMembershipSelection,
  context: { deadline: number },
) {
  return currentMembership(deps, actor, selection, context, 'organization:membership');
}

async function currentMembership(
  deps: { pool: Pool; access: Access; clock?: () => Date },
  actor: Actor,
  selection: OrganizationMembershipSelection,
  context: { deadline: number },
  action: 'account:manage' | 'organization:membership',
): Promise<OrganizationMembershipCommandState> {
  const { pool, access } = deps;
  const { organizationId, memberAccountId } = selection;
  if (actor.kind !== 'account') throw new AuthBindingDeniedError();
  const { accountId, authnEpoch } = actor;
  const route = routeOf(organizationId);
  const memberRoute = routeOf(memberAccountId);
  if (route === null || memberRoute === null) throw new AuthBindingDeniedError();
  const selected = { organizationId, memberAccountId };
  const boundedRead = <T>(work: (client: PoolClient) => Promise<T>) =>
    withBoundedReadConnection(pool, context.deadline, work, {
      deadlineError: () => new AccessUnavailableError('deadline'),
    });
  async function current() {
    requireAccessDeadline(context.deadline);
    const time = await boundedRead((client) => mintReadTime(client, deps.clock ?? accessClock(access)));
    try {
      const human = await boundedRead((client) =>
        actorSource.run(client, { route: routeOf(accountId)!, account_id: accountId }),
      );
      if (
        !human ||
        human.kind !== 'actor' ||
        human.state !== 'active' ||
        human.fenced ||
        human.operatorAccountId !== null ||
        BigInt(authnEpoch) < BigInt(human.floor)
      )
        throw new AuthBindingDeniedError();
      const check = await accessCheck(
        access,
        actor,
        action,
        { route: route!, id: organizationId },
        {
          pool,
          deadline: context.deadline,
          time,
        },
      );
      // Member-anchor evidence is read independently, before organization checkout.
      const member = await boundedRead((client) =>
        accountSource.run(client, {
          route: memberRoute!,
          member_id: memberAccountId,
          organization_id: organizationId,
        }),
      );
      const source = await boundedRead(async (client) => {
        if (!(await check(client, time))) throw new AuthBindingDeniedError();
        const org = await organizationSource.run(client, {
          route: route!,
          organization_id: organizationId,
          member_id: memberAccountId,
          at: authoritativeTimeValue(time),
          reservation_id: member?.reservationId ?? null,
        });
        if (!org || org.kind !== 'organization' || org.state !== 'active' || org.fenced)
          throw new AuthBindingDeniedError();
        if (
          !member ||
          !member.complete ||
          member.state !== 'active' ||
          member.fenced ||
          (member.reservationId !== null && !member.reservationTransactionId)
        )
          throw new AccessUnavailableError('overloaded');
        if (
          org.role !== null &&
          ((org.role !== 'owner' && org.role !== 'member') ||
            !org.reservationId ||
            org.reservationId !== member.reservationId ||
            !member.reservationTransactionId)
        )
          throw new AccessUnavailableError('overloaded');
        if (!(await check(client, time))) throw new AuthBindingDeniedError();
        requireAccessDeadline(context.deadline);
        return { org, member, human };
      });
      // Re-read the human anchor after releasing organization checkout: an Access
      // preparation must not conceal a concurrent session-floor/fencing change.
      const finalHuman = await boundedRead((client) =>
        actorSource.run(client, {
          route: routeOf(accountId)!,
          account_id: accountId,
        }),
      );
      if (JSON.stringify(human) !== JSON.stringify(finalHuman)) throw new AccessUnavailableError('contention');
      requireAccessDeadline(context.deadline);
      return source;
    } finally {
      releaseOperationalTime(time);
    }
  }
  const before = await current();
  const final = await current();
  if (JSON.stringify(before) !== JSON.stringify(final)) throw new AccessUnavailableError('contention');
  return {
    ...selected,
    membership:
      final.org.role === null
        ? null
        : {
            role: final.org.role as 'owner' | 'member',
            reservationId: final.org.reservationId!,
          },
  };
}

/** Bind Auth's actual live proof through its signer and installed native Access.
 * A profile/ID comparison never grants membership or substitutes for the formula.
 */
export function createManagementMembershipAccess(deps: {
  pool: Pool;
  access: Access;
  clock?: () => Date;
  accessTokenForProof: AuthSessionPort['internal']['accessTokenForProof'];
}): ManagementMembershipAccess &
  Required<Pick<TrustedAccessPorts, 'readDeveloperOrganization' | 'withDeveloperOrganization'>> {
  async function managementActor(human: SessionProof, deadline: number, scopes: readonly string[]) {
    const actor = await deps.access.authenticate(await deps.accessTokenForProof(human), {
      pool: deps.pool,
      deadline,
    });
    if (
      human.client_id !== AUTH_MANAGEMENT_CLIENT_ID ||
      JSON.stringify(human.scope) !== JSON.stringify(scopes) ||
      actor.accountId !== human.account_id ||
      actor.clientId !== human.client_id ||
      actor.authnEpoch !== human.authn_epoch ||
      actor.requestedBy !== null ||
      JSON.stringify(actor.scopes) !== JSON.stringify(human.scope)
    )
      throw new AuthBindingDeniedError();
    return actor;
  }
  async function readDeveloperOrganization({
    organizationId,
    memberAccountId,
    deadline,
  }: Parameters<NonNullable<TrustedAccessPorts['readDeveloperOrganization']>>[0]) {
    const route = routeOf(organizationId);
    if (route === null) return null;
    return withBoundedReadConnection(
      deps.pool,
      deadline,
      async (client) => {
        const org = await readAccount(client, route, organizationId);
        if (!org || org.kind !== 'organization' || org.state !== 'active' || org.fenced) return null;
        const label = { organization_id: organizationId, handle: org.handle };
        if (!validDeveloperOrganization(label)) return null;
        if (memberAccountId !== undefined) {
          const time = await mintReadTime(client, deps.clock ?? accessClock(deps.access));
          try {
            const role = await readOrganizationRole(
              client,
              route,
              organizationId,
              memberAccountId,
              new Date(authoritativeTimeValue(time)),
            );
            if (role !== 'member' && role !== 'owner') return null;
          } finally {
            releaseOperationalTime(time);
          }
        }
        requireAccessDeadline(deadline);
        return label;
      },
      { deadlineError: () => new AccessUnavailableError('deadline') },
    );
  }
  return {
    readDeveloperOrganization,
    async withDeveloperOrganization({ human, organizationId, deadline }, work) {
      // Authenticate once before Auth checks out the client writer. Re-evaluate the
      // complete owner relation and management formula with that exact actor.
      const actor = await managementActor(human, deadline, AUTH_MANAGEMENT_SCOPES.security);
      const selection = { organizationId, memberAccountId: actor.accountId };
      async function owner() {
        const { membership } = await currentMembership(deps, actor, selection, { deadline }, 'account:manage');
        if (membership?.role !== 'owner') throw new AuthBindingDeniedError();
        const label = await readDeveloperOrganization({ organizationId, deadline });
        if (!label) throw new AuthBindingDeniedError();
        return { label, reservationId: membership.reservationId };
      }
      const original = await owner();
      return work(original.label, async () => {
        const next = await owner();
        if (next.reservationId !== original.reservationId || next.label.handle !== original.label.handle)
          throw new AuthBindingDeniedError();
      });
    },
    async readOrganizationMembershipCommandState({ human, deadline, ...selection }) {
      const actor = await managementActor(human, deadline, AUTH_MANAGEMENT_SCOPES.membership);
      return readOrganizationMembershipCommandState(deps, actor, selection, { deadline });
    },
  };
}
