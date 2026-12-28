import { readCalendarDate } from '@rezics/filter';
import {
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccountActor } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { GLOBAL_CONTEXT_RESOURCE as PLATFORM_RESOURCE } from '../../semantic/contract/global-context.ts';
import { accessCheck, accessCommandAuthorization, lockAccountAuthority, readAccount } from '../access-port.ts';
import type { Sources } from '../benchmark-shared/disclosure.ts';
import type { KnowledgeCommandContext } from '../knowledge-model.ts';
import { snapshot } from '../reads.ts';
import { listHeld, readUsage, resolveHeld } from './usage.ts';
import type { Resolution, Review } from './usage-schemas.ts';

export const reviewAction = 'benchmark:reconcile';
const denied = () => new ProblemError('forbidden');

function accountRoute(actor: AccountActor, operator: boolean) {
  const route = routeOf(actor.accountId);
  if (route === null || !actor.scopes.includes(operator ? reviewAction : 'account:read')) throw denied();
  if (!Number.isSafeInteger(actor.authnEpoch) || actor.authnEpoch < 1) throw denied();
  if (operator && actor.requestedBy !== null) throw denied();
  return route;
}

async function currentAccount(db: CommandTransaction, actor: AccountActor, route: number, operator: boolean) {
  const account = await readAccount(db, route, actor.accountId);
  if (
    account?.kind !== 'actor' ||
    account.state !== 'active' ||
    account.fenced ||
    account.minimumAuthnEpoch > BigInt(actor.authnEpoch) ||
    (operator && account.operatorAccountId !== null)
  )
    throw denied();
}

function beforeDay(before?: string) {
  if (before === undefined) return;
  const date = readCalendarDate(before);
  if (!date?.day || date.year < 1) throw new ProblemError('invalid_request');
  return before;
}

export async function accountUsage(
  deps: Sources,
  actor: AccountActor,
  accountId: string,
  deadline: number,
  before?: string,
) {
  if (actor.accountId !== accountId) throw new ProblemError('not_found');
  const route = accountRoute(actor, false);
  const check = await accessCheck(
    deps.access,
    actor,
    'account:read',
    { route, id: accountId },
    { pool: deps.pool, deadline },
  );
  return snapshot(deps, PLATFORM_RESOURCE.id, { deadline }, async (db) => {
    await currentAccount(db, actor, route, false);
    if (!(await check(db))) throw denied();
    return readUsage(db, accountId, beforeDay(before));
  });
}

export async function reviewUsage(
  deps: Sources,
  actor: AccountActor,
  deadline: number,
  page: { before?: string; after?: string },
) {
  const route = accountRoute(actor, true);
  const check = await accessCheck(deps.access, actor, reviewAction, PLATFORM_RESOURCE, { pool: deps.pool, deadline });
  return snapshot(deps, PLATFORM_RESOURCE.id, { deadline }, async (db) => {
    await currentAccount(db, actor, route, true);
    if (!(await check(db))) throw denied();
    const usage = await readUsage(db, null, beforeDay(page.before));
    return { usage, review: await listHeld(db, page.after) };
  });
}

export async function reconcileUsage(
  deps: Sources,
  actor: AccountActor,
  decision: Omit<Review, 'operatorId'>,
  { deadline, idempotencyKey }: KnowledgeCommandContext,
) {
  const route = accountRoute(actor, true);
  const parent = await accessCommandAuthorization(
    deps.access,
    actor,
    reviewAction,
    PLATFORM_RESOURCE,
    { pool: deps.pool, deadline },
    denied,
  );
  const authorization: CommandAuthorization = {
    ...parent,
    async authorize(tx, attempt, proof) {
      // Recheck direct authority and hold the operator row through replay or settlement.
      if (!(await lockAccountAuthority(tx, route, actor.accountId))) throw denied();
      await currentAccount(tx, actor, route, true);
      if ((await parent.authorize(tx, attempt, proof)) !== 'execute') throw denied();
      return 'execute';
    },
  };
  const kind = 'content.benchmark.reconcile';
  return runCommand<Resolution>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(PLATFORM_RESOURCE.route),
      deadline,
      authorization,
      receipt: { kind, key: idempotencyKey, digest: requestDigest(kind, actor, decision) },
    },
    async (tx) => ({
      value: await resolveHeld(tx, { ...decision, operatorId: actor.accountId }),
      events: [{ type: 'com.rezics.content.benchmark.reconciled.v1', data: {} }],
    }),
  );
}
