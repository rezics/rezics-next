import { createHash } from 'node:crypto';
import {
  ACCOUNT_AUTHENTICATOR_GATE,
  AUTH_MANAGEMENT_SCOPES,
  isInteractiveAuthenticationMethods,
  type AuthenticatorAccess,
  type AuthenticatorFloorRequest,
  type SessionProof,
} from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { authoritativeTimeValue, releaseOperationalTime, runCommand, type CommandAttempt } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Access, AccessContext, AccountActor, ActionCatalogue } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { accessClock } from './access-clock.ts';
import { readAccount, readAccountCommandState } from './account-data.ts';
import { AuthBindingDeniedError } from './auth-bindings.ts';
import { GLOBAL_CONTEXT, readExplicitExposureGrant, requireExposurePartition } from './gates/catalogue.ts';
import { requireAccessDeadline } from './unavailable.ts';
import { accessCheck } from './check.ts';
import { commandAccessContext } from './command-admission.ts';
import { withManagementReadSnapshot } from './management-read-connection.ts';
import { readNativeAccessTime } from './native-time.ts';
import { createAccess as createPermissionAccess } from './permission.ts';

export function createAuthenticatorAccess(config: {
  pool: Pool;
  access: Access;
  actions: ActionCatalogue;
  verify(input: AuthenticatorFloorRequest): Promise<boolean>;
}): AuthenticatorAccess {
  const { pool, access } = config;
  const clock = accessClock(access);
  const action = AUTH_MANAGEMENT_SCOPES.security[0];
  const management = createPermissionAccess({
    actions: config.actions,
    accountEvidence: (_actor, context) => context.account,
    clock,
  });
  async function managementCheck(proof: SessionProof, context: AccessContext, attempt?: CommandAttempt) {
    const route = routeOf(proof.account_id);
    if (route === null || !proof.scope.includes(action) || !isInteractiveAuthenticationMethods(proof.amr)) return null;
    const account = await withBoundedReadConnection(pool, context.deadline, (connection) =>
      readAccount(connection, route, proof.account_id),
    );
    if (
      account?.kind !== 'actor' ||
      account.state !== 'active' ||
      account.fenced ||
      account.minimumAuthnEpoch !== BigInt(proof.authn_epoch)
    )
      return null;
    const actor: AccountActor = Object.freeze({
      kind: 'account',
      accountId: proof.account_id,
      clientId: proof.client_id,
      scopes: Object.freeze([...proof.scope]),
      requestedBy: null,
      authnEpoch: proof.authn_epoch,
    });
    const preparation = { ...context, account };
    return accessCheck(
      management,
      actor,
      action,
      { route, id: proof.account_id },
      attempt ? commandAccessContext(preparation, attempt) : preparation,
    );
  }
  return {
    async admit(accountId, epoch, deadline) {
      const route = routeOf(accountId);
      if (route === null || !Number.isSafeInteger(epoch) || epoch < 1) return false;
      const at = clock().toISOString();
      return withManagementReadSnapshot(pool, deadline, async (connection) => {
        for (const home of new Set([partitionOf(GLOBAL_CONTEXT.route), partitionOf(route)]))
          await requireExposurePartition(connection, home);
        const account = await readAccountCommandState(connection, route, accountId);
        return (
          account?.kind === 'actor' &&
          account.state === 'active' &&
          !account.fenced &&
          account.minimumAuthnEpoch === BigInt(epoch) &&
          (await readExplicitExposureGrant(connection, ACCOUNT_AUTHENTICATOR_GATE, accountId, at))
        );
      });
    },
    async manage(proof, deadline) {
      const context = { pool, deadline };
      const time = await readNativeAccessTime(context, clock);
      try {
        const check = await managementCheck(proof, { ...context, time });
        return check ? await withManagementReadSnapshot(pool, deadline, (client) => check(client, time)) : false;
      } finally {
        releaseOperationalTime(time);
      }
    },
    async advance(input) {
      const { proof, operationId, deadline } = input;
      const { account_id: accountId, authn_epoch: previous } = proof;
      const route = routeOf(accountId);
      const denied = () => new AuthBindingDeniedError();
      if (
        route === null ||
        !Number.isSafeInteger(previous) ||
        previous < 1 ||
        previous >= 2147483647 ||
        !/^[0-9a-f-]{36}$/.test(operationId) ||
        !isInteractiveAuthenticationMethods(proof.amr) ||
        !proof.scope.includes(AUTH_MANAGEMENT_SCOPES.security[0])
      )
        throw denied();
      requireAccessDeadline(deadline);
      const digest = createHash('sha256')
        .update(JSON.stringify(['authenticator-floor', accountId, previous, operationId]))
        .digest();
      const outcome = await runCommand(
        pool,
        {
          partition: partitionOf(route),
          clock,
          deadline,
          basis: { actorAccountId: accountId, clientId: proof.client_id, requestedBy: null },
          authorization: {
            action: 'authenticator-floor',
            resource: { route, id: accountId },
            denied,
            async prepare(attempt) {
              if (!(await config.verify(input))) return null;
              return managementCheck(proof, { pool, deadline }, attempt);
            },
            async authorize(tx, attempt, check) {
              if (typeof check !== 'function' || !(await check(tx, attempt.time))) throw denied();
              const at = authoritativeTimeValue(attempt.time);
              await requireExposurePartition(tx, partitionOf(GLOBAL_CONTEXT.route));
              const grant = await tx.query(
                `SELECT 1 FROM access.resource_grant
                 WHERE route=0 AND resource_id=$1 AND subject_kind='identity' AND subject_id=$2 AND subject_role=''
                 AND action=$3 AND valid @> $4::timestamptz FOR SHARE`,
                [GLOBAL_CONTEXT.id, accountId, `gate:${ACCOUNT_AUTHENTICATOR_GATE}`, at],
              );
              if (grant.rowCount !== 1) throw denied();
              return 'execute';
            },
          },
          receipt: {
            actorAccountId: accountId,
            kind: 'access.authenticator-floor',
            key: `${route}:${operationId}`,
            digest,
          },
        },
        async (tx, command) => {
          const advanced = (
            await tx.query<{ minimum_authn_epoch: string }>(
              `UPDATE access.account SET minimum_authn_epoch=minimum_authn_epoch+1,transaction_id=$4
               WHERE route=$1 AND account_id=$2 AND kind='actor' AND state='active' AND NOT authn_fenced
               AND minimum_authn_epoch=$3 RETURNING minimum_authn_epoch::text`,
              [route, accountId, previous, command.transactionId],
            )
          ).rows[0];
          if (!advanced) throw denied();
          return {
            value: { accountId, receiptId: newId(route), minimumAuthnEpoch: Number(advanced.minimum_authn_epoch) },
            events: [
              { type: 'com.rezics.access.authenticator-floor-advanced.v1', subject: accountId, data: { accountId } },
            ],
          };
        },
      );
      return outcome.value;
    },
  };
}
