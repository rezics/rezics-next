import { orderedDiscussions } from './discussion-order.ts';
import { discussionActivity, visibleReplies } from './discussion-activity.ts';
import type { DiscussionActivity } from './discussion-activity-schema.ts';
import { CommandUnavailableError } from '../command/command.ts';
import { readRealm } from '../community/realm.ts';
import { readSubjectCommunityRealmSources } from '../community/subject-community-realms.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import {
  readSubjectCommunityQuotationKeys,
  readSubjectCommunityQuotations,
} from '../semantic/subject-community-quotations.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { pg } from '../database/pg-fragment.ts';
import { ContentNotFoundError, discloseThreads, type ThreadView } from './reads.ts';
import { searchSourceInput, type SearchSourceInput } from './selection-search-start.ts';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';
import { prepareSubjectThreadEntry } from './subject-entry.ts';
import { projectSubjectThreadCards, type SubjectThreadCardEntry } from './subject-threads-cards.ts';
import { prepareSubjectThreadContext, type SubjectThreadContext } from './subject-threads-context.ts';
import { selectSubjectThreadConversationActivity } from './subject-threads-conversation-activity.ts';
import type { SubjectThreadDependencies } from './subject-threads.ts';

export const subjectCommunityKinds = ['discussion', 'review', 'question'] as const;
export type SubjectCommunityKind = (typeof subjectCommunityKinds)[number];
type ThreadSource = 'direct' | 'realm' | 'both';
export type SubjectCommunityRequest = Readonly<{
  kind: 'all' | SubjectCommunityKind | 'quotation';
  sort?: 'newest' | 'oldest' | 'active';
  cursor?: string;
  limit: number;
}>;

export type SubjectCommunityKey = Readonly<{ id: string; publishedAt: string }>;
type CommunityEntry =
  | Readonly<{
      kind: SubjectCommunityKind;
      source: ThreadSource;
      thread: SubjectThreadCardEntry;
      activity?: DiscussionActivity;
      context: SubjectThreadContext;
      publishedAt: string;
    }>
  | Readonly<{ kind: 'quotation'; id: string; label: string | null; publishedAt: string }>;
type ThreadCandidate = SubjectCommunityKey & Readonly<{ source: 'thread'; placeId: string }>;
type QuotationCandidate = SubjectCommunityKey & Readonly<{ source: 'quotation' }>;
type Candidate = ThreadCandidate | QuotationCandidate;
type Position = Pick<Candidate, 'source' | 'id' | 'publishedAt'>;

const rawPageFactor = 4;
const minimumId = '00000000-0000-0000-0000-000000000000';
const preciseUtc = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;

function lane(kind: SubjectCommunityKind, realmId?: string) {
  return {
    realm_id: realmId ?? null,
    realm_route: realmId ? routeOf(realmId) : null,
    kind: kind === 'question' ? 'discussion' : kind,
    question: kind === 'question',
  };
}

function sources(kind: SubjectCommunityRequest['kind'], realms: readonly string[]) {
  if (kind === 'quotation') return [];
  const kinds = kind === 'all' ? subjectCommunityKinds : [kind];
  return kinds.flatMap((value) => [
    lane(value),
    ...(value === 'question' ? [] : realms.map((realmId) => lane(value, realmId))),
  ]);
}

async function cursorAfter(
  dependencies: SubjectThreadDependencies,
  query: Readonly<{ scope: ListCursorBinding; cursor: string; epoch: number; now: Date }>,
): Promise<Position> {
  const decoded = await decodeListCursor(dependencies.tokens, query.scope, query.cursor, query.now);
  const [publishedAt, id, source] = decoded.ok ? decoded.after : [];
  if (
    !decoded.ok ||
    decoded.epoch !== query.epoch ||
    decoded.after.length !== 3 ||
    typeof publishedAt !== 'string' ||
    !preciseUtc.test(publishedAt) ||
    !Number.isFinite(Date.parse(publishedAt)) ||
    typeof id !== 'string' ||
    routeOf(id) === null ||
    (source !== 'thread' && source !== 'quotation')
  )
    throw new ProblemError('invalid_cursor');
  return { id, publishedAt, source };
}

function kindOf(thread: ThreadView): SubjectCommunityKind {
  return thread.question ? 'question' : thread.kind;
}

function threadSource(thread: ThreadView, subjectId: string, realms: ReadonlySet<string>): ThreadSource | undefined {
  const direct = thread.subjectIds.includes(subjectId);
  if (!thread.question && realms.has(thread.placeId)) return direct ? 'both' : 'realm';
  return direct ? 'direct' : undefined;
}

function admits(
  thread: ThreadView,
  candidate: ThreadCandidate,
  subjectId: string,
  kind: SubjectCommunityRequest['kind'],
  realms: ReadonlySet<string>,
) {
  const currentKind = kindOf(thread);
  return (
    thread.placeId === candidate.placeId &&
    thread.publishedAt !== undefined &&
    thread.publishedAt === candidate.publishedAt &&
    (thread.visibility === 'published' || thread.visibility === 'protected') &&
    thread.availability === 'available' &&
    thread.firstPost.availability === 'available' &&
    (thread.firstPost.visibility === 'published' || thread.firstPost.visibility === 'protected') &&
    (kind === 'all' || kind === currentKind) &&
    threadSource(thread, subjectId, realms) !== undefined
  );
}

async function readPlace(
  dependencies: SubjectThreadDependencies,
  placeId: string,
  context: ReadContext,
): Promise<SubjectThreadContext['place']> {
  if (placeId === GLOBAL_CONTEXT) return { kind: 'global', id: placeId };
  const realm = await readRealm(dependencies, context.actor, placeId, { deadline: context.deadline });
  if (!realm) throw new ProblemError('dependency_unavailable');
  return {
    kind: 'realm',
    id: realm.realmId,
    title: realm.title,
    headRevisionId: realm.headRevisionId,
  };
}

function newestFirst(left: Candidate, right: Candidate): number {
  if (left.publishedAt !== right.publishedAt) return left.publishedAt > right.publishedAt ? -1 : 1;
  if (left.id !== right.id) return left.id > right.id ? -1 : 1;
  return left.source === right.source ? 0 : left.source === 'quotation' ? -1 : 1;
}

function quotationKeys(candidates: readonly QuotationCandidate[]): SubjectCommunityKey[] {
  return candidates.map(({ id, publishedAt }) => ({ id, publishedAt }));
}

async function readThreadKeys(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  subjectRoute: number,
  context: ReadContext,
  input: SubjectCommunityRequest,
  realms: readonly string[],
  rawLimit: number,
  now: Date,
) {
  const subjectPartition = partitionOf(subjectRoute);
  const partitions = new Set([subjectPartition, ...realms.map((realm) => partitionOf(routeOf(realm)!))]);
  return withSubjectDiscussionReadSnapshot(dependencies.pool, context.deadline, async (client) => {
    const anchors = new Map<number, AnchoredPosition>();
    for (const partitionNo of partitions) {
      const partition = await readPartition(client, partitionNo);
      if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
      if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
      anchors.set(partitionNo, { partition, epoch: partition.epoch, position: partition.position });
    }
    const anchor = anchors.get(subjectPartition)!;
    const scope: ListCursorBinding = {
      route: 'subject_community.list',
      viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
      query: {
        subjectId,
        kind: input.kind,
        sort: input.sort ?? 'newest',
        limit: input.limit,
        realms: realms.join(','),
        epochs: [...anchors].map(([partition, value]) => `${partition}:${value.epoch}`).join(','),
      },
    };
    const after =
      input.cursor && input.sort !== 'active'
        ? await cursorAfter(dependencies, { scope, cursor: input.cursor, epoch: anchor.epoch, now })
        : null;
    if (input.sort === 'active' || input.kind === 'quotation')
      return { anchors: [...anchors.values()], anchor, scope, candidates: [], after };
    // Quotation precedes thread at equal time and ID only in newest order.
    const oldest = input.sort === 'oldest';
    const direction = oldest ? pg`ASC` : pg`DESC`;
    const seek = oldest ? pg`>=` : pg`<=`;
    const statement = pg`
WITH input AS NOT MATERIALIZED (
  SELECT ${subjectRoute}::integer AS subject_route, ${subjectId}::uuid AS subject_id,
         ${after?.publishedAt ?? (oldest ? '-infinity' : 'infinity')}::timestamptz AS after_at, ${after?.id ?? minimumId}::uuid AS after_id, ${!oldest && after?.source === 'quotation'}::boolean AS inclusive,
         ${rawLimit + 1}::integer AS page_limit
), sources AS NOT MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(${JSON.stringify(sources(input.kind, realms))}::text::jsonb)
    AS source(realm_id uuid, realm_route integer, kind text, question boolean)
), candidates AS (
  SELECT item.thread_id, item.place_id, item.published_at
  FROM input CROSS JOIN sources AS source
  CROSS JOIN LATERAL (
    SELECT direct.thread_id, direct.place_id, direct.published_at
    FROM content.subject_thread AS direct
    WHERE source.realm_id IS NULL AND direct.route = input.subject_route AND direct.subject_id = input.subject_id
      AND direct.kind = source.kind AND direct.question = source.question AND direct.published_at IS NOT NULL
      AND (direct.published_at, direct.thread_id) ${seek} (input.after_at, input.after_id)
      AND (input.inclusive OR (direct.published_at, direct.thread_id) <> (input.after_at, input.after_id))
    ORDER BY direct.published_at ${direction}, direct.thread_id ${direction}
    LIMIT input.page_limit
  ) AS item
  UNION ALL
  SELECT item.thread_id, source.realm_id AS place_id, item.published_at
  FROM input CROSS JOIN sources AS source
  JOIN content.publication_policy AS policy ON policy.route = source.realm_route
    AND policy.realm_id = source.realm_id AND policy.purpose = CASE source.kind WHEN 'review' THEN 'reviews' ELSE 'discussion' END
  CROSS JOIN LATERAL (
    SELECT realm.thread_id, realm.published_at
    FROM content.publication_policy_thread AS realm
    WHERE realm.route = policy.route AND realm.board_id = policy.board_id
      AND realm.published_at IS NOT NULL AND NOT realm.question
      AND (realm.published_at, realm.thread_id) ${seek} (input.after_at, input.after_id)
      AND (input.inclusive OR (realm.published_at, realm.thread_id) <> (input.after_at, input.after_id))
    ORDER BY realm.published_at ${direction}, realm.thread_id ${direction}
    LIMIT input.page_limit
  ) AS item
)
SELECT candidates.thread_id, candidates.place_id,
       to_char(candidates.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM candidates
GROUP BY candidates.thread_id, candidates.place_id, candidates.published_at
ORDER BY candidates.published_at ${direction}, candidates.thread_id ${direction}
LIMIT (SELECT page_limit FROM input)`.compile();
    const result = await client.query<{ thread_id: string; place_id: string; published_at: string }>(
      statement.text,
      statement.values,
    );
    const candidates: ThreadCandidate[] = result.rows.map((row) => ({
      source: 'thread',
      id: row.thread_id,
      placeId: row.place_id,
      publishedAt: row.published_at,
    }));
    return { anchors: [...anchors.values()], anchor, scope, candidates, after };
  });
}

/** Pages a single bounded frontier across direct, Realm and quotation candidates. */
export async function listSubjectCommunity(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  context: ReadContext,
  request: SearchSourceInput<SubjectCommunityRequest>,
  includeActivity = true,
) {
  const { input, start } = searchSourceInput(request);
  const subjectRoute = routeOf(subjectId);
  if (subjectRoute === null) throw new ContentNotFoundError();
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 20) throw new ProblemError('invalid_request');

  if (input.sort === 'active' && input.kind !== 'discussion' && input.kind !== 'question')
    throw new ProblemError('invalid_request');
  const subjectContext = await prepareSubjectThreadContext(
    dependencies,
    subjectId,
    GLOBAL_CONTEXT,
    'discussion',
    context,
  );
  const entryPage = await prepareSubjectThreadEntry(dependencies, subjectContext.initial, context);
  const realms =
    input.kind === 'question' || input.kind === 'quotation'
      ? []
      : await readSubjectCommunityRealmSources(dependencies, subjectId, context);
  const includedRealms = new Set(realms);
  const now = new Date(dependencies.cursorNow());
  const rawLimit = input.limit * rawPageFactor;
  const selected = await readThreadKeys(dependencies, subjectId, subjectRoute, context, input, realms, rawLimit, now);
  const ordered =
    input.sort === 'active'
      ? await orderedDiscussions(
          dependencies,
          context,
          { subjectId, realms, question: input.kind === 'question' },
          selected.scope,
          selected.anchor.epoch,
          now,
          input.limit,
          input.cursor,
        )
      : null;
  const { after } = selected;
  if (start && after)
    start.renew = () =>
      encodeListCursor(
        dependencies.tokens,
        selected.scope,
        { epoch: selected.anchor.epoch, after: [after.publishedAt, after.id, after.source] },
        now,
      );
  const quoteKeys =
    input.kind === 'all' || input.kind === 'quotation'
      ? await readSubjectCommunityQuotationKeys(
          dependencies.pool,
          subjectId,
          context.deadline,
          selected.after,
          rawLimit + 1,
          input.sort === 'oldest' ? 'oldest' : 'newest',
        )
      : [];
  const threads = ordered
    ? ordered.candidates.map((row) => ({ ...row, source: 'thread' as const }))
    : selected.candidates;
  const candidates: Candidate[] = [...threads, ...quoteKeys.map((key) => ({ ...key, source: 'quotation' as const }))];
  if (!ordered) candidates.sort(input.sort === 'oldest' ? (a, b) => newestFirst(b, a) : newestFirst);
  const threadKeys = new Map(threads.map((candidate) => [candidate.id, candidate]));
  const anchors = [...selected.anchors];
  const visible = new Map<string, ThreadView>();
  const visibleQuotes: QuotationCandidate[] = [];
  let processed = 0;
  async function observeThreads(ids: readonly string[], current: ReadContext) {
    const disclosed = await discloseThreads(dependencies, ids, current);
    return disclosed.map((observation, index) => {
      const candidate = threadKeys.get(ids[index]!);
      const thread = observation.value;
      if (thread && candidate && admits(thread, candidate, subjectId, input.kind, includedRealms)) return observation;
      return { ...observation, value: null };
    });
  }
  const scanCount = Math.min(candidates.length, rawLimit);
  while (processed < scanCount && visible.size + visibleQuotes.length < input.limit) {
    const size = Math.min(input.limit - visible.size - visibleQuotes.length, scanCount - processed);
    const batch = candidates.slice(processed, processed + size);
    const movedThreads = batch.flatMap((candidate) => (candidate.source === 'thread' ? [candidate.id] : []));
    const movedQuotes = batch.filter((candidate) => candidate.source === 'quotation');
    if (movedThreads.length) {
      for (const row of await observeThreads(movedThreads, context)) {
        anchors.push(row.anchor);
        if (row.value) visible.set(row.value.id, row.value);
      }
    }
    if (movedQuotes.length) {
      const admitted = await readSubjectCommunityQuotations(
        dependencies,
        subjectId,
        context,
        quotationKeys(movedQuotes),
      );
      visibleQuotes.push(...movedQuotes.filter((candidate) => admitted.has(candidate.id)));
    }
    processed += size;
  }

  const positions = new Map<string, SubjectThreadContext['place']>();
  for (const { placeId } of visible.values()) {
    if (!positions.has(placeId)) positions.set(placeId, await readPlace(dependencies, placeId, context));
  }
  const activity = await selectSubjectThreadConversationActivity(
    dependencies.pool,
    [...visible.keys()],
    context.deadline,
  );
  const projected = await projectSubjectThreadCards(
    dependencies,
    { observeThreads },
    [...visible.values()],
    context,
    activity,
    async () => {
      for (const [placeId, initial] of positions) {
        if (JSON.stringify(initial) !== JSON.stringify(await readPlace(dependencies, placeId, context)))
          throw new ProblemError('dependency_unavailable');
      }
    },
  );
  anchors.push(...projected.anchors);
  const entry = await entryPage.finish();
  anchors.push(...entry.anchors);
  if (input.kind !== 'question' && input.kind !== 'quotation') {
    const currentRealms = await readSubjectCommunityRealmSources(dependencies, subjectId, context);
    if (currentRealms.join(',') !== realms.join(',')) throw new ProblemError('dependency_unavailable');
  }
  const quotes = visibleQuotes.length
    ? await readSubjectCommunityQuotations(dependencies, subjectId, context, quotationKeys(visibleQuotes))
    : undefined;
  const current = await subjectContext.finish();
  const cards = new Map(projected.entries.map((thread) => [thread.id, thread]));
  const replies =
    ordered?.evidence ??
    (await visibleReplies(
      dependencies,
      context,
      projected.entries.filter((thread) => includeActivity && thread.kind === 'discussion').map((thread) => thread.id),
    ));
  await ordered?.confirm();
  const entries: CommunityEntry[] = [];
  for (const candidate of candidates.slice(0, processed)) {
    if (candidate.source === 'quotation') {
      const quote = quotes?.get(candidate.id);
      if (quote) entries.push(quote);
      continue;
    }
    const thread = cards.get(candidate.id);
    if (!thread) continue;
    const source = threadSource(thread, subjectId, includedRealms);
    if (!source) continue;
    entries.push({
      kind: kindOf(thread),
      ...(includeActivity && thread.kind === 'discussion'
        ? {
            activity: discussionActivity(
              replies.get(thread.id)!,
              'acceptedAnswer' in thread.card && !!thread.card.acceptedAnswer,
            ),
          }
        : {}),
      source,
      thread,
      context: { subject: current.subject, place: positions.get(thread.placeId)!, kind: thread.kind },
      publishedAt: candidate.publishedAt,
    });
    cards.delete(candidate.id);
  }
  const last = candidates[processed - 1];
  return {
    anchors,
    entry: entry.entry,
    entries,
    next: ordered
      ? ordered.next
      : last && processed < candidates.length
        ? await encodeListCursor(
            dependencies.tokens,
            selected.scope,
            { epoch: selected.anchor.epoch, after: [last.publishedAt, last.id, last.source] },
            now,
          )
        : null,
  };
}
