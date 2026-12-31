import { prepareThreadReadDecisions, type ThreadReadDecisions } from './interactive-audience.ts';
import { declareContentHistory } from './erasure-history.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';
import {
  commandAccessContext,
  requireCommandAdmission,
  createResourcePublicEligibility,
  resourceAuthorization,
} from './access-port.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  noEffect,
  runCommand,
  type AuthoritativeTime,
} from '../command/command.ts';
import { accessCheck } from './access-port.ts';
import type { Access, AccessCheck, Actor } from '../request/access.ts';
import { prepareRealmParticipationResult, type RealmParticipationCheck } from '../community/participation.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { REACTION_KINDS } from './events.ts';
import { reactionResource, type ReactionTarget } from './reaction-resource.ts';
import { isEnabledContentVote } from './contract/index.ts';
import { ContentNotFoundError } from './commands.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { readSubjectRedirectHead } from '../semantic/subject-redirect.ts';
import {
  mediaParentBoard,
  mediaParentSnapshot,
  realmParticipationMatches,
  type RealmParticipationProof,
} from './media-parent.ts';
import type { RequestContext } from './model.ts';
import { withConnection } from '../database/pool.ts';
import { lockErasureFence } from './erasure-fence.ts';
import slotStatement from './reaction-slot.sql';
import targetStatement from './reaction-target.sql';

export { REACTION_KINDS };
export type ReactionKind = (typeof REACTION_KINDS)[number];

/** The mounted product enables voting on discussions and Subjects; retained storage kinds remain readable. */
export function isReactionSetEnabled(_targetKind: ReactionTarget['targetKind'], kind: ReactionKind): boolean {
  return isEnabledContentVote(kind);
}
export type ReactionDependencies = Readonly<{
  pool: Pool;
  access: Access;
  realmParticipation?: RealmParticipationCheck;
  clock: () => Date;
}>;
export type { ReactionTarget };
export type SetReactionInput = ReactionTarget & Readonly<{ kind: ReactionKind }>;
function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new GrantDeniedError();
  return value;
}

async function subjectRedirect(pool: Pool, subjectId: string): Promise<string | null> {
  const subjectRoute = routeOf(subjectId);
  if (subjectRoute === null) return null;
  return withConnection(
    pool,
    async (client) =>
      (await readSubjectRedirectHead(client, { route: subjectRoute, subject_id: subjectId }))?.target ?? null,
  );
}

export type LikeAudience = 'public' | 'private';
type ReactionSlot = { like: true; audience: LikeAudience } | { vote: boolean | null };

async function mutate(
  deps: ReactionDependencies,
  actor: Actor,
  input: ReactionTarget,
  kind: ReactionKind | null,
  context: RequestContext,
  slot: ReactionSlot,
) {
  const requested = reactionResource(input.targetKind, input.targetId);
  if (!requested) throw new TypeError('Invalid reaction target kind');
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const body = {
    targetKind: requested.family,
    targetId: requested.id,
    kind,
    ...('like' in slot ? { likeAudience: kind ? slot.audience : null } : {}),
  };
  const home = route(actor.accountId);
  let targetId = body.targetId;
  if (body.targetKind === 'subject') {
    const redirected = await subjectRedirect(deps.pool, body.targetId);
    if (redirected) {
      targetId = redirected;
      if (await subjectRedirect(deps.pool, targetId)) throw new ContentNotFoundError();
    }
  }
  const targetRoute = route(targetId);
  const partition = partitionOf(home);
  const resource = { route: targetRoute, id: targetId };
  const realmParticipation = deps.realmParticipation;
  let targetBoardId: string | undefined;
  let pilot: ThreadReadDecisions | undefined;
  const participation = new WeakMap<AuthoritativeTime, RealmParticipationProof>();
  const subjectReadChecks = new WeakMap<AuthoritativeTime, AccessCheck>();
  let checks: AccessCheck[] = [];
  const base = resourceAuthorization({
    access: deps.access,
    actor,
    action: 'reaction:set',
    anchor: {
      resource: body.targetKind === 'subject' ? { route: 0, id: GLOBAL_CONTEXT } : resource,
      async validate(client, time) {
        if (body.targetKind === 'subject') {
          if ((await readSubjectRedirectHead(client, { route: targetRoute, subject_id: targetId }))?.target)
            throw new ContentNotFoundError();
          const subjectReadCheck = subjectReadChecks.get(time);
          if (!subjectReadCheck || !(await subjectReadCheck(client, time))) throw new ContentNotFoundError();
          return true;
        }
        if (pilot && !(await pilot.allowsPilot(client, actor))) throw new ContentNotFoundError();
        if (targetBoardId) {
          const board = await mediaParentBoard(client, targetBoardId);
          if (realmParticipation && !realmParticipationMatches(participation.get(time), board.realm_id))
            throw new GrantDeniedError();
        }
        for (const check of checks) if (!(await check(client, time))) throw new ContentNotFoundError();
        return true;
      },
    },
    context: { pool: deps.pool, deadline: context.deadline, partition },
  });
  const authorization = {
    ...base,
    async prepare(attempt: Parameters<NonNullable<typeof base.prepare>>[0]) {
      const preparation = commandAccessContext({ pool: deps.pool, deadline: context.deadline }, attempt);
      await requireCommandAdmission(deps.access, actor, preparation);
      if (body.targetKind === 'subject') {
        if (body.targetId !== targetId) {
          const requestedRoute = route(body.targetId);
          const redirected = await subjectRedirect(deps.pool, body.targetId);
          if (redirected !== targetId) throw new ContentNotFoundError();
          const requestedResource = {
            route: requestedRoute,
            id: body.targetId,
            eligibility: subjectReadEligibility({ route: requestedRoute, id: body.targetId }),
          };
          const requestedRead = await accessCheck(deps.access, actor, 'subject:read', requestedResource, preparation);
          const readable = await withConnection(deps.pool, (client) => requestedRead(client, attempt.time));
          if (!readable) throw new ContentNotFoundError();
        }
        const subjectResource = {
          route: targetRoute,
          id: targetId,
          eligibility: subjectReadEligibility({ route: targetRoute, id: targetId }),
        };
        subjectReadChecks.set(
          attempt.time,
          await accessCheck(deps.access, actor, 'subject:read', subjectResource, preparation),
        );
      }
      if (body.targetKind !== 'subject') {
        // This observation belongs to this live T and is discarded on retry. No
        // resource connection survives evidence preparation or actor-home checkout.
        const rows = await mediaParentSnapshot(deps.pool, targetRoute, context.deadline, (client) =>
          targetStatement.run(client, { route: targetRoute, id: body.targetId, kind: body.targetKind }),
        );
        const thread = rows[0],
          last = rows.at(-1);
        if (!thread) throw new ContentNotFoundError();
        pilot = thread.interactive_pilot
          ? await prepareThreadReadDecisions(deps.access, {
              actor,
              context: preparation,
              time: attempt.time,
              actions: new Set(['post:read']),
            })
          : undefined;
        if (
          thread.kind !== 'thread' ||
          !thread.board_id ||
          rows.length < 2 ||
          last?.parent_id !== null ||
          rows.some(
            (row, index) =>
              row.depth !== index ||
              row.availability !== 'available' ||
              row.visibility === 'taken_down' ||
              (row.visibility === 'draft' && row.author_id !== actor.accountId),
          ) ||
          (body.targetKind === 'post' && rows[1]?.id !== body.targetId)
        )
          throw new GrantDeniedError();
        checks = [];
        for (const row of rows) {
          if (!row.id) throw new GrantDeniedError();
          const target = { route: targetRoute, id: row.id };
          const action = `${row.kind}:read`;
          checks.push(
            await accessCheck(
              deps.access,
              actor,
              action,
              {
                ...target,
                eligibility: createResourcePublicEligibility({
                  resource: target,
                  action,
                  async prepare() {
                    return row;
                  },
                  async verify({ at }) {
                    if (at !== authoritativeTimeValue(attempt.time)) throw new GrantDeniedError();
                    return row.visibility === 'published' && row.availability === 'available';
                  },
                }),
              },
              preparation,
            ),
          );
        }
        const boardId = thread.board_id;
        targetBoardId = boardId;
        const boardResource = { route: route(boardId), id: boardId };
        // Board eligibility and Access run on the board's home, even if co-located.
        const boardAction = 'board:read';
        const boardCheck = await accessCheck(
          deps.access,
          actor,
          boardAction,
          {
            ...boardResource,
            eligibility: createResourcePublicEligibility({
              resource: boardResource,
              action: boardAction,
              async prepare() {
                return attempt.time;
              },
              async verify({ client, at }) {
                if (at !== authoritativeTimeValue(attempt.time)) throw new GrantDeniedError();
                const board = await mediaParentBoard(client, boardId);
                if (board.visibility === 'draft') throw new GrantDeniedError();
                return board.visibility === 'published';
              },
            }),
          },
          preparation,
        );
        let boardRealmId: string | null = null;
        await mediaParentSnapshot(deps.pool, boardResource.route, context.deadline, async (client) => {
          if (!(await boardCheck(client, attempt.time))) throw new ContentNotFoundError();
          boardRealmId = (await mediaParentBoard(client, boardId)).realm_id;
        });
        if (realmParticipation) {
          const proof = await prepareRealmParticipationResult(
            deps.pool,
            realmParticipation,
            actor,
            boardRealmId,
            attempt.time,
            context.deadline,
          );
          if (proof.readable === false) throw new ContentNotFoundError();
          if (!proof.allowed) throw new GrantDeniedError();
          participation.set(attempt.time, proof);
        }
      }
      return base.prepare!(attempt);
    },
  };
  const identity = principalCommandIdentity(actor);
  const commandKind = kind === null ? 'content.reaction.clear' : 'content.reaction.set';
  return runCommand(
    deps.pool,
    {
      ...identity,
      partition,
      clock: deps.clock,
      deadline: context.deadline,
      authorization,
      receipt: {
        kind: commandKind,
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, commandKind, body])!)
          .digest(),
      },
    },
    async (tx, command) => {
      if ('like' in slot && (await lockErasureFence(tx, actor.accountId))) throw new ContentNotFoundError();
      const rows = await slotStatement.run(tx, {
        audience: 'like' in slot ? slot.audience : 'private',
        is_vote: 'vote' in slot ? slot.vote : false,
        like_only: 'like' in slot,
        route: home,
        actor_id: actor.accountId,
        target_kind: body.targetKind,
        target_route: targetRoute,
        target_id: targetId,
        kind,
        at: authoritativeTimeValue(command.time),
      });
      // An already-satisfied command still needs its own durable acknowledgement.
      // Otherwise a retry after a later change could overwrite that newer choice.
      // The native no-effect fence keeps the receipt without a domain event or
      // advancing the aggregate watermark. Authorization still precedes replay.
      const changed = rows[0];
      if (changed?.targetConflict) throw new ContentNotFoundError();
      await declareContentHistory(tx, commandKind, actor.accountId, changed ? 1 : 0);
      if (!changed) return noEffect(body);
      return {
        value: body,
        events: [
          {
            type: 'com.rezics.content.reaction.changed.v1',
            subject: targetId,
            data: {
              actorId: actor.accountId,
              targetKind: body.targetKind,
              targetId,
              previousKind: changed.previous_kind,
              kind: changed.kind,
            },
          },
        ],
      };
    },
  );
}
/** Every accepted set or clear retains its original command receipt, including an unchanged slot. */
export function setReaction(
  deps: ReactionDependencies,
  actor: Actor,
  input: SetReactionInput,
  context: RequestContext,
) {
  if (!REACTION_KINDS.includes(input.kind)) return Promise.reject(new TypeError('Invalid reaction kind'));
  return mutate(deps, actor, input, input.kind, context, { vote: isEnabledContentVote(input.kind) });
}
export function clearReaction(
  deps: ReactionDependencies,
  actor: Actor,
  input: ReactionTarget,
  context: RequestContext,
  vote: boolean | null = null,
) {
  return mutate(deps, actor, input, null, context, { vote });
}

export function changeLike(
  deps: ReactionDependencies,
  actor: Actor,
  input: ReactionTarget,
  audience: LikeAudience | null,
  context: RequestContext,
) {
  return mutate(deps, actor, input, audience === null ? null : 'like', context, {
    like: true,
    audience: audience ?? 'private',
  });
}
