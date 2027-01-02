import {
  PERSONAL_AGENT_CLIENT_ID,
  personalAgentPageCommandAllowed,
  personalAgentPageQueryAllowed,
} from '@rezics/auth-contract';
import { createHmac } from 'node:crypto';
import type { PageCommand, PageQuery, PageReceipt, PageResult } from '@rezics/blog';
import { AuthenticationError } from '../../access/contract/authentication.ts';
import { authoritativeTimeValue, principalCommandIdentity, runCommand } from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { declareCommandHistory } from '../../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../../history/contract/index.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { readNativePartitionCoverage } from '../../partition/partition.ts';
import type { Actor, AccountActor } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { accessCheck } from '../access-port.ts';
import type { KnowledgeCommandContext, KnowledgeDependencies } from '../knowledge-model.ts';
import { authorizePage, currentViewer } from './authority.ts';
import { change as changeClassification } from './classification/index.ts';
import { manage, mine } from './inventory.ts';
import { deny, invalid, missing, visiblePage, type PageSession, type PageWrite } from './operation.ts';
import * as publication from './publication/index.ts';
import * as reading from './reading/index.ts';
import { changeSettings, createPage } from './settings.ts';
import * as social from './social/index.ts';

async function select(session: PageSession, input: PageQuery): Promise<PageResult> {
  if (input.op === 'mine') return mine(session, input);
  if (input.op === 'following') return social.following(session, input);
  const ctx = (await visiblePage(session, input.pageId)) ?? missing();
  switch (input.op) {
    case 'page':
      return { op: input.op, page: ctx.page };
    case 'manage':
      return { op: input.op, page: await manage(ctx) };
    case 'articles':
    case 'revisions':
    case 'draft':
      return publication.read(ctx, input);
    case 'entries':
    case 'entry':
      return reading.read(ctx, input);
    default:
      return social.read(ctx, input);
  }
}

export async function readPage(
  deps: KnowledgeDependencies,
  actor: Actor,
  input: PageQuery,
  deadline: number,
): Promise<PageResult> {
  if (
    actor.kind === 'account' &&
    actor.clientId === PERSONAL_AGENT_CLIENT_ID &&
    !personalAgentPageQueryAllowed(actor.scopes, input.op)
  )
    deny();
  const personal = !['page', 'entries', 'entry', 'comments'].includes(input.op);
  if (personal && actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const check =
    actor.kind === 'account' && actor.scopes.includes('account:read')
      ? await accessCheck(
          deps.access,
          actor,
          'account:read',
          { route: routeOf(actor.accountId) ?? deny(), id: actor.accountId },
          { pool: deps.pool, deadline },
        )
      : null;
  const result = await withReadTransaction(
    deps.pool,
    async (tx) => {
      const accountId =
        actor.kind === 'account' && check && (await check(tx)) && (await currentViewer(tx, actor))
          ? actor.accountId
          : null;
      if (personal && !accountId) deny();
      const generation = await readNativePartitionCoverage(tx);
      if (!generation) throw new ProblemError('partition_unavailable');
      return select({ tx, deps, actor, accountId, deadline, now: deps.clock(), generation }, input);
    },
    deadline,
  );
  return result.op === 'entry' ? reading.disclose(deps, result, deadline) : result;
}

async function apply(ctx: PageWrite, input: Exclude<PageCommand, { op: 'createPage' }>): Promise<PageReceipt> {
  switch (input.op) {
    case 'updatePage':
    case 'setTheme':
    case 'setTeam':
    case 'trashPage':
    case 'restorePage':
      return changeSettings(ctx, input);
    case 'setFields':
      return changeClassification(ctx, input);
    case 'comment':
    case 'moderate':
      return social.change(ctx, input);
    default:
      return publication.change(ctx, input);
  }
}

export async function changePage(
  deps: KnowledgeDependencies,
  actor: AccountActor,
  accountId: string,
  command: PageCommand,
  { deadline, idempotencyKey }: KnowledgeCommandContext,
) {
  if (actor.accountId !== accountId || !actor.scopes.includes('account:update')) deny();
  if (actor.clientId === PERSONAL_AGENT_CLIENT_ID && !personalAgentPageCommandAllowed(actor.scopes, command.op)) deny();
  const input = structuredClone(command);
  const anchor = input.op === 'createPage' ? (input.organizationId ?? accountId) : input.pageId;
  const route = routeOf(anchor) ?? invalid();
  const { authorization, observation } = await authorizePage(deps, actor, input, route, deadline);
  const kind = 'content.page.change';
  const digest = createHmac('sha256', deps.routeKey)
    .update('rezics.content.page.receipt.v1\0')
    .update(requestDigest(kind, actor, { accountId, input }))
    .digest();
  return runCommand<PageReceipt>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      authorization,
      deadline,
      partition: partitionOf(route),
      receipt: { kind, key: idempotencyKey, digest },
      clock: deps.clock,
    },
    async (tx, { time }) => {
      const ownerId = input.op === 'createPage' ? anchor : observation(tx).ownerId;
      const accounts = [{ accountId: ownerId, accountRoute: route, roles: ACCOUNT_ROLE_BITS.owner }];
      await declareCommandHistory(tx, kind, {
        response: { artifactType: 'command-receipt/v1', accounts },
        events: [{ artifactType: 'outbox-event/v1', accounts }],
      });
      const value =
        input.op === 'createPage'
          ? await createPage(tx, route, ownerId, authoritativeTimeValue(time), input)
          : await apply(observation(tx), input);
      return { value, events: [{ type: 'com.rezics.content.page.changed.v1', subject: value.pageId, data: {} }] };
    },
  );
}
