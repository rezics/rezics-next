import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Static } from 'typebox';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  authoritativeTimeValue,
  noEffect,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import type { RealmParticipationCheck } from '../community/participation.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import {
  accessCheck,
  accessCommandAuthorization,
  commandAccessContext,
  deadlineClient,
  requireCommandAdmission,
} from './access-port.ts';
import {
  COMMUNITY_POLL_BALLOT_COMMAND,
  declareCommunityPollBallotHistory,
  prepareCommunityPollBallotErasure,
} from './community-poll-erasure.ts';
import type { CommunityPollResponseSchema } from './community-poll-schemas.ts';
import {
  closeCommunityPoll,
  readCommunityPoll,
  setCommunityPollBallot,
  type CommunityPoll,
} from './community-poll-store.ts';
import { prepareThreadSubjectReferences } from './thread-subject-references.ts';
import { COMMUNITY_POLL_BALLOT_CHANGED, COMMUNITY_POLL_CLOSED } from './events.ts';
import { mediaParentBoard, mediaParentSnapshot } from './media-parent.ts';
import type { Anchored, RequestContext } from './model.ts';
import {
  ContentNotFoundError,
  prepareDiscussionAnswerChange,
  readThread,
  snapshot,
  type ContentReadDependencies,
  type RetainContentRead,
  type ThreadView,
} from './reads.ts';

type Account = Extract<Actor, { kind: 'account' }>;
type Dependencies = ContentReadDependencies & { routeKey: Uint8Array; realmParticipation?: RealmParticipationCheck };
type Change = Readonly<{ optionId: string | null; expectedRevision: number }>;

export const COMMUNITY_POLL_VOTE_ACTION = 'thread:vote_in_poll';
export const COMMUNITY_POLL_CLOSE_ACTION = 'thread:close_poll';

function routeOfThread(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new ContentNotFoundError();
  return route;
}

function readableDiscussion(thread: ThreadView | null): thread is ThreadView {
  return (
    thread?.kind === 'discussion' &&
    thread.firstPost.availability === 'available' &&
    (thread.visibility === 'published' || thread.visibility === 'protected')
  );
}

async function preparePollAuthority(
  deps: Dependencies,
  actor: Account,
  thread: ThreadView,
  deadline: number,
  operation: 'read' | 'vote' | 'close',
  attempt?: CommandAttempt,
) {
  const context = attempt
    ? commandAccessContext({ pool: deps.pool, deadline }, attempt)
    : { pool: deps.pool, deadline };
  const parent = await prepareDiscussionAnswerChange(deps, actor, thread.placeId, thread.id, null, deadline, attempt);
  if (operation === 'close') return { ...parent, mayVote: async () => false };
  const realmId = await mediaParentSnapshot(
    deps.pool,
    routeOfThread(thread.boardId),
    deadline,
    async (client) => (await mediaParentBoard(client, thread.boardId)).realm_id,
  );
  const participates =
    realmId === null ||
    (deps.realmParticipation &&
      (await deps.realmParticipation(deadlineClient(deps.pool, deadline), { realmId, actor }, attempt?.time)));
  const mayPost = participates
    ? await accessCheck(deps.access, actor, 'post:create', { route: thread.route, id: thread.id }, context)
    : null;
  return {
    ...parent,
    async mayVote(client: AccessClient, time?: AuthoritativeTime) {
      if (!mayPost || (await mediaParentBoard(client, thread.boardId)).realm_id !== realmId) return false;
      return mayPost(client, time);
    },
  };
}

export async function readThreadCommunityPoll(
  deps: Dependencies,
  id: string,
  actor: Actor,
  deadline: number,
): Promise<Anchored<Static<ReturnType<typeof CommunityPollResponseSchema>>>> {
  const route = routeOfThread(id);
  const context = { actor, deadline };
  let retain!: Parameters<RetainContentRead<ThreadView>>[0];
  const thread = await readThread(deps, id, context, (check) => {
    retain = check;
  });
  if (!thread.value) throw new ContentNotFoundError();
  if (!readableDiscussion(thread.value)) return { anchor: thread.anchor, value: { poll: null } };

  const accountId = actor.kind === 'account' ? actor.accountId : null;
  const observed = await snapshot(deps, id, context, (client) => readCommunityPoll(client, route, id, accountId));
  if (!observed.value) return { anchor: observed.anchor, value: { poll: null } };
  const subjects = observed.value.options.flatMap((option) => (option.kind === 'subject' ? [option.subjectId] : []));
  const summaries = subjects.length ? await readCurrentSubjectSummaries({ ...deps, ...context }, subjects) : null;
  const authority =
    actor.kind === 'account' ? await preparePollAuthority(deps, actor, thread.value, deadline, 'read') : null;
  await summaries?.verify();
  let actions = { vote: false, close: false };
  const selected: { poll: CommunityPoll | null } = { poll: null };
  const final = await retain(async (client) => {
    selected.poll = await readCommunityPoll(client, route, id, accountId);
    if (authority && (await authority.readCurrent(client))) {
      actions = {
        vote:
          actor.kind === 'account' &&
          actor.scopes.includes(COMMUNITY_POLL_VOTE_ACTION) &&
          (await authority.mayVote(client)),
        close:
          actor.kind === 'account' &&
          actor.scopes.includes(COMMUNITY_POLL_CLOSE_ACTION) &&
          (await authority.mayChange(client)),
      };
    }
  });
  if (!readableDiscussion(final.value)) throw new ContentNotFoundError();
  const poll = selected.poll;
  if (!poll) return { anchor: final.anchor, value: { poll: null } };

  const options = [];
  for (const option of poll.options) {
    const { id: optionId, count } = option;
    if (option.kind === 'text') {
      options.push({ id: optionId, count, target: { kind: 'text' as const, label: option.label } });
      continue;
    }
    const summary = summaries?.summaries.get(option.subjectId);
    if (summary?.id === option.subjectId)
      options.push({
        id: optionId,
        count,
        target: {
          kind: 'subject' as const,
          subjectId: option.subjectId,
          title: summary.label?.value ?? null,
          cover: summary.cover,
        },
      });
  }
  const state =
    poll.closedAt || (poll.closesAt && Date.parse(poll.closesAt) <= deps.clock().getTime()) ? 'closed' : 'open';
  const ballot = poll.ballot;
  const own = ballot
    ? {
        optionId: options.some((option) => option.id === ballot.optionId) ? ballot.optionId : null,
        revision: ballot.revision,
        hasSelection: ballot.optionId !== null,
      }
    : null;
  return {
    anchor: final.anchor,
    value: {
      poll: {
        question: poll.question,
        state,
        closesAt: poll.closesAt,
        options,
        own,
        actions: state === 'open' ? actions : { vote: false, close: false },
      },
    },
  };
}

/** Authorize against the current opening and board before consulting an idempotent receipt. */
export async function mutateThreadCommunityPoll(
  deps: Dependencies,
  id: string,
  actor: Account,
  change: Change | null,
  context: RequestContext,
) {
  const route = routeOfThread(id);
  const kind = change ? COMMUNITY_POLL_BALLOT_COMMAND : 'content.thread.community_poll.close';
  const action = change ? COMMUNITY_POLL_VOTE_ACTION : COMMUNITY_POLL_CLOSE_ACTION;
  const identity = principalCommandIdentity(actor);
  const voteAuthorization = change
    ? await accessCommandAuthorization(
        deps.access,
        actor,
        'post:create',
        { route, id },
        { pool: deps.pool, deadline: context.deadline },
        () => new GrantDeniedError(),
      )
    : null;
  type Verification = (client: AccessClient, time: AuthoritativeTime) => Promise<void>;
  const authorization: CommandAuthorization = {
    action,
    resource: { route, id },
    denied: () => new GrantDeniedError(),
    async prepare(attempt) {
      const accessContext = commandAccessContext({ pool: deps.pool, deadline: context.deadline }, attempt);
      const permission = await voteAuthorization?.prepare?.(attempt);
      if (!voteAuthorization) await requireCommandAdmission(deps.access, actor, accessContext);
      const readContext = { actor, deadline: context.deadline };
      const thread = await readThread(deps, id, readContext);
      if (!readableDiscussion(thread.value)) throw new ContentNotFoundError();
      if (!actor.scopes.includes(action)) throw new GrantDeniedError();
      const authority = await preparePollAuthority(
        deps,
        actor,
        thread.value,
        context.deadline,
        change ? 'vote' : 'close',
        attempt,
      );
      let subject: Awaited<ReturnType<typeof prepareThreadSubjectReferences>> | undefined;
      if (change) {
        const observed = await snapshot(deps, id, readContext, async (client) => {
          const { rows } = await client.query<{ subject_id: string | null }>(
            `SELECT o.subject_id FROM content.community_poll p
             LEFT JOIN content.community_poll_option o
               ON o.route=p.route AND o.thread_id=p.thread_id AND o.option_id=$3
             WHERE p.route=$1 AND p.thread_id=$2 AND p.question IS NOT NULL
               AND ($3::uuid IS NULL OR o.option_id IS NOT NULL)`,
            [route, id, change.optionId],
          );
          return rows[0];
        });
        if (!observed.value) throw new ContentNotFoundError();
        if (observed.value.subject_id)
          subject = await prepareThreadSubjectReferences(
            deps,
            actor,
            [observed.value.subject_id],
            context.deadline,
            attempt,
          );
      }
      const verify = async (client: AccessClient, time: AuthoritativeTime) => {
        if (!(await authority.readCurrent(client, time))) throw new ContentNotFoundError();
        const allowed = await (change ? authority.mayVote(client, time) : authority.mayChange(client, time));
        if (!allowed) throw new GrantDeniedError();
        if (subject && !(await subject(client, time))) throw new ContentNotFoundError();
      };
      if (change) {
        await snapshot(deps, id, readContext, (client) => verify(client, attempt.time));
        if (!(await prepareCommunityPollBallotErasure(deps.pool, actor.accountId, id, context.deadline)))
          throw new GrantDeniedError();
      }
      return { verify, permission };
    },
    async authorize(client, attempt, evidence) {
      const { verify, permission } = evidence as { verify: Verification; permission: unknown };
      await verify(client, attempt.time);
      if (voteAuthorization && (await voteAuthorization.authorize(client, attempt, permission)) !== 'execute')
        throw new GrantDeniedError();
      return 'execute';
    },
  };
  return runCommand<null>(
    deps.pool,
    {
      ...identity,
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization,
      receipt: {
        kind,
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, kind, id, change])!)
          .digest(),
      },
    },
    async (tx, command) => {
      const at = authoritativeTimeValue(command.time);
      if (!change) {
        const outcome = await closeCommunityPoll(tx, route, id, at);
        if (outcome === 'missing') throw new ContentNotFoundError();
        if (outcome === 'unchanged') return noEffect(null);
        return { value: null, events: [{ type: COMMUNITY_POLL_CLOSED, subject: id, data: {} }] };
      }
      const outcome = await setCommunityPollBallot(
        tx,
        route,
        id,
        actor.accountId,
        change.expectedRevision,
        change.optionId,
        at,
      );
      switch (outcome.state) {
        case 'closed':
          throw new ProblemError('conflict');
        case 'stale':
          throw new ProblemError('precondition_failed');
        case 'missing':
        case 'invalid-option':
          throw new ContentNotFoundError();
        case 'unchanged':
          await declareCommunityPollBallotHistory(tx, actor.accountId, false);
          return noEffect(null);
        case 'changed':
          await declareCommunityPollBallotHistory(tx, actor.accountId, true);
          return {
            value: null,
            events: [
              {
                type: COMMUNITY_POLL_BALLOT_CHANGED,
                subject: id,
                data: { accountId: actor.accountId, threadId: id },
              },
            ],
          };
      }
    },
  );
}
