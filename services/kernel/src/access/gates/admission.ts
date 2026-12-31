import { DEVICE_AUTHORIZATION_CLIENT_ID, WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import { mainAuthority } from '../../command/main-protocol.ts';
import { checkMainRead } from '../../command/command.ts';
import {
  exposureGrantPrincipalId,
  INTERACTIVE_POST_SCOPES,
  isInteractivePostGate,
  PlatformClosedError,
} from '../contract/index.ts';
import { applicationDataClient } from '../../application-data/access.ts';
export { exposureGrantPrincipalId, PlatformClosedError } from '../contract/index.ts';
import { readNativeAccessTime } from '../native-time.ts';
import { authoritativeTimeValue, releaseOperationalTime, type AuthoritativeTime } from '../../command/command.ts';
import { accessCheckout, type AccessWorkAccounting } from '../work.ts';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { partitionOf } from '../../route/route.ts';
import { decideExposure } from '@rezics/access';
import { readNativeAccountStates } from '../account-authority.ts';
import { accessClock } from '../access-clock.ts';
import { withManagementReadSnapshot } from '../management-read-connection.ts';
import { hasPublicCollectionReader } from '../anonymous-subject-read.ts';
import { authorizePlatformGate } from '../read-bindings.ts';
import type { Access, AccessClient, AccessContext, Actor } from '../../request/access.ts';
import { actionLabelOfMountedRoute, type MountedRoute } from '../../http/request.ts';
import {
  GLOBAL_CONTEXT,
  KNOWLEDGE_COLLABORATION_GATE,
  PLATFORM_AGENT_GATE,
  areExposureGroupsOpen,
  gateAuthorityActions,
  isExposureGroup,
  requiresIndividualExposureGrants,
  readExplicitExposureGrant,
  requireExposurePartition,
  readExposure,
  requiresExplicitExposureGrant,
  hostedMediaExposureScope,
} from './catalogue.ts';
import { parseExposure } from './declaration.ts';

/** Only an unchanged ordinary guest can use the temporal open bits alone.
 * The caller still has to observe every named opening and authorize the resource. */
export function canObserveGuestSearchGroups(
  access: Access,
  actor: Actor,
  groups: readonly ['search_advanced'] | readonly ['search', 'search_advanced'],
  clock: () => Date,
) {
  return (
    hasPublicCollectionReader(access, actor) &&
    accessClock(access) === clock &&
    groups.every(
      (group) =>
        isExposureGroup(group) &&
        !requiresExplicitExposureGrant(group) &&
        decideExposure({
          exposure: { kind: 'gate', group },
          open: true,
          actor: 'anonymous',
          clientScope: false,
          gateAuthority: false,
        }).allowed,
    )
  );
}

export async function admitAnonymousGroups(pool: Pool, groups: readonly string[], at: Date, deadline: number) {
  if (mainAuthority(pool) || !(await areExposureGroupsOpen(pool, groups, at, deadline)))
    throw new PlatformClosedError();
}

export function exposureClientScope(
  actor: Actor,
  group: string | undefined,
  action: string,
  operationId?: string,
): boolean {
  if (actor.kind !== 'account' || !actor.scopes.includes(action)) return false;
  if (group === PLATFORM_AGENT_GATE)
    return (
      actor.requestedBy === null &&
      actor.clientId === WEBSITE_CLIENT_ID &&
      (action === 'inference:quote' || action === 'inference:run')
    );
  const hostedMediaScope = group && hostedMediaExposureScope(group);
  if (hostedMediaScope) return action === hostedMediaScope;
  // A route can require several gates. Keep each grant's scope alongside the primary action.
  if (group && isInteractivePostGate(group)) return actor.scopes.includes(INTERACTIVE_POST_SCOPES[group]);
  if (group === 'application_data') return applicationDataClient(actor, action, operationId);
  if (action === 'library_resource:read' || action === 'library_resource:write')
    return (
      actor.requestedBy === null &&
      (actor.clientId === WEBSITE_CLIENT_ID || actor.clientId === DEVICE_AUTHORIZATION_CLIENT_ID)
    );
  if (group === KNOWLEDGE_COLLABORATION_GATE && action === 'knowledge_notebook:revise')
    return actor.scopes.includes('knowledge_notebook:read');
  return true;
}

/** Use the same native per-account gate proof for request and operation discovery. */
export async function authorizeExposureGroup(input: {
  access: Access;
  actor: Actor;
  group: string;
  clientAction: string;
  context: AccessContext;
  at: string;
  client?: AccessClient;
}): Promise<boolean> {
  const { access, actor, group, clientAction, context, at, client } = input;
  if (actor.kind !== 'account' || !exposureClientScope(actor, group, clientAction)) return false;
  if (requiresExplicitExposureGrant(group)) {
    const interactive = isInteractivePostGate(group);
    let principalId = actor.accountId;
    if (requiresIndividualExposureGrants(group) && actor.requestedBy !== null) {
      const principal = exposureGrantPrincipalId(actor.requestedBy);
      if (!principal) return false;
      principalId = principal;
    }
    const read = async (connection: AccessClient) => {
      // A Post snapshot can live on another partition and carry no Global witness.
      if (interactive) await requireExposurePartition(connection, partitionOf(GLOBAL_CONTEXT.route), context.work);
      if (!(await readExplicitExposureGrant(connection, group, actor.accountId, at, context.work))) return false;
      if (group === PLATFORM_AGENT_GATE) {
        const [user] = await readNativeAccountStates(connection, [actor.accountId], context.work);
        return (
          user?.kind === 'actor' &&
          user.state === 'active' &&
          !user.fenced &&
          user.operatorAccountId === null &&
          Number.isSafeInteger(actor.authnEpoch) &&
          actor.authnEpoch > 0 &&
          BigInt(user.minimumAuthnEpoch) === BigInt(actor.authnEpoch)
        );
      }
      return (
        principalId === actor.accountId || readExplicitExposureGrant(connection, group, principalId, at, context.work)
      );
    };
    const explicitlyAdmitted = client
      ? await read(client)
      : interactive && !context.work
        ? await withManagementReadSnapshot(context.pool, context.deadline, read)
        : await accessCheckout(context.work, () => withBoundedReadConnection(context.pool, context.deadline, read));
    if (!explicitlyAdmitted) return false;
  }
  return authorizePlatformGate(
    access,
    actor,
    gateAuthorityActions(group),
    clientAction,
    GLOBAL_CONTEXT,
    context,
    at,
    client,
  );
}

/** Group-level rule shared by route admission and in-process entries: an open
 * group admits everyone, a closed one only an account holding `gate:<group>` or
 * `gate:any` on the Global Context. Private groups require their exact grant.
 * `clientAction` is the scope operand borrowed for the check. */
export async function admitGroup(input: {
  pool: Pool;
  /** Resolved only when a closed gate needs an account decision. */
  access: () => Access;
  actor: Actor;
  group: string;
  clientAction: string;
  deadline: number;
  clock: () => Date;
  work?: AccessWorkAccounting;
  time?: AuthoritativeTime;
}): Promise<void> {
  let ownedTime: AuthoritativeTime | undefined;
  try {
    if (mainAuthority(input.pool)) {
      if (
        input.group !== 'reading_progress' ||
        !exposureClientScope(input.actor, input.group, input.clientAction) ||
        input.actor.kind !== 'account'
      )
        throw new PlatformClosedError();
      return await checkMainRead(input.pool, input.actor, input.deadline, true);
    }
    const time = input.work ? (input.time ?? (ownedTime = await readNativeAccessTime(input, input.clock))) : undefined;
    const at = time ? new Date(authoritativeTimeValue(time)) : input.clock();
    const state = await readExposure(input.pool, input.group, at, input.deadline, input.work, time);
    const clientScope = exposureClientScope(input.actor, input.group, input.clientAction);
    const gateAuthority =
      !state.open && input.actor.kind === 'account' && clientScope
        ? await authorizeExposureGroup({
            access: input.access(),
            actor: input.actor,
            group: input.group,
            clientAction: input.clientAction,
            context: {
              pool: input.pool,
              deadline: input.deadline,
              ...(input.work ? { work: input.work } : {}),
              ...(time ? { time } : {}),
            },
            at: state.at,
          })
        : false;
    if (
      !decideExposure({
        exposure: { kind: 'gate', group: input.group },
        open: state.open,
        actor: input.actor.kind,
        clientScope,
        gateAuthority,
      }).allowed
    )
      throw new PlatformClosedError();
  } catch (error) {
    // An ordinary closed decision keeps its successful receipt usable.
    if (!(error instanceof PlatformClosedError)) input.work?.fail(error);
    throw error;
  } finally {
    if (ownedTime) releaseOperationalTime(ownedTime);
  }
}

export async function admitExposure(input: {
  pool: Pool;
  /** Resolved only when a closed gate needs an account decision. */
  access: () => Access;
  actor: Actor;
  route: MountedRoute | undefined;
  deadline: number;
  clock: () => Date;
  work?: AccessWorkAccounting;
  time?: AuthoritativeTime;
}): Promise<void> {
  const { route } = input;
  if (!route) return;
  const detail = route.hooks?.detail as Record<string, unknown> | undefined;
  if (detail?.hide === true) return;
  const exposure = parseExposure(detail);
  if (exposure.kind === 'public') return;

  await admitGroup({
    pool: input.pool,
    access: input.access,
    actor: input.actor,
    group: exposure.group,
    clientAction: actionLabelOfMountedRoute(route),
    deadline: input.deadline,
    clock: input.clock,
    ...(input.work ? { work: input.work } : {}),
    ...(input.time ? { time: input.time } : {}),
  });
}
