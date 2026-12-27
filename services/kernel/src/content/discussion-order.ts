import { createHash } from 'node:crypto';
import orderGeneration from './discussion-order-generation.sql';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import activityOpenings from './discussion-activity-openings.sql';
import { pg, join } from '../database/pg-fragment.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf, partitionOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { withBoardReadSnapshot } from './board-read-connection.ts';
import { readContentAnchors } from './partition-anchors.ts';
import type { ReadContext } from './model.ts';
import { type ContentReadDependencies, readThreadPositionTargets } from './reads.ts';
import { replySource, visibleReplies, type ReplyEvidence, type ReplyResume } from './discussion-activity.ts';

type Source =
  | { boardId: string }
  | { subjectId: string; question: boolean; realms: readonly string[] }
  | { subjectId: string; placeId: string };
type Key = { at: string; id: string };
type Winner = Key & { postId?: string };
type Scan = {
  after?: Key;
  before?: Key;
  pending: Winner[];
  pendingProof?: string;
  generation?: string;
  repair?: true;
  resume?: ReplyResume;
  overflow?: boolean;
};
// Eight displaced replies and one continuation fit the reply search cursor budget.
const capacity = 8;
const first = { at: 'infinity', id: '00000000-0000-0000-0000-000000000000' };

function compare(a: Key, b: Key) {
  return a.at !== b.at ? (a.at > b.at ? -1 : 1) : a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
}

function witness(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}

// An edit or withheld reply can raise an upper bound. Only visitor disclosure
// can supply the sort key of a returned row.
function upperStatement(source: Source, after: Key, limit: number) {
  const seek = pg`(last_activity_at, thread_id) < (${after.at}::timestamptz, ${after.id}::uuid)
    ORDER BY last_activity_at DESC, thread_id DESC LIMIT ${limit + 1}`;
  const board = (boardId: string) => pg`(SELECT thread_id, last_activity_at
    FROM content.publication_policy_thread
    WHERE route=${routeOf(boardId)} AND board_id=${boardId}::uuid AND published_at IS NOT NULL AND ${seek})`;
  const lanes =
    'boardId' in source
      ? [board(source.boardId)]
      : [
          pg`(SELECT thread_id, last_activity_at FROM content.subject_thread
       WHERE route=${routeOf(source.subjectId)} AND subject_id=${source.subjectId}::uuid
         AND kind='discussion' AND published_at IS NOT NULL
         AND ${'placeId' in source ? pg`place_id=${source.placeId}::uuid` : pg`question=${source.question}`}
         AND ${seek})`,
          ...('realms' in source
            ? source.realms.map(
                (realm) => pg`(SELECT thread_id, last_activity_at
      FROM content.publication_policy_thread
      WHERE route=${routeOf(realm)} AND board_id=(SELECT board_id FROM content.publication_policy
        WHERE route=${routeOf(realm)} AND realm_id=${realm}::uuid AND purpose='discussion')
        AND published_at IS NOT NULL AND ${seek})`,
              )
            : []),
        ];
  return pg`WITH candidates AS MATERIALIZED (${join(lanes, pg` UNION ALL `)})
    SELECT thread_id AS id, to_char(max(last_activity_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
    FROM candidates GROUP BY thread_id ORDER BY max(last_activity_at) DESC, thread_id DESC LIMIT ${limit + 1}`.compile();
}

async function readUpperBounds(
  deps: ContentReadDependencies,
  context: ReadContext,
  source: Source,
  scan: Scan,
  limit: number,
) {
  return withBoardReadSnapshot(deps.pool, context.deadline, async (client) => {
    const lane = (kind: 'board' | 'subject' | 'realm', id: string) => ({ kind, id, route: routeOf(id)! });
    const keys =
      'boardId' in source
        ? [lane('board', source.boardId)]
        : [
            lane('subject', source.subjectId),
            ...('realms' in source ? source.realms.map((id) => lane('realm', id)) : []),
          ];
    const homes = await readContentAnchors(client, [...new Set(keys.map(({ route }) => partitionOf(route)))]);
    const generations = await nativeSourceQuery(client, orderGeneration, { keys: jsonParameter(keys) });
    const generation = witness([generations, keys.map(({ route }) => homes.get(partitionOf(route))!.epoch)]);
    // A formerly unseen row may now be above the raw seek. Revisit the
    // indexed prefix, keeping only the last emitted visitor position. Do not
    // loop on repeated updates or reuse a partially established absence.
    if (scan.generation !== undefined && scan.generation !== generation) {
      if (scan.repair || scan.resume) throw new ProblemError('invalid_cursor');
      scan = { pending: [], ...(scan.before ? { before: scan.before } : {}), repair: true };
    }
    const statement = upperStatement(source, scan.after ?? first, limit);
    const raw = (await client.query<Key>(statement.text, statement.values)).rows;
    return { scan, generation, raw };
  });
}

async function openings(deps: ContentReadDependencies, context: ReadContext, ids: readonly string[]) {
  if (!ids.length) return new Map<string, { placeId: string; publishedAt: string; source: string }>();
  return withBoardReadSnapshot(deps.pool, context.deadline, async (client) => {
    const keys = ids.map((id) => ({ route: routeOf(id)!, id }));
    const homes = await readContentAnchors(client, [...new Set(keys.map(({ route }) => partitionOf(route)))]);
    const rows = await nativeSourceQuery(client, activityOpenings, { keys: jsonParameter(keys) });
    return new Map(
      rows.map((row) => [
        row.thread_id,
        {
          placeId: row.publication_place_id,
          publishedAt: row.published_at!,
          source: replySource(homes.get(partitionOf(routeOf(row.thread_id)!))!),
        },
      ]),
    );
  });
}

/** Emit only winners above every unseen upper bound. Spill identities live only
 * inside the viewer-bound sealed cursor. Overflow restarts strictly below the
 * last emitted key, never while a search for the next winner is still under way. */
export async function orderedDiscussions(
  deps: ContentReadDependencies,
  context: ReadContext,
  source: Source,
  scope: ListCursorBinding,
  epoch: number,
  now: Date,
  limit: number,
  cursor?: string,
) {
  let prior: Scan = { pending: [] };
  if (cursor) {
    const decoded = await decodeListCursor(deps.tokens, scope, cursor, now);
    if (!decoded.ok || decoded.epoch !== epoch) throw new ProblemError('invalid_cursor');
    prior = JSON.parse(decoded.after.join('')) as Scan;
    if (!prior.generation) throw new ProblemError('invalid_cursor');
  }
  const take = prior.resume ? 1 : Math.min(limit, 12);
  const { scan, generation, raw } = await readUpperBounds(deps, context, source, prior, take);
  if (scan.resume && raw[0]?.id !== scan.resume.threadId) throw new ProblemError('invalid_cursor');
  const ids = raw.slice(0, take).map((key) => key.id);
  const roots = await openings(deps, context, [...new Set([...ids, ...scan.pending.map(({ id }) => id)])]);
  const proof = (pending: Winner[]) => witness(pending.map(({ id }) => roots.get(id)?.source));
  if (scan.pending.length && scan.pendingProof !== proof(scan.pending)) throw new ProblemError('invalid_cursor');
  const observations = await visibleReplies(deps, context, ids, scan.resume, roots);
  const queue = new Map(scan.pending.map((row) => [row.id, row]));
  let index = 0;
  let after = scan.after;
  let resume: ReplyResume | undefined;
  for (; index < ids.length; index++) {
    const key = raw[index]!;
    const { id } = key;
    const opening = roots.get(id);
    const reply = observations.get(id)!;
    if (opening && reply.resume) {
      resume = reply.resume;
      break;
    }
    after = key;
    if (!opening) continue;
    const at = reply.latestReply?.at ?? opening.publishedAt;
    const current = { id, at, ...(reply.latestReply ? { postId: reply.latestReply.postId } : {}) };
    // The second discovery of a direct and Realm item may have a lower upper bound.
    if ((scan.before && compare(current, scan.before) <= 0) || queue.has(id)) continue;
    if (at > key.at) throw new ProblemError('dependency_unavailable');
    queue.set(id, current);
  }
  const upper = raw[index];
  const sorted = [...queue.values()].sort(compare);
  // When we previously dropped a suffix, only the first capacity positions
  // are proved. A lower result in this batch could otherwise skip a dropped row.
  const proved = scan.overflow ? Math.min(limit, capacity) : limit;
  const winners = sorted.filter((row) => !upper || compare(row, upper) < 0).slice(0, proved);
  const waiting = sorted.slice(winners.length);
  const overflow = scan.overflow || waiting.length > capacity;
  const tail = winners.at(-1);
  const before = tail ? { id: tail.id, at: tail.at } : scan.before;
  const state: Scan | null =
    overflow && winners.length
      ? { before: before!, pending: [] }
      : upper || waiting.length
        ? {
            ...(after ? { after } : {}),
            ...(before ? { before } : {}),
            pending: waiting.slice(0, capacity),
            ...(resume ? { resume } : {}),
            ...(overflow ? { overflow: true } : {}),
          }
        : null;
  if (state) {
    state.generation = generation;
    if (state.pending.length) state.pendingProof = proof(state.pending);
    if (scan.repair && !winners.length) state.repair = true;
  }
  const next = state
    ? await encodeListCursor(
        deps.tokens,
        scope,
        {
          epoch,
          after: JSON.stringify(state).match(/.{1,250}/g)!,
        },
        now,
      )
    : null;

  const evidence = new Map<string, ReplyEvidence>();
  const candidates = winners.flatMap(({ id, at, postId }) => {
    const thread = roots.get(id);
    if (!thread) return [];
    evidence.set(id, postId ? { latestReply: { at, postId } } : {});
    return [{ id, publishedAt: thread.publishedAt, placeId: thread.placeId }];
  });
  // Returning from a sparse window never grants continued access to a former winner.
  async function confirm() {
    const targets = winners.flatMap(({ id, postId }) => (postId ? [{ threadId: id, postId }] : []));
    if (!targets.length) return;
    const current = await readThreadPositionTargets(deps, targets, context);
    if (current.length !== targets.length || current.some(({ item }) => item.position.state !== 'saved'))
      throw new ProblemError(cursor ? 'invalid_cursor' : 'dependency_unavailable');
  }
  return { candidates, evidence, next, confirm };
}
