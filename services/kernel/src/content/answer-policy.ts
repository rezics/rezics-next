import { GrantDeniedError } from '../access/contract/index.ts';
import {
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { realmGovernanceAuthorization } from '../community/realm-governance.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import { readActiveRealmHead } from '../community/active-realm-head.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, AccountActor, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import readGlobalContext from '../semantic/setup-read-global.sql';
import { accessCheck, accessCommandAuthorization, commandAccessContext } from './access-port.ts';
import type { RequestContext } from './model.ts';
import policy from './read-answer-policy.sql';
import { ContentNotFoundError, snapshot, type ContentReadDependencies } from './reads.ts';
import update from './set-answer-policy.sql';

export type AnswerMode = 'off' | 'questions' | 'discussions';
type Target = Readonly<{ placeId: string; boardId: string }>;
type Dependencies = Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>;

export function allowsAnswer(mode: string | undefined, question: boolean | undefined) {
  return mode === 'discussions' || (mode === 'questions' && question === true);
}

function targetKey({ placeId, boardId }: Target) {
  const route = routeOf(placeId);
  if (route === null || routeOf(boardId) !== route) throw new ContentNotFoundError();
  return { route, board_id: boardId };
}

export async function answerPolicyAt(client: AccessClient, target: Target) {
  const row = await nativeSourceQuery(client, policy, targetKey(target));
  if (
    !row ||
    (row.realm_id ?? GLOBAL_CONTEXT) !== target.placeId ||
    row.purpose !== 'discussion' ||
    row.visibility !== 'published'
  )
    throw new ContentNotFoundError();
  const mode = row.answer_mode;
  if (mode !== 'off' && mode !== 'questions' && mode !== 'discussions')
    throw new ProblemError('dependency_unavailable');
  return { mode, revision: row.answer_revision } as const;
}

/** Internal policy lookup. Callers separately disclose the thread and exact revision to the visitor. */
export async function readAnswerPolicy(deps: Pick<Dependencies, 'pool' | 'access'>, target: Target, deadline: number) {
  return (await snapshot(deps, target.boardId, { deadline }, (client) => answerPolicyAt(client, target))).value;
}

function management(target: Target) {
  const resource = { route: targetKey(target).route, id: target.placeId };
  const global = target.placeId === GLOBAL_CONTEXT;
  return { resource, global, action: global ? 'moderation:takedown' : 'realm:manage' } as const;
}

async function placeCheck(
  deps: Dependencies,
  actor: Actor,
  target: Target,
  deadline: number,
  attempt?: CommandAttempt,
) {
  const { resource, global } = management(target);
  const context = { pool: deps.pool, deadline };
  const realm = global
    ? undefined
    : await accessCheck(
        deps.access,
        actor,
        'realm:read',
        { ...resource, eligibility: realmReadEligibility(resource) },
        attempt ? commandAccessContext(context, attempt) : context,
      );
  return async (client: AccessClient) => {
    if (realm) {
      if (!(await allowRealmRead(realm, client, attempt?.time))) throw new ContentNotFoundError();
    } else if (!(await readGlobalContext.run(client, { route: 0, context_id: GLOBAL_CONTEXT }))) {
      throw new ContentNotFoundError();
    }
    return answerPolicyAt(client, target);
  };
}

export async function readAnswerSettings(deps: Dependencies, actor: Actor, target: Target, deadline: number) {
  const { resource, global, action } = management(target);
  const check = await placeCheck(deps, actor, target, deadline);
  const manage =
    actor.kind === 'account'
      ? await accessCheck(deps.access, actor, action, resource, { pool: deps.pool, deadline })
      : undefined;
  return snapshot(deps, target.placeId, { deadline }, async (client) => {
    const settings = await check(client);
    const canManage =
      !!manage &&
      (await manage(client)) &&
      (global ||
        (await readActiveRealmHead(client, { ...resource, at: deps.clock().toISOString() }))?.ownership_state ===
          'owned');
    return { placeId: target.placeId, ...settings, canManage };
  });
}

export async function setAnswerPolicy(
  deps: Dependencies,
  actor: AccountActor,
  target: Target,
  change: { mode: AnswerMode; expectedRevision: number },
  context: RequestContext,
  disclose: () => Promise<void>,
) {
  const { resource, global, action } = management(target);
  const { deadline } = context;
  const command = await accessCommandAuthorization(
    deps.access,
    actor,
    action,
    resource,
    { pool: deps.pool, deadline },
    () => new GrantDeniedError(),
  );
  const authority = global ? command : realmGovernanceAuthorization(command, resource);
  const prepare = async (attempt: CommandAttempt) => {
    await disclose();
    const proof = await authority.prepare!(attempt);
    return { proof, check: await placeCheck(deps, actor, target, deadline, attempt) };
  };
  const authorization: CommandAuthorization = {
    ...authority,
    prepare,
    async authorize(tx, attempt, evidence) {
      const { proof, check } = evidence as Awaited<ReturnType<typeof prepare>>;
      const outcome = await authority.authorize(tx, attempt, proof);
      await check(tx);
      return outcome;
    },
  };
  const kind = 'content.discussion.answer-policy.set';
  return runCommand<null>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(resource.route),
      deadline,
      clock: deps.clock,
      authorization,
      receipt: { kind, key: context.idempotencyKey, digest: requestDigest(kind, actor, { ...target, ...change }) },
    },
    async (tx) => {
      const current = await answerPolicyAt(tx, target);
      if (current.revision !== change.expectedRevision) throw new ProblemError('precondition_failed');
      if (current.mode === change.mode) return noEffect(null);
      const result = await tx.query(
        update.sql,
        nativeQueryValues(update, {
          ...targetKey(target),
          realm_id: global ? null : target.placeId,
          mode: change.mode,
          expected: change.expectedRevision,
        }),
      );
      if (result.rowCount !== 1) throw new ProblemError('precondition_failed');
      return {
        value: null,
        events: [{ type: 'com.rezics.content.discussion.answer-policy.changed.v1', subject: target.placeId, data: {} }],
      };
    },
  );
}
