import { createHash } from 'node:crypto';
import orderGeneration from './discussion-order-generation.sql';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import activityOpenings from './discussion-activity-openings.sql';
import { pg, join, or } from '../database/pg-fragment.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf, partitionOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { withBoardReadSnapshot } from './board-read-connection.ts';
import { readContentAnchors } from './partition-anchors.ts';
import type { ReadContext } from './model.ts';
import { canReadInteractivePilot } from './interactive-audience.ts';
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
  proof?: string; // Home positions of pending rows.
  prefix?: string; // All settled visitor keys through before.
  replay?: string; // Keys already rechecked on this pass.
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

// Hidden activity can reorder indexed keys without changing any visible key.
// Sum the per-Thread digests so a bounded replay can compare the whole settled
// prefix in raw scan order, including winners from arbitrarily early pages.
function extendPrefix(sum: string, { id, at, postId }: Winner) {
  const prior = sum ? BigInt('0x' + Buffer.from(sum, 'base64url').toString('hex')) : 0n;
  const digest = createHash('sha256')
    .update(JSON.stringify([id, at, postId]))
    .digest('hex');
  const next = BigInt.asUintN(256, prior + BigInt('0x' + digest));
  return Buffer.from(next.toString(16).padStart(64, '0'), 'hex').toString('base64url');
}

// An edit or withheld reply can raise an upper bound. Only visitor disclosure
// can supply the sort key of a returned row.
function upperStatement(source: Source, after: Key, limit: number) {
  const seek = pg`(last_activity_at, thread_id) < (${after.at}::timestamptz, ${after.id}::uuid)
    ORDER BY last_activity_at DESC, thread_id DESC LIMIT ${limit + 1}`;
  const lanes =
    'boardId' in source
      ? [
          pg`content.publication_policy_thread WHERE route=${routeOf(source.boardId)}
          AND board_id=${source.boardId}::uuid AND published_at IS NOT NULL`,
        ]
      : [
          pg`content.subject_thread
       WHERE route=${routeOf(source.subjectId)} AND subject_id=${source.subjectId}::uuid
         AND kind='discussion' AND published_at IS NOT NULL
         AND ${'placeId' in source ? pg`place_id=${source.placeId}::uuid` : pg`question=${source.question}`}`,
          ...('realms' in source
            ? source.realms.map(
                (realm) => pg`content.publication_policy_thread
      WHERE route=${routeOf(realm)} AND board_id=(SELECT board_id FROM content.publication_policy
        WHERE route=${routeOf(realm)} AND realm_id=${realm}::uuid AND purpose='discussion')
        AND published_at IS NOT NULL`,
              )
            : []),
        ];
  const ranges = lanes.map((lane) => pg`(SELECT thread_id, last_activity_at FROM ${lane} AND ${seek})`);
  // A Realm and a direct projection can have different upper bounds for one
  // Thread. Grouping one page misses a higher occurrence on an earlier page.
  // Probe only the selected keys by primary key, after limiting each range.
  const duplicate =
    lanes.length === 1 || after.at === first.at
      ? pg`false`
      : or(
          lanes.map(
            (lane) => pg`COALESCE((SELECT last_activity_at > item.upper_at FROM ${lane} AND thread_id=item.id), false)`,
          ),
        );
  return pg`WITH candidates AS MATERIALIZED (${join(ranges, pg` UNION ALL `)}),
    selected AS MATERIALIZED (
      SELECT thread_id AS id, max(last_activity_at) AS upper_at FROM candidates
      GROUP BY thread_id ORDER BY upper_at DESC, thread_id DESC LIMIT ${limit + 1}
    )
    SELECT item.id, to_char(item.upper_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at,
      ${duplicate} AS duplicate
    FROM selected item ORDER BY item.upper_at DESC, item.id DESC`.compile();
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
    // A formerly unseen row may now be above the raw seek. Discard old
    // candidates, but prove the entire settled prefix before resuming.
    if (scan.generation !== undefined && scan.generation !== generation) {
      if (scan.repair || scan.resume) throw new ProblemError('invalid_cursor');
      scan = {
        pending: [],
        ...(scan.before ? { before: scan.before, prefix: scan.prefix!, replay: '' } : {}),
        repair: true,
      };
    }
    const statement = upperStatement(source, scan.after ?? first, limit);
    const raw = (await client.query<Key & { duplicate: boolean }>(statement.text, statement.values)).rows;
    return { scan, generation, raw };
  });
}

async function openings(deps: ContentReadDependencies, context: ReadContext, ids: readonly string[]) {
  if (!ids.length) return new Map<string, { placeId: string; publishedAt: string; source: string }>();
  const observed = await withBoardReadSnapshot(deps.pool, context.deadline, async (client) => {
    const keys = ids.map((id) => ({ route: routeOf(id)!, id }));
    const homes = await readContentAnchors(client, [...new Set(keys.map(({ route }) => partitionOf(route)))]);
    const rows = await nativeSourceQuery(client, activityOpenings, { keys: jsonParameter(keys) });
    return { rows, homes };
  });
  const { rows, homes } = observed;
  const admitted = !rows.some((row) => row.interactive_pilot) || (await canReadInteractivePilot(deps, context));
  return new Map(
    rows
      .filter((row) => admitted || !row.interactive_pilot)
      .map((row) => [
        row.thread_id,
        {
          placeId: row.publication_place_id,
          publishedAt: row.published_at!,
          source: replySource(homes.get(partitionOf(routeOf(row.thread_id)!))!),
        },
      ]),
  );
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
    if (!prior.generation || (prior.before && !prior.prefix)) throw new ProblemError('invalid_cursor');
  }
  const take = prior.resume ? 1 : Math.min(limit, 12);
  const { scan, generation, raw } = await readUpperBounds(deps, context, source, prior, take);
  if (scan.resume && (raw[0]?.id !== scan.resume.threadId || raw[0]?.duplicate))
    throw new ProblemError('invalid_cursor');
  const batch = raw.slice(0, take);
  const ids = batch.filter((key) => !key.duplicate).map((key) => key.id);
  const roots = await openings(deps, context, [...new Set([...ids, ...scan.pending.map(({ id }) => id)])]);
  const proof = (pending: Winner[]) => witness(pending.map(({ id }) => roots.get(id)?.source));
  if (scan.pending.length && scan.proof !== proof(scan.pending)) throw new ProblemError('invalid_cursor');
  const admitted = ids.filter((id) => roots.has(id));
  if (scan.resume && !roots.has(scan.resume.threadId)) throw new ProblemError('invalid_cursor');
  const observations = await visibleReplies(deps, context, admitted, scan.resume, roots);
  const queue = new Map(scan.pending.map((row) => [row.id, row]));
  let index = 0;
  let after = scan.after;
  let resume: ReplyResume | undefined;
  let replay = scan.replay;
  for (; index < batch.length; index++) {
    const key = batch[index]!;
    const { id } = key;
    const opening = roots.get(id);
    const reply = observations.get(id);
    if (opening && reply?.resume) {
      resume = reply.resume;
      break;
    }
    after = { id, at: key.at };
    if (!opening || !reply) continue;
    const at = reply.latestReply?.at ?? opening.publishedAt;
    const current = { id, at, ...(reply.latestReply ? { postId: reply.latestReply.postId } : {}) };
    if (at > key.at) throw new ProblemError('dependency_unavailable');
    if (scan.before && compare(current, scan.before) <= 0) {
      if (replay !== undefined) replay = extendPrefix(replay, current);
      continue;
    }
    queue.set(id, current);
  }
  const upper = raw[index];
  // A former winner can fall below the boundary after losing a reply.
  // Until the raw scan crosses it, even a queued lower row must wait.
  if (replay !== undefined && (!upper || compare(upper, scan.before!) > 0)) {
    if (replay !== scan.prefix) throw new ProblemError('invalid_cursor');
    replay = undefined;
  }
  const sorted = [...queue.values()].sort(compare);
  // When we previously dropped a suffix, only the first capacity positions
  // are proved. A lower result in this batch could otherwise skip a dropped row.
  const proved = scan.overflow ? Math.min(limit, capacity) : limit;
  const winners =
    replay !== undefined ? [] : sorted.filter((row) => !upper || compare(row, upper) < 0).slice(0, proved);
  const waiting = sorted.slice(winners.length);
  const overflow = scan.overflow || waiting.length > capacity;
  const tail = winners.at(-1);
  const before = tail ? { id: tail.id, at: tail.at } : scan.before;
  const state: Scan | null =
    overflow && winners.length
      ? { before: before!, pending: [], replay: '' }
      : upper || waiting.length
        ? {
            ...(after ? { after } : {}),
            ...(before ? { before } : {}),
            pending: waiting.slice(0, capacity),
            ...(resume ? { resume } : {}),
            ...(replay !== undefined ? { replay } : {}),
            ...(overflow ? { overflow: true } : {}),
          }
        : null;
  if (state) {
    state.generation = generation;
    if (before) state.prefix = winners.reduce(extendPrefix, scan.prefix ?? '');
    if (state.pending.length) state.proof = proof(state.pending);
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
