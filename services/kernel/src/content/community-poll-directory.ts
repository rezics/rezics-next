import { CommandUnavailableError } from '../access/unavailable.ts';
import { allowRealmRead } from '../community/realm-read.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions } from '../partition/partition.ts';
import type { AccessClient, ReadDecisions } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { admitGroup, prepareReadDecisions } from './access-port.ts';
import { prepareRealmRead, type ContentBoardDependencies } from './boards.ts';
import type { ReadContext } from './model.ts';
import { snapshot } from './reads.ts';
import selectPolls from './community-poll-directory-page.sql';

export const COMMUNITY_POLL_DIRECTORY_GATE = 'community_poll_directory';
export const COMMUNITY_POLL_DIRECTORY_ACTION = 'realm:read';
export const COMMUNITY_POLL_DIRECTORY_LIMIT = 20;
const ROUTE = 'GET /v1/realms/:realmId/polls';
const MAX_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const KEY_TIME = /^(infinity|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)$/;
const READ_ACTIONS = ['board:read', 'thread:read', 'post:read'] as const;
const PUBLIC_READER = { kind: 'anonymous' } as const;

export type CommunityPollDirectoryState = 'open' | 'closed';
type DirectoryInput = { status?: CommunityPollDirectoryState; limit?: number; cursor?: string };
type PollCandidate = (typeof selectPolls)['~reylo']['element'];
type PublicPollCandidate = PollCandidate & { board_id: string; post_id: string; question: string };

function hasPublicPoll(row: PollCandidate): row is PublicPollCandidate {
  return row.board_id !== null && row.post_id !== null && row.question !== null;
}

async function visibleCandidates(
  client: AccessClient,
  decisions: ReadDecisions,
  rows: readonly PublicPollCandidate[],
): Promise<readonly PublicPollCandidate[]> {
  if (!rows.length) return [];
  // These lists come from the current public owner predicates in the same snapshot.
  // The shared Access formula still applies explicit denials and current account authority.
  const selected = async (action: (typeof READ_ACTIONS)[number], resourceType: string, ids: string[]) =>
    decisions.decide(client, {
      action,
      resourceType,
      ids: [...new Set(ids)],
      eligibility: async (_client, current) => Object.fromEntries(current.map((id) => [id, true])),
    });
  const boards = await selected('board:read', 'content.board', rows.map((row) => row.board_id));
  const threads = await selected('thread:read', 'content.thread', rows.map((row) => row.thread_id));
  const openings = await selected('post:read', 'content.post', rows.map((row) => row.post_id));
  return rows.filter(
    (row) =>
      boards[row.board_id]?.allowed && threads[row.thread_id]?.allowed && openings[row.post_id]?.allowed,
  );
}

export async function listRealmCommunityPolls(
  deps: ContentBoardDependencies,
  realmId: string,
  context: ReadContext,
  input: DirectoryInput,
) {
  const realmRoute = routeOf(realmId);
  if (realmRoute === null) throw new ProblemError('not_found');
  const { actor, deadline } = context;
  if (actor.kind !== 'account' || !actor.scopes.includes(COMMUNITY_POLL_DIRECTORY_ACTION))
    throw new ProblemError('platform_closed');
  const status = input.status ?? 'open';
  const limit = input.limit ?? COMMUNITY_POLL_DIRECTORY_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > COMMUNITY_POLL_DIRECTORY_LIMIT)
    throw new ProblemError('invalid_request');

  const cursorAt = new Date(deps.cursorNow());
  const binding: ListCursorBinding = { route: ROUTE, viewer: actor.accountId, query: { realmId, status, limit } };
  let position: { epoch: number; end: string; threadId: string } | undefined;
  if (input.cursor !== undefined) {
    const decoded = await decodeListCursor(deps.tokens, binding, input.cursor, cursorAt);
    if (!decoded.ok) throw new ProblemError(decoded.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
    const [end, threadId] = decoded.after;
    if (
      decoded.after.length !== 2 ||
      typeof end !== 'string' ||
      !KEY_TIME.test(end) ||
      typeof threadId !== 'string' ||
      routeOf(threadId) === null
    )
      throw new ProblemError('invalid_cursor');
    position = { epoch: decoded.epoch, end, threadId };
  }

  const viewerRealm = await prepareRealmRead(deps, actor, realmId, deadline);
  const publicRealm = await prepareRealmRead(deps, PUBLIC_READER, realmId, deadline);
  const decisions = await prepareReadDecisions(deps.access, {
    actor,
    actions: new Set(READ_ACTIONS),
    context: { pool: deps.pool, deadline },
  });
  const result = await snapshot(deps, realmId, context, async (client) => {
    if (
      !viewerRealm ||
      !publicRealm ||
      !(await allowRealmRead(viewerRealm, client)) ||
      !(await allowRealmRead(publicRealm, client))
    )
      throw new ProblemError('not_found');

    const now = deps.clock().toISOString();
    const scanLimit = 2 * limit + 1;
    const rows = await selectPolls.run(client, {
      realm_id: realmId,
      realm_route: realmRoute,
      lower: status === 'open' ? now : '-infinity',
      upper: status === 'closed' ? now : 'infinity',
      after_time: position?.end ?? 'infinity',
      after_id: position?.threadId ?? MAX_ID,
      scan_limit: scanLimit,
    });
    const published = rows.filter(hasPublicPoll);
    const otherHomes = [...new Set(published.map((row) => partitionOf(routeOf(row.thread_id)!)))].filter(
      (home) => home !== partitionOf(realmRoute),
    );
    const partitions = await readPartitions(client, otherHomes);
    for (const home of otherHomes) {
      const partition = partitions.find((item) => item.partitionNo === home);
      if (!partition || partition.writeState === 'moved')
        throw new CommandUnavailableError(partition ? 'moved' : 'deadline', home, partition?.movedTo);
    }

    const visible = await visibleCandidates(client, decisions, published);
    // A cursor requires a currently visible lookahead. A withdrawn Board or
    // restricted opening can underfill this bounded window without signaling a hidden result.
    const pivot = visible.length > limit ? visible[limit - 1] : null;
    return { visible: visible.slice(0, limit), pivot };
  });
  if (position && result.anchor.epoch !== position.epoch) throw new ProblemError('stale_cursor');

  // The mounted gate protects source work. Refresh the same exact account grant
  // after the final source snapshot so an in-flight revocation conceals the page.
  await admitGroup({
    access: () => deps.access,
    pool: deps.pool,
    group: COMMUNITY_POLL_DIRECTORY_GATE,
    clientAction: COMMUNITY_POLL_DIRECTORY_ACTION,
    actor,
    deadline,
    clock: deps.clock,
  });
  const pivot = result.value.pivot;
  const end = pivot?.directory_ends_at;
  if (pivot && !end) throw new TypeError('Missing poll directory position');
  return {
    anchor: result.anchor,
    value: {
      items: result.value.visible.map((row) => ({
        threadId: row.thread_id,
        boardId: row.board_id,
        title: row.title,
        question: row.question,
        state: status,
        closesAt: row.closes_at ? new Date(row.closes_at).toISOString() : null,
      })),
      next: pivot && end
        ? await encodeListCursor(
            deps.tokens,
            binding,
            { epoch: result.anchor.epoch, after: [end, pivot.thread_id] },
            cursorAt,
          )
        : null,
    },
  };
}
