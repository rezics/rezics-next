import type { PageCommand } from '@rezics/blog';
import { authoritativeTimeValue, type CommandAuthorization, type CommandTransaction } from '../../command/command.ts';
import type { AccountActor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { accessCommandAuthorization, lockKnowledgeRevisionAccounts, readAccountCommandState } from '../access-port.ts';
import { ContentForbiddenError } from '../command-errors.ts';
import type { KnowledgeDependencies } from '../knowledge-model.ts';
import { deny, missing, observePage, query, requireRole, type PageWrite } from './operation.ts';
import closed from '../knowledge-account-closed.sql';
import lock from './lock.sql';
import share from './share.sql';
import organization from './organization.sql';

export async function currentViewer(tx: CommandTransaction, actor: AccountActor): Promise<boolean> {
  const route = routeOf(actor.accountId);
  if (route === null || !Number.isSafeInteger(actor.authnEpoch) || actor.authnEpoch < 1) return false;
  const account = await readAccountCommandState(tx, route, actor.accountId);
  return (
    !!account &&
    account.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    account.minimumAuthnEpoch <= BigInt(actor.authnEpoch) &&
    (await query(tx)(closed, { route, owner: actor.accountId })).rows.length === 0
  );
}

export async function holdMembership(
  ctx: { tx: CommandTransaction; accountId: string; now: Date },
  grantee: string,
  owner: boolean,
) {
  const result = await query(ctx.tx)(organization, {
    route: routeOf(grantee) ?? deny(),
    organization: grantee,
    actor: ctx.accountId,
    owner,
    at: ctx.now.toISOString(),
  });
  if (!result.rowCount) deny();
}

// A revoked role must not recover an old command receipt. Fine-grained ownership of a draft
// or comment remains the responsibility of its command under the same transaction.
function admit(ctx: PageWrite, input: PageCommand) {
  switch (input.op) {
    case 'createPage':
    case 'comment':
      return;
    case 'moderate':
      // An author can remove their own reply. Only a moderator can hide or restore.
      if (input.action === 'remove') return;
      return requireRole(ctx, 'owner', 'admin', 'editor');
    case 'setTheme':
      return requireRole(ctx, 'owner', 'admin', 'designer');
    case 'createArticle':
    case 'saveArticle':
    case 'trashArticle':
    case 'restoreArticle':
      return requireRole(ctx, 'owner', 'admin', 'editor', 'author');
    case 'publish':
    case 'withdraw':
    case 'cancelSchedule':
      return requireRole(ctx, 'owner', 'admin', 'editor');
    default:
      return requireRole(ctx, 'owner', 'admin');
  }
}

export async function authorizePage(
  deps: KnowledgeDependencies,
  actor: AccountActor,
  input: PageCommand,
  route: number,
  deadline: number,
) {
  const accountId = actor.accountId;
  const base = await accessCommandAuthorization(
    deps.access,
    actor,
    'account:update',
    { route: routeOf(accountId) ?? deny(), id: accountId },
    { pool: deps.pool, deadline },
    () => new ContentForbiddenError(),
  );
  const observations = new WeakMap<CommandTransaction, PageWrite>();
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      const mode = await base.authorize(tx, attempt, evidence);
      const now = new Date(authoritativeTimeValue(attempt.time));
      const session = { tx, deps, actor, accountId, deadline, now };
      const exclusive = !['createArticle', 'saveArticle', 'restoreArticle', 'comment', 'moderate'].includes(input.op);
      const ownerId =
        input.op === 'createPage'
          ? (input.organizationId ?? accountId)
          : ((
              await query<{ owner_id: string }>(tx)(exclusive ? lock : share, {
                route,
                page: input.pageId,
              })
            ).rows[0]?.owner_id ?? missing());
      if ((await lockKnowledgeRevisionAccounts(tx, accountId, ownerId, route)) !== 'active') missing();
      if (!(await currentViewer(tx, actor))) deny();
      if (input.op === 'createPage') {
        if (input.organizationId) await holdMembership(session, ownerId, true);
      } else {
        const observed = (await observePage(session, input.pageId)) ?? missing();
        if (observed.deleted && input.op !== 'restorePage' && input.op !== 'trashPage') missing();
        const ctx = { ...observed.current, actor, accountId };
        if (observed.grantee && observed.grantee !== accountId) {
          await holdMembership(ctx, observed.grantee, ctx.role === 'owner');
        }
        admit(ctx, input);
        observations.set(tx, ctx);
      }
      return mode;
    },
  };
  return { authorization, observation: (tx: CommandTransaction) => observations.get(tx) ?? missing() };
}
