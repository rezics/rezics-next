import type { EmailChangeBarrierProof } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import type { Access, AccountActor, ActionCatalogue } from '../request/access.ts';
import type { CommandAttempt } from '../command/command.ts';
import { deadlineFor } from '../request/deadline.ts';
import { createAccess as createPermissionAccess } from './permission.ts';
import { accessCheck } from './check.ts';
import { commandAccessContext } from './command-admission.ts';
import { resourceRoleCatalogue } from './resource-roles.ts';
import { accessClock } from './access-clock.ts';
import { readAccount } from './account-data.ts';
import { routeOf } from '../route/route.ts';
import { LifecycleDeniedError } from './contract/errors.ts';
import type { EmailChangeManagement } from './lifecycle.ts';

function allowed(value: unknown): asserts value {
  if (!value) throw new LifecycleDeniedError();
}
const roleKey = (access: Access) => {
  const roles = resourceRoleCatalogue(access);
  const sort = (a: [string, unknown], b: [string, unknown]) => a[0].localeCompare(b[0]);
  return roles && JSON.stringify([[...roles.roles].sort(sort), [...roles.types].sort(sort)]);
};

/** Restores only Auth's immutable, native-session-proven principal. This is the
 * existing permission evaluator, not an Auth scope check or a second policy.
 * Preparation releases its read connections before lifecycle locks the account;
 * the same final evidence check runs on that command transaction.
 */
export function createEmailChangeManagement(config: { pool: Pool; access: Access; actions: ActionCatalogue }) {
  const permission = createPermissionAccess({
    actions: new Map([...config.actions, ['gate:any', { anonymous: false }]]),
    accountEvidence: (_actor, context) => context.account,
    clock: accessClock(config.access),
  });
  const compatible = roleKey(config.access) === roleKey(permission);
  return (proof: EmailChangeBarrierProof): EmailChangeManagement => {
    const principal = proof.principal && structuredClone(proof.principal);
    const prepared = new WeakMap<object, { attempt: CommandAttempt; check: Awaited<ReturnType<typeof accessCheck>> }>();
    return {
      async prepare(attempt) {
        // A differently mounted role catalogue is unavailable, never broadened.
        if (!compatible) throw new Error('Email change native role catalogue unavailable');
        allowed(
          principal &&
            principal.accountId === proof.accountId &&
            principal.requestedBy === null &&
            principal.authnEpoch === proof.previousEpoch &&
            typeof principal.clientId === 'string' &&
            principal.clientId.length > 0 &&
            principal.clientId.length <= 1024 &&
            Array.isArray(principal.scopes) &&
            principal.scopes.length <= 4096 &&
            principal.scopes.every((scope) => typeof scope === 'string' && scope.length > 0 && scope.length <= 256),
        );
        const actor: AccountActor = Object.freeze({
          kind: 'account',
          ...principal,
          scopes: Object.freeze([...principal.scopes]),
        });
        const route = routeOf(proof.accountId);
        allowed(route !== null);
        const account = await readAccount(config.pool, route, proof.accountId);
        allowed(
          account &&
            account.kind === 'actor' &&
            account.state === 'active' &&
            !account.fenced &&
            account.operatorAccountId === null &&
            account.minimumAuthnEpoch === BigInt(proof.previousEpoch),
        );
        const context = {
          ...commandAccessContext({ pool: config.pool, deadline: deadlineFor(3_000) }, attempt),
          account,
        };
        const check = await accessCheck(permission, actor, 'account:manage', { route, id: proof.accountId }, context);
        const token = Object.freeze({});
        prepared.set(token, { attempt, check });
        return token;
      },
      async authorize(tx, attempt, token) {
        const entry = prepared.get(token);
        prepared.delete(token);
        allowed(entry && entry.attempt === attempt && (await entry.check(tx, attempt.time)));
      },
    };
  };
}
