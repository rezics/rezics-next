import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { authoritativeTimeValue, runCommand, type CommandAuthorization } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { bindCommandHistoryEvidence, declareEventHistory } from '../history/application/index.ts';
import { routeOf } from '../route/route.ts';
import accountRead from './bootstrap-governance-account.sql';
import bootstrapRead from './bootstrap-governance-read.sql';
import install from './bootstrap-governance-install.sql';
import { readAccount } from './account-data.ts';
import { createAccess } from './permission.ts';
import { installGovernanceStandingParentGrant } from './standing-parent.ts';
import { lifecycleRoles } from './lifecycle-history.ts';
import type { AccountActor } from '../request/access.ts';
import { PLATFORM_RESOURCE } from './governance-reach.ts';
import { deadlineFor } from '../request/deadline.ts';
import createGrant from './grant-create.sql';

export { PLATFORM_RESOURCE } from './governance-reach.ts';

export const PLATFORM_GOVERNANCE_ROLE = 'platform.governance';
export const BOOTSTRAP_GOVERNANCE_DEADLINE_MS = 10_000;

export class BootstrapGovernanceUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('Operator governance bootstrap is unavailable', options);
    this.name = 'BootstrapGovernanceUnavailableError';
  }
}

export type BootstrapGovernanceResult = {
  accountId: string;
  role: typeof PLATFORM_GOVERNANCE_ROLE;
  resource: typeof PLATFORM_RESOURCE;
  replayed: boolean;
};

/** Local fixture grants are recorded by native commands after governance is established. */
export async function bootstrapLocalReviewedPersonMerge(pool: Pool, accountId: string) {
  if (routeOf(accountId) === null) throw new BootstrapGovernanceUnavailableError();
  const deadline = deadlineFor(BOOTSTRAP_GOVERNANCE_DEADLINE_MS);
  const value = {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account' as const, id: accountId },
    actions: ['subject:merge', 'gate:subject_identity'] as const,
  };
  const authorization: CommandAuthorization = {
    action: 'access:grant',
    resource: PLATFORM_RESOURCE,
    denied: () => new BootstrapGovernanceUnavailableError(),
    async authorize(tx) {
      const current = await bootstrapRead.run(tx, {
        route: PLATFORM_RESOURCE.route,
        resource_id: PLATFORM_RESOURCE.id,
      });
      if (!current?.global || !current.bootstrapped || current.account_id !== accountId)
        throw new BootstrapGovernanceUnavailableError();
      return 'execute';
    },
  };
  const digest = createHash('sha256').update(JSON.stringify(value)).digest();
  await runCommand(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: accountId },
      partition: 0,
      deadline,
      authorization,
      receipt: {
        kind: 'access.local-catalogue.reviewed-person-merge',
        key: accountId,
        digest,
      },
    },
    async (tx, { transactionId, time }) => {
      const valid = `[${authoritativeTimeValue(time)},)`;
      const rows = await createGrant.run(tx, {
        route: PLATFORM_RESOURCE.route,
        resource_id: PLATFORM_RESOURCE.id,
        subject_kind: 'identity',
        subject_id: accountId,
        subject_role: '',
        actions: [...value.actions],
        valid,
        transaction_id: transactionId,
      });
      if (rows.length !== value.actions.length) throw new BootstrapGovernanceUnavailableError();
      return {
        value: { ...value, valid },
        events: [
          { type: 'com.rezics.access.grant.create.v1', subject: PLATFORM_RESOURCE.id, data: { ...value, valid } },
        ],
      };
    },
  );
  return value;
}

// Private control flow ends the native read transaction without a receipt,
// partition fence or event. It cannot be supplied as an authorization capability.
class AlreadyBootstrapped extends Error {}

/** Deployment-only authority. No HTTP actor, fabricated principal, or reusable
 * authorization switch exists. Account evidence is prepared on its own anchor
 * at each native attempt's T and released before checking out Global.
 */
export async function bootstrapGovernance(pool: Pool, accountId: string): Promise<BootstrapGovernanceResult> {
  const route = routeOf(accountId);
  if (route === null) throw new BootstrapGovernanceUnavailableError();
  const value: Omit<BootstrapGovernanceResult, 'replayed'> = {
    accountId,
    role: PLATFORM_GOVERNANCE_ROLE,
    resource: PLATFORM_RESOURCE,
  };
  const deadline = deadlineFor(BOOTSTRAP_GOVERNANCE_DEADLINE_MS);
  const authorization: CommandAuthorization = {
    action: 'access:grant',
    resource: PLATFORM_RESOURCE,
    denied: () => new BootstrapGovernanceUnavailableError(),
    async prepare(attempt) {
      const at = authoritativeTimeValue(attempt.time);
      const account = await withConnection(pool, (client) =>
        accountRead.run(client, { route, account_id: accountId, at }),
      );
      if (!account?.eligible || Date.now() >= deadline) throw new BootstrapGovernanceUnavailableError();
    },
    async authorize(tx) {
      const current = await bootstrapRead.run(tx, {
        route: PLATFORM_RESOURCE.route,
        resource_id: PLATFORM_RESOURCE.id,
      });
      if (!current?.global) throw new BootstrapGovernanceUnavailableError();
      if (current.bootstrapped) {
        if (current.account_id !== accountId) throw new BootstrapGovernanceUnavailableError();
        throw new AlreadyBootstrapped();
      }
      return 'execute';
    },
  };
  // A concurrent unique-key insert may report 23505 before core's serializable
  // fence detects the conflict. Re-enter the native executor to read the winner;
  // all other failures are closed, and every failed attempt rolls back completely.
  let replayed = false;
  for (let conflict = 0; conflict < 3; conflict++) {
    try {
      await runCommand(
        pool,
        { maintenance: true, partition: 0, deadline, authorization },
        async (tx, { transactionId }) => {
          // The checked deployment target is the only account on this audit.
          // Maintenance has no authenticated actor or attributed write basis.
          const accounts = lifecycleRoles({ subject: accountId });
          bindCommandHistoryEvidence(tx, accounts);
          await declareEventHistory(tx, [{ artifactType: 'outbox-event/v1', accounts }]);
          const installed = await install.run(tx, {
            route: PLATFORM_RESOURCE.route,
            resource_id: PLATFORM_RESOURCE.id,
            account_id: accountId,
            role: PLATFORM_GOVERNANCE_ROLE,
            transaction_id: transactionId,
          });
          if (!installed) throw new BootstrapGovernanceUnavailableError();
          return {
            value,
            events: [
              { type: 'com.rezics.access.governance.bootstrapped.v1', subject: PLATFORM_RESOURCE.id, data: value },
            ],
          };
        },
      );
      break;
    } catch (error) {
      if (error instanceof AlreadyBootstrapped) {
        replayed = true;
        break;
      }
      if (conflict < 2 && typeof error === 'object' && error !== null && 'code' in error && error.code === '23505')
        continue;
      throw error instanceof BootstrapGovernanceUnavailableError
        ? error
        : new BootstrapGovernanceUnavailableError({ cause: error });
    }
  }
  // Separate durable installation lets an interrupted deployment resume without
  // restoring a revoked grant. The real governance role must delegate the action.
  for (let conflict = 0; conflict < 3; conflict++) {
    try {
      const account = await readAccount(pool, route, accountId);
      if (!account) throw new BootstrapGovernanceUnavailableError();
      const actor: AccountActor = {
        kind: 'account',
        accountId,
        clientId: 'governance-bootstrap',
        requestedBy: null,
        scopes: ['organization:create'],
        authnEpoch: Number(account.minimumAuthnEpoch),
      };
      const access = createAccess({
        actions: new Map([['organization:create', { anonymous: false }]]),
        accountEvidence: () => account,
      });
      await installGovernanceStandingParentGrant({
        access,
        context: { pool, deadline, actor },
        parent: {
          resource: PLATFORM_RESOURCE,
          async validate(tx) {
            return !!(await bootstrapRead.run(tx, { route: 0, resource_id: PLATFORM_RESOURCE.id }))?.global;
          },
        },
        authority: {
          ...authorization,
          async authorize(tx) {
            const current = await bootstrapRead.run(tx, { route: 0, resource_id: PLATFORM_RESOURCE.id });
            if (!current?.global || current.account_id !== accountId) throw new BootstrapGovernanceUnavailableError();
            if (current.organization_installed) throw new AlreadyBootstrapped();
            bindCommandHistoryEvidence(tx, lifecycleRoles({ subject: current.account_id }));
            return 'execute';
          },
        },
      });
      return { ...value, replayed };
    } catch (error) {
      if (error instanceof AlreadyBootstrapped) return { ...value, replayed };
      if (conflict < 2 && typeof error === 'object' && error !== null && 'code' in error && error.code === '23505')
        continue;
      throw error instanceof BootstrapGovernanceUnavailableError
        ? error
        : new BootstrapGovernanceUnavailableError({ cause: error });
    }
  }
  throw new BootstrapGovernanceUnavailableError();
}
