import { randomUUID } from 'node:crypto';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  noEffect,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions } from '../partition/partition.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { readGlobalContext } from '../semantic/global-context-read.ts';
import { accessCheck, commandAccessContext } from './access-port.ts';
import type { ReadContext, RequestContext } from './model.ts';
import { prepareThreadReadDecisions } from './interactive-audience.ts';
import { publicationPolicyParameters } from './publication-policy.ts';
import readChain from './read-chain.sql';
import readPolicy from './read-publication-policy.sql';
import { ContentNotFoundError, readResource, snapshot, type ContentReadDependencies } from './reads.ts';

const commandKind = 'content.thread.reply_lock.set';
const moderationAction = 'moderation:takedown';
type Dependencies = Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>;
type ContentRow = Parameters<typeof readResource>[0];
export type ThreadReplyLockReason = 'off_topic' | 'safety' | 'concluded' | null;
type LockState = { version: string | null; reason: ThreadReplyLockReason };
export type ThreadReplyLockInput = Readonly<{
  threadId: string;
  expectedVersion: string | null;
  reason: ThreadReplyLockReason;
}>;

function threadRoute(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ContentNotFoundError();
  return route;
}

/** Read only the opening headers and the one policy header, each on its own anchored home. */
async function headers(deps: Dependencies, id: string, kind: 'opening' | 'board', deadline: number) {
  const parameters = { route: threadRoute(id), id, thread_id: id, kind, include_body: false };
  return snapshot(deps, id, { deadline }, async (client) => {
    const { rows } = await client.query<ContentRow>(
      readChain.sql,
      readChain.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    return rows;
  });
}

/** One disclosure path for the reader, the command and receipt replays. Only the exact
 * publication place supplies moderation authority. The opening author has no special role. */
async function prepareAccess(
  deps: Dependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
  attempt?: CommandAttempt,
) {
  const observed = await headers(deps, threadId, 'opening', deadline);
  const thread = observed.value.find((row) => row.kind === 'thread');
  const opening = observed.value.find((row) => row.kind === 'post');
  const placeId = thread?.publication_place_id;
  if (
    !thread ||
    thread.id !== threadId ||
    thread.thread_kind !== 'discussion' ||
    thread.visibility !== 'published' ||
    thread.availability !== 'available' ||
    !placeId ||
    !thread.board_id ||
    !opening ||
    opening.id !== thread.first_post_id ||
    opening.thread_id !== threadId ||
    opening.parent_id !== null ||
    opening.visibility !== 'published' ||
    opening.availability !== 'available' ||
    opening.revision_restriction === 'hard' ||
    routeOf(opening.id) !== routeOf(threadId)
  )
    throw new ContentNotFoundError();

  const policy = publicationPolicyParameters({ placeId, kind: 'discussion' });
  if (!policy || routeOf(thread.board_id) !== policy.route) throw new ContentNotFoundError();
  const publication = await headers(deps, thread.board_id, 'board', deadline);
  const board = publication.value[0];
  if (
    board?.kind !== 'board' ||
    board.id !== thread.board_id ||
    board.realm_id !== policy.realm_id ||
    board.board_purpose !== 'discussion' ||
    board.visibility !== 'published'
  )
    throw new ContentNotFoundError();

  const context = { pool: deps.pool, deadline };
  const access = attempt ? commandAccessContext(context, attempt) : context;
  const pilot = thread.interactive_pilot
    ? await prepareThreadReadDecisions(deps.access, {
        actor,
        actions: new Set(['post:read']),
        context: access,
        ...(attempt && { time: attempt.time }),
      })
    : null;
  const place = { route: policy.route, id: placeId };
  const boardRead = await accessCheck(deps.access, actor, 'board:read', readResource(board, publication), access);
  const realmRead = policy.realm_id
    ? await accessCheck(
        deps.access,
        actor,
        'realm:read',
        { ...place, eligibility: realmReadEligibility(place) },
        access,
      )
    : null;
  const threadRead = await accessCheck(deps.access, actor, 'thread:read', readResource(thread, observed), access);
  const postRead = await accessCheck(
    deps.access,
    actor,
    'post:read',
    readResource(opening, observed, false, false, false, undefined, opening.revision_restriction === 'public'),
    access,
  );
  const moderator =
    actor.kind === 'account' ? await accessCheck(deps.access, actor, moderationAction, place, access) : null;
  const homes = [observed.anchor.partition, publication.anchor.partition];

  return async (client: AccessClient, time?: AuthoritativeTime) => {
    const current = await readPartitions(
      client,
      homes.map((home) => home.partitionNo),
    );
    for (const home of homes) {
      const partition = current.find((candidate) => candidate.partitionNo === home.partitionNo);
      if (
        !partition ||
        home.epoch !== partition.epoch ||
        home.node !== partition.node ||
        home.writeState !== partition.writeState
      )
        throw new ProblemError('partition_unavailable');
    }
    if (
      (pilot && !(await pilot.allowsPilot(client, actor))) ||
      (await readPolicy.run(client, policy))?.board_id !== board.id ||
      !(await boardRead(client, time)) ||
      (realmRead
        ? !(await allowRealmRead(realmRead, client, time))
        : !(await readGlobalContext(client, GLOBAL_CONTEXT))) ||
      !(await threadRead(client, time)) ||
      !(await postRead(client, time))
    )
      throw new ContentNotFoundError();
    return moderator ? moderator(client, time) : false;
  };
}

async function readState(client: AccessClient, route: number, threadId: string): Promise<LockState> {
  const { rows } = await client.query<LockState>(
    'SELECT reply_lock_version AS version, reply_lock_reason AS reason FROM content.thread WHERE route=$1 AND thread_id=$2',
    [route, threadId],
  );
  if (!rows[0]) throw new ContentNotFoundError();
  return rows[0];
}

export async function readThreadReplyLock(
  deps: Dependencies,
  actor: Actor,
  id: string,
  context: Pick<ReadContext, 'deadline'>,
) {
  const route = threadRoute(id);
  const authorize = await prepareAccess(deps, actor, id, context.deadline);
  return snapshot(deps, id, context, async (client) => {
    const canManage = await authorize(client);
    return { ...(await readState(client, route, id)), canManage };
  });
}

export async function setThreadReplyLock(
  deps: Dependencies,
  actor: Actor,
  input: ThreadReplyLockInput,
  context: RequestContext,
) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const { threadId, expectedVersion, reason } = input;
  const route = threadRoute(threadId);
  const authorization: CommandAuthorization = {
    action: moderationAction,
    resource: { route, id: threadId },
    denied: () => new GrantDeniedError(),
    prepare: (attempt) => prepareAccess(deps, actor, threadId, context.deadline, attempt),
    async authorize(tx, attempt, evidence) {
      const authorize = evidence as Awaited<ReturnType<typeof prepareAccess>>;
      if (!(await authorize(tx, attempt.time))) throw new GrantDeniedError();
      return 'execute';
    },
  };
  return runCommand<null>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization,
      receipt: {
        kind: commandKind,
        key: context.idempotencyKey,
        digest: requestDigest(commandKind, actor, { threadId, expectedVersion, reason }),
      },
    },
    async (tx) => {
      // The row itself changes on each transition. An overlapping serializable reply
      // must acquire a shared lock on this exact version or retry the transaction.
      const locked = await tx.query<LockState>(
        `SELECT reply_lock_version AS version, reply_lock_reason AS reason
           FROM content.thread WHERE route=$1 AND thread_id=$2
           AND kind='discussion' AND visibility='published' AND availability='available' FOR UPDATE`,
        [route, threadId],
      );
      const current = locked.rows[0];
      if (!current) throw new ContentNotFoundError();
      if (current.version !== expectedVersion) throw new ProblemError('conflict');
      if (current.reason === reason) return noEffect(null);
      // Keep the unlocked version so a stale first write cannot overwrite a lock/unlock cycle.
      await tx.query(
        `UPDATE content.thread SET reply_lock_version=$3, reply_lock_reason=$4 WHERE route=$1 AND thread_id=$2`,
        [route, threadId, randomUUID(), reason],
      );
      return {
        value: null,
        events: [{ type: 'com.rezics.content.thread.reply-lock.changed.v1', subject: threadId, data: {} }],
      };
    },
  );
}
