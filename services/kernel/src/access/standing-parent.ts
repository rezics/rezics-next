import { requireAccessDeadline } from './unavailable.ts';
import { accessEvidence } from './evidence.ts';
import { createHash } from 'node:crypto';
import {
  principalCommandIdentity,
  runCommand,
  authoritativeTimeValue,
  type CommandAuthorization,
} from '../command/command.ts';
import { accessCheck, type Access, type AccessCheck } from './check.ts';
import {
  bindCommandHistoryEvidence,
  commandHistoryIdentityAccounts,
  declareCommandHistory,
} from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { isPlatformResource } from './governance-reach.ts';
import { partitionOf } from '../route/route.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { validActions, validResource, type GrantCommandContext } from './grant-command.ts';
import type { ParentAnchor } from './parent-creation.ts';
import install from './standing-parent-install.sql';
import readInstallation from './standing-parent-installed.sql';
import { deadlineClient } from './deadline.ts';

type Installation = {
  access: Access;
  parent: ParentAnchor;
  authority: CommandAuthorization;
  context: GrantCommandContext;
  actions: readonly string[];
};

/** These trusted product installers have no Account subject. All other
 * standing grants retain their own attribution and receipt contract. */
function fixedSetup(input: Installation, actions: readonly string[]) {
  const { actor } = input.context;
  if (
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    actor.scopes.length !== 0 ||
    actor.authnEpoch !== 1 ||
    !isPlatformResource(input.parent.resource)
  )
    return false;
  if (actor.accountId === '00000000-0000-8000-8000-000000000001')
    return (
      actor.clientId === 'semantic-setup' &&
      input.authority.action === 'semantic.setup' &&
      actions.length === 2 &&
      actions[0] === 'statement:propose' &&
      actions[1] === 'subject:create'
    );
  if (actor.clientId !== 'content-setup' || input.authority.action !== 'content.setup' || actions.length !== 1)
    return false;
  switch (actor.accountId) {
    case '00000000-0000-8000-8000-000000000002':
      return actions[0] === 'reaction:set';
    case '00000000-0000-8000-8000-000000000003':
      return actions[0] === 'report:create';
    case '00000000-0000-8000-8000-000000000004':
      return actions[0] === 'thread:create';
    default:
      return false;
  }
}

export function installStandingParentGrant(input: Installation) {
  return installParent(input, 'access.standing-parent.install');
}

/** The recorded governor delegates the standing organization action. Other
 * installations use product-specific service identities and distinct keys. */
export function installGovernanceStandingParentGrant(input: Omit<Installation, 'actions'>) {
  return installParent({ ...input, actions: ['organization:create'] }, 'access.standing-parent.governance');
}

/** Narrow, one-time trusted setup. The owning module supplies the real parent
 * port and an already validated, parent-bound command authority from its initial
 * setup workflow. These are service capabilities, never request JSON/env flags.
 * Delegated actions are additionally checked through Access; normal owner
 * administration uses createGrantCommands, including subsequent revocation.
 * The durable marker prevents reinstall even after grants are removed. The fixed
 * receipt replays setup atomically without acquiring continuing bootstrap power.
 */
async function installParent(
  input: Installation,
  requestedKind: 'access.standing-parent.install' | 'access.standing-parent.governance',
) {
  const { access, authority, context } = input;
  const parent = Object.freeze({ ...input.parent.resource });
  const actions = [...new Set(input.actions)].sort();
  const kind =
    requestedKind === 'access.standing-parent.install' && fixedSetup(input, actions)
      ? 'access.standing-parent.setup'
      : requestedKind;
  const { actor, pool, deadline } = context;
  if (
    actor.kind !== 'account' ||
    !validResource(parent) ||
    !validActions(actions) ||
    authority.resource.route !== parent.route ||
    authority.resource.id !== parent.id
  )
    throw new GrantDeniedError();
  const checks: AccessCheck[] = [];
  for (const action of actions) checks.push(await accessCheck(access, actor, action, parent, context));
  const validate = input.parent.validate.bind(input.parent);
  const authorization: CommandAuthorization = {
    action: authority.action,
    resource: parent,
    denied: () => new GrantDeniedError(),
    ...(authority.prepare ? { prepare: authority.prepare.bind(authority) } : {}),
    async authorize(tx, attempt, evidence) {
      requireAccessDeadline(deadline);
      if (
        (await authority.authorize(tx, attempt, evidence)) !== 'execute' ||
        !(await accessEvidence(
          () => validate(tx, attempt.time),
          () => new GrantDeniedError(),
          deadline,
        ))
      )
        throw new GrantDeniedError();
      for (const check of checks) if (!(await check(tx, attempt.time))) throw new GrantDeniedError();
      return 'execute';
    },
  };
  return runCommand(
    pool,
    {
      partition: partitionOf(parent.route),
      deadline,
      ...principalCommandIdentity(actor),
      authorization,
      receipt: {
        kind,
        key: parent.id,
        digest: createHash('sha256')
          .update(JSON.stringify([parent, actions]))
          .digest(),
      },
    },
    async (tx, command) => {
      if (kind === 'access.standing-parent.setup') {
        if (commandHistoryIdentityAccounts(tx).length) throw new GrantDeniedError();
        bindCommandHistoryEvidence(tx, []);
        await declareCommandHistory(tx, kind, {
          response: { artifactType: 'command-receipt/v1', accounts: [] },
          events: [{ artifactType: 'outbox-event/v1', accounts: [] }],
        });
      } else if (kind === 'access.standing-parent.governance') {
        const accounts = commandHistoryIdentityAccounts(tx);
        if (
          !isPlatformResource(parent) ||
          actor.clientId !== 'governance-bootstrap' ||
          actor.requestedBy !== null ||
          accounts.length !== 1 ||
          accounts[0]!.accountId !== actor.accountId ||
          accounts[0]!.roles !== ACCOUNT_ROLE_BITS.subject
        )
          throw new GrantDeniedError();
        await declareCommandHistory(tx, kind, {
          response: { artifactType: 'command-receipt/v1', accounts },
          events: [{ artifactType: 'outbox-event/v1', accounts }],
        });
      }
      const rows = await install.run(tx, {
        route: parent.route,
        resource_id: parent.id,
        actions,
        at: authoritativeTimeValue(command.time),
        transaction_id: command.transactionId,
      });
      if (rows.length !== actions.length) throw new GrantDeniedError();
      const value = { resource: parent, actions };
      return {
        value,
        events: [{ type: 'com.rezics.access.standing-parent.installed.v1', subject: parent.id, data: value }],
      };
    },
  );
}

/** Process startup needs the durable installation, including a grant that was later revoked. */
export async function ensureStandingParentGrant(
  input: Parameters<typeof installStandingParentGrant>[0],
): Promise<void> {
  const { route, id } = input.parent.resource;
  const client = deadlineClient(input.context.pool, input.context.deadline);
  const key = { route, resource_id: id, actions: [...new Set(input.actions)].sort() };
  const installed = async () => (await readInstallation.run(client, key)).installed;
  if (await installed()) return;
  try {
    await installStandingParentGrant(input);
  } catch (error) {
    // Two startups can both observe an empty marker. The winner commits its grants and marker together.
    const conflict = error as { code?: string; constraint?: string } | null;
    if (
      conflict?.code !== '23505' ||
      conflict.constraint !== 'standing_parent_installation_pkey' ||
      !(await installed())
    )
      throw error;
  }
}
