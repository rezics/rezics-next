import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  ACCOUNT_AUTHENTICATOR_GATE,
  ADMIN_FRESH_SECONDS,
  freshPlatformAdmin,
  isAdminRequest,
  isInteractiveAuthenticationMethods,
  type AdminAccount,
  type AuthSessionPort,
  type PlatformAdmin,
} from '@rezics/auth-contract';
import {
  authoritativeTimeValue,
  IdempotencyConflictError,
  mintReadTime,
  releaseOperationalTime,
  type AuthoritativeTime,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccessClient, AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { accessClock } from './access-clock.ts';
import { AuthBindingDeniedError } from './auth-bindings.ts';
import { accessCheck } from './check.ts';
import { PLATFORM_PRODUCT_GATES as gates } from './action-declarations.ts';
import { PLATFORM_RESOURCE } from './governance-reach.ts';
import { GrantDeniedError, type createGrantCommands } from './grant-commands.ts';
import { HANDLE_LOOKUP_PATTERN } from './handle-policy.ts';
import { handleRoute } from './handle-route.ts';
import { withManagementReadConnection, withManagementReadSnapshot } from './management-read-connection.ts';
import { AdminReviewChanged, holdsGovernance } from './platform-admin-review.ts';
import { createReinstatementCommands, ReinstatementNotAppliedError } from './reinstatement.ts';
import { auditAction, readStaffAudit } from './staff-audit/read.ts';
import { createSuspensionCommands } from './suspension.ts';
import { CommandUnavailableError, requireAccessDeadline } from './unavailable.ts';
import handleRead from './account-handle-read.sql';
import partitionRead from './gates/opening-partition-read.sql';
import accountRead from './platform-admin-account.sql';
import grantRead from './platform-admin-grant.sql';

async function requireHome(client: AccessClient, route: number) {
  const home = partitionOf(route);
  const row = await partitionRead.run(client, { partition_no: home });
  if (!row) throw new CommandUnavailableError('overloaded', home);
  if (row.writeState !== 'active') throw new CommandUnavailableError(row.writeState, home);
}

/** One optional handle claim and one exact subject, followed by one direct Global key per product. */
async function reviewAccount(client: AccessClient, time: AuthoritativeTime, identity: string) {
  let accountId = identity;
  let handle: string | undefined;
  if (routeOf(identity) === null) {
    handle = identity.replace(/^@/, '').toLowerCase();
    if (!HANDLE_LOOKUP_PATTERN.test(handle)) return null;
    const route = handleRoute(handle);
    await requireHome(client, route);
    const claim = await handleRead.run(client, { route, handle });
    if (!claim?.accountId) return null;
    accountId = claim.accountId;
  }
  const route = routeOf(accountId);
  if (route === null) return null;
  await requireHome(client, route);
  const account = await accountRead.run(client, { route, account_id: accountId });
  if (!account || (handle && account.handle?.toLowerCase() !== handle)) return null;
  if (
    (account.kind !== 'actor' && account.kind !== 'organization') ||
    (account.state !== 'active' &&
      account.state !== 'pending' &&
      account.state !== 'suspended' &&
      account.state !== 'deleted')
  )
    throw new AuthBindingDeniedError();
  const governor = await holdsGovernance(client, time, accountId);
  const grant = (action: string) =>
    grantRead.run(client, {
      account_id: accountId,
      resource_id: PLATFORM_RESOURCE.id,
      at: authoritativeTimeValue(time),
      action,
    });
  const grants = {
    vault: await grant(gates.vault),
    device_authorization: await grant(gates.device_authorization),
    account_authenticator: await grant(gates.account_authenticator),
    realm_discussion_classification: await grant(gates.realm_discussion_classification),
    realm_book_labels: await grant(gates.realm_book_labels),
    economy: await grant(gates.economy),
    platform_agent: await grant(gates.platform_agent),
    interactive_post_read: await grant(gates.interactive_post_read),
    interactive_post_run: await grant(gates.interactive_post_run),
    interactive_post_author: await grant(gates.interactive_post_author),
    interactive_post_review: await grant(gates.interactive_post_review),
  };
  const visible: AdminAccount = {
    accountId,
    kind: account.automated ? 'automated' : account.kind,
    handle: account.handle,
    state: account.state,
    governor,
    fenced: account.fenced,
    grants: {
      vault: !!grants.vault,
      device_authorization: !!grants.device_authorization,
      account_authenticator: !!grants.account_authenticator,
      realm_discussion_classification: !!grants.realm_discussion_classification,
      realm_book_labels: !!grants.realm_book_labels,
      economy: !!grants.economy,
      platform_agent: !!grants.platform_agent,
      interactive_post_read: !!grants.interactive_post_read,
      interactive_post_run: !!grants.interactive_post_run,
      interactive_post_author: !!grants.interactive_post_author,
      interactive_post_review: !!grants.interactive_post_review,
    },
    revision: createHash('sha256')
      .update(JSON.stringify([accountId, account, governor, grants]))
      .digest('base64url'),
  };
  return { visible, grants, accountTransaction: account.transactionId };
}

/** Restrict the existing command surface. Authority remains with the native role and action evaluators. */
export function createPlatformAdmin(deps: {
  pool: Pool;
  access: Access;
  grants: ReturnType<typeof createGrantCommands>;
  cursorKeys: KeyRing;
  accessTokenForProof: AuthSessionPort['internal']['accessTokenForProof'];
}): PlatformAdmin {
  const { pool, access, cursorKeys } = deps;
  const clock = accessClock(access);
  const { suspend } = createSuspensionCommands({ pool, access, clock });
  const { reinstate } = createReinstatementCommands({ pool, access, clock });

  return async ({ human, request, deadline: limit }) => {
    const viewerId = human.account_id;
    const route = routeOf(viewerId);
    if (
      route === null ||
      !isAdminRequest(request) ||
      !isInteractiveAuthenticationMethods(human.amr) ||
      ('viewerId' in request && request.viewerId !== viewerId)
    )
      throw new AuthBindingDeniedError();
    const expiresAt = (human.auth_time + ADMIN_FRESH_SECONDS) * 1000;
    const discover = request.operation === 'discover';
    const deadline = discover ? limit : Math.min(limit, expiresAt);
    const context = { pool, deadline };
    const assertFresh = () => {
      if (!discover && !freshPlatformAdmin(human, Date.now() / 1000)) throw new AuthBindingDeniedError();
      requireAccessDeadline(deadline);
    };
    assertFresh();

    async function inspect<T>(
      actor: AccountActor | null,
      read: (client: AccessClient, time: AuthoritativeTime) => Promise<T>,
    ) {
      const time = await withManagementReadConnection(pool, deadline, (client) => mintReadTime(client, clock, pool));
      try {
        const check = actor && (await accessCheck(access, actor, auditAction, PLATFORM_RESOURCE, { ...context, time }));
        return await withManagementReadSnapshot(pool, deadline, async (client) => {
          await requireHome(client, PLATFORM_RESOURCE.route);
          await requireHome(client, route!);
          const viewer = await accountRead.run(client, { route: route!, account_id: viewerId });
          if (
            viewer?.kind !== 'actor' ||
            viewer.automated ||
            viewer.state !== 'active' ||
            viewer.fenced ||
            BigInt(viewer.minimumAuthnEpoch) !== BigInt(human.authn_epoch) ||
            !(await holdsGovernance(client, time, viewerId)) ||
            (check && !(await check(client, time)))
          )
            throw new AuthBindingDeniedError();
          return read(client, time);
        });
      } finally {
        releaseOperationalTime(time);
      }
    }

    const current = async () => undefined;
    if (request.operation === 'discover') {
      // The transport owns the live human proof. This check confers no administration capability.
      await inspect(null, current);
      return { operation: 'discover', viewerId };
    }
    const actor = await access.authenticate(await deps.accessTokenForProof(human), context);
    if (
      actor.kind !== 'account' ||
      actor.accountId !== viewerId ||
      actor.requestedBy !== null ||
      actor.clientId !== human.client_id ||
      actor.authnEpoch !== human.authn_epoch ||
      JSON.stringify(actor.scopes) !== JSON.stringify(human.scope)
    )
      throw new AuthBindingDeniedError();

    try {
      if (request.operation === 'session') {
        await inspect(actor, current);
        assertFresh();
        return { operation: 'session', viewerId, expiresAt };
      }
      if (request.operation === 'audit') {
        await inspect(actor, current);
        const { items, next } = await readStaffAudit(
          { pool, access, clock, cursorKeys },
          actor,
          {
            ...(request.targetId && { targetId: request.targetId }),
            ...(request.cursor && { cursor: request.cursor }),
            limit: 20,
          },
          deadline,
        );
        await inspect(actor, current);
        assertFresh();
        return {
          operation: 'audit',
          viewerId,
          next,
          items: items.map(({ actorId, targetId, action, at, permissions, omitted, result }) => ({
            actorId,
            targetId,
            action,
            at,
            permissions,
            omitted,
            result,
          })),
        };
      }
      const identity = request.operation === 'lookup' ? request.identity : request.accountId;
      const review = await inspect(actor, (client, time) => reviewAccount(client, time, identity));
      if (request.operation === 'lookup') {
        await inspect(actor, current);
        assertFresh();
        return { operation: 'lookup', viewerId, account: review?.visible ?? null };
      }
      if (!review || review.visible.accountId !== request.accountId || review.visible.revision !== request.revision)
        throw new AdminReviewChanged();
      const { visible, accountTransaction } = review;
      const { key, accountId, operation } = request;
      // A replaced or retired Auth session cannot consume advice from the preceding read.
      await deps.accessTokenForProof(human);
      assertFresh();
      let transactionId: string;
      if ('product' in request) {
        const { product } = request;
        const existing = review.grants[product];
        if (operation === 'grant' && (visible.kind !== 'actor' || visible.state !== 'active' || visible.fenced))
          throw new AuthBindingDeniedError();
        if (operation === 'revoke' && product === ACCOUNT_AUTHENTICATOR_GATE) throw new AuthBindingDeniedError();
        if (!!existing !== (operation === 'revoke')) throw new AdminReviewChanged();
        const change = operation === 'grant' ? deps.grants.create : deps.grants.revoke;
        ({ transactionId } = await change(
          {
            ...context,
            actor,
            adminReview: { accountTransaction, ...(existing && { grantTransaction: existing.transactionId }) },
          },
          {
            key,
            resource: PLATFORM_RESOURCE,
            subject: { kind: 'account', id: accountId },
            actions: [gates[product]],
            valid: existing?.interval ?? '(,)',
          },
        ));
      } else {
        if (viewerId === accountId || (operation === 'suspend' && (visible.governor || visible.fenced)))
          throw new AuthBindingDeniedError();
        if (
          (operation === 'suspend' && visible.state !== 'active') ||
          (operation === 'reinstate' && (visible.state !== 'suspended' || !visible.fenced))
        )
          throw new AdminReviewChanged();
        const change = operation === 'suspend' ? suspend : reinstate;
        ({ transactionId } = await change(
          { ...context, actor, adminReview: { accountTransaction } },
          { key, accountId, reason: request.reason },
        ));
      }
      return { operation: 'changed', viewerId, accountId, transactionId };
    } catch (error) {
      if (error instanceof GrantDeniedError || (error instanceof ProblemError && error.code === 'forbidden'))
        throw new AuthBindingDeniedError();
      if (
        error instanceof ReinstatementNotAppliedError ||
        error instanceof IdempotencyConflictError ||
        (error instanceof ProblemError && error.code === 'invalid_cursor') ||
        (error instanceof Error && 'code' in error && ['23505', '23P01'].includes(String(error.code)))
      )
        throw new AdminReviewChanged();
      throw error;
    }
  };
}
