import { discussionCursorReader } from './discussion-cursor.ts';
import { orderedDiscussions } from './discussion-order.ts';
import { discussionActivity, visibleReplies } from './discussion-activity.ts';
import {
  rankReviewThemes,
  type ReviewTheme,
  BOOK_REVIEW_QUESTION_ID,
  bookReviewStarBand,
  normalizeReviewTitle,
  parseSubjectReviewQuery,
  standardBookReviewRating,
  type SubjectReviewQuery,
  type SubjectThreadSort,
} from '@rezics/composition';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { ProblemError } from '../http/problem-error.ts';
import { readReviewConcepts } from './review-tags.ts';
import { revisionCitations } from './review-citations.ts';
import { assertCurrentRatingQuestionSelection, resolveRatingQuestionSelection } from './review-context-eligibility.ts';
import { accessCheck, admitGroup, readAccountDiscoverySummaries } from './access-port.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import { CommandUnavailableError } from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { accountAgentId } from '../semantic/agents.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import {
  publishedReviewTags,
  contentSourceWitness,
  ContentNotFoundError,
  readSubjectThreads,
  withSubjectThreadPopulation,
  type ThreadView,
} from './reads.ts';
import {
  PAGE_LIMIT,
  SCAN_FACTOR,
  readCandidateRange,
  type EmptyDiscussionRange,
  type SubjectThreadKey,
} from './subject-thread-range.ts';
import {
  prepareSubjectThreadContext,
  type SubjectThreadContext,
  type SubjectThreadReadContext,
} from './subject-threads-context.ts';
import {
  projectSubjectThreadCards,
  type SubjectThreadCardDependencies,
  type SubjectThreadCardEntry,
} from './subject-threads-cards.ts';
import type { ReactionCountFreshness } from './reads.ts';
import { selectSubjectThreadConversationActivity } from './subject-threads-conversation-activity.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { prepareSubjectThreadEntry, type SubjectThreadEntry } from './subject-entry.ts';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';

export type SubjectThreadKind = 'discussion' | 'review';
export type SubjectThreadPageInput = {
  place: string;
  kind: SubjectThreadKind;
  sort?: SubjectThreadSort;
  comments?: true;
  reviewQuery?: SubjectReviewQuery | undefined;
  includeReviewTotal?: true;
  following?: true;
  cursor?: string;
  limit?: number;
};
export type SubjectThreadPage = {
  context: SubjectThreadContext;
  sort?: SubjectThreadSort;
  reviewQuery?: SubjectReviewQuery;
  following?: true;
  reviewTotal?: SubjectReviewTotal;
  reviewTags?: ReviewTheme[];
  selectedReviewTagName?: string;
  entry: SubjectThreadEntry;
  entries: readonly SubjectThreadCardEntry[];
  reactionsAsOf: ReactionCountFreshness | null;
  nextCursor: string | null;
  anchor: AnchoredPosition;
  anchors: readonly AnchoredPosition[];
};
export type SubjectReviewTotal = Readonly<{ state: 'exact'; value: number } | { state: 'incomplete' }>;
export type SubjectThreadDependencies = SubjectThreadCardDependencies &
  Pick<ContentCommandDependencies, 'realmParticipation'> & {
    readFollowedAccounts?: (
      pool: SubjectThreadCardDependencies['pool'],
      actor: Actor,
      accounts: readonly { id: string; subject: string; original?: string; kind: 'actor' | 'organization' }[],
      deadline: number,
    ) => Promise<ReadonlySet<string>>;
    /** Trusted service configuration, independent of authentication's wall clock. */
    cursorNow: () => number;
  };

type Candidate = SubjectThreadKey;
type CandidatePage = {
  candidates: readonly Candidate[];
  anchor: AnchoredPosition;
  emptyDiscussion?: EmptyDiscussionRange;
};

const REVIEW_TOTAL_LIMIT = 200;
const REVIEW_TOTAL_BATCH = 16;
const REVIEW_TOTAL_MS = 600;
const REVIEW_TOTAL_FINAL_RESERVE_MS = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UTC_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?Z$/;

function timestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = UTC_TIMESTAMP.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.toISOString().slice(0, 19) === value.slice(0, 19);
}

function binding(subjectId: string, input: SubjectThreadPageInput, actor: Actor): CursorBinding {
  return {
    operation: 'subject.threads.list',
    parameters: {
      subjectId,
      placeId: input.place,
      kind: input.kind,
      viewer: actor.kind === 'account' ? actor.accountId : null,
      sort: input.sort ?? 'active',
      ...(input.comments ? { comments: true, reader: discussionCursorReader(actor) } : {}),
      ...input.reviewQuery,
      ...(input.following ? { following: true } : {}),
      ...(input.reviewQuery?.q === undefined ? {} : { reviewText: 1 }),
    },
  };
}

function invalidCursor(filtered: boolean): never {
  if (filtered) throw new ProblemError('invalid_cursor');
  throw new TypeError('Invalid content cursor');
}

function decodeKey(
  ring: KeyRing,
  scope: CursorBinding,
  token: string,
  epoch: number,
  now: number,
  filtered: boolean,
  questionRevision?: number,
): SubjectThreadKey {
  const decoded = decodeCursor(ring, scope, token, now);
  const after = decoded.ok ? decoded.after : [];
  const [sortAt, threadId, revision] = after;
  if (
    !decoded.ok ||
    decoded.epoch !== epoch ||
    after.length !== (questionRevision === undefined ? 2 : 3) ||
    revision !== questionRevision ||
    !timestamp(sortAt) ||
    typeof threadId !== 'string' ||
    !UUID.test(threadId) ||
    routeOf(threadId) === null
  )
    invalidCursor(filtered);
  return { sortAt, threadId };
}

async function pageCandidates(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  input: SubjectThreadPageInput,
  context: ReadContext,
  limit: number,
  scope: CursorBinding,
  now: number,
  questionRevision?: number,
): Promise<CandidatePage> {
  const route = routeOf(subjectId);
  if (route === null) throw new ContentNotFoundError();
  const subject: AccessCheck = await accessCheck(
    dependencies.access,
    context.actor,
    'subject:read',
    { route, id: subjectId, eligibility: subjectReadEligibility({ route, id: subjectId }) },
    { pool: dependencies.pool, deadline: context.deadline },
  );

  const snapshot = await withSubjectDiscussionReadSnapshot(dependencies.pool, context.deadline, async (client) => {
    await client.query("SET LOCAL statement_timeout = '3000ms'");
    const partition = await readPartition(client, partitionOf(route));
    if (!partition) throw new CommandUnavailableError('deadline', partitionOf(route));
    if (partition.writeState === 'moved')
      throw new CommandUnavailableError('moved', partitionOf(route), partition.movedTo);
    if (!(await subject(client))) throw new ContentNotFoundError();

    // The activity reader owns its sealed continuation. On the first Global
    // page retain the original raw range as the empty-discussion witness.
    if (input.kind === 'discussion' && !input.sort && (input.cursor || input.place !== GLOBAL_CONTEXT))
      return { partition, candidates: [] };
    const after =
      input.cursor === undefined
        ? null
        : decodeKey(
            dependencies.tokens,
            scope,
            input.cursor,
            partition.epoch,
            now,
            !!input.reviewQuery || !!input.following || !!input.comments,
            questionRevision,
          );
    return { partition, candidates: await readCandidateRange(client, route, subjectId, input, after, limit) };
  });
  const { partition, candidates } = snapshot;
  const anchor = { partition, epoch: partition.epoch, position: partition.position };
  // Only a raw empty first range qualifies. Concealed keys cannot produce this witness.
  if (
    candidates.length === 0 &&
    input.sort === undefined &&
    input.kind === 'discussion' &&
    input.place === GLOBAL_CONTEXT &&
    input.cursor === undefined &&
    input.reviewQuery === undefined &&
    input.includeReviewTotal === undefined
  )
    return { candidates, anchor, emptyDiscussion: { anchor, subjectId, rawLimit: limit } };
  return { candidates, anchor };
}

function matchesReview(thread: ThreadView, query: SubjectReviewQuery, selectedTag: string | undefined): boolean {
  const opening = thread.firstPost;
  return (
    thread.kind === 'review' &&
    thread.visibility === 'published' &&
    thread.availability === 'available' &&
    opening.availability === 'available' &&
    opening.visibility === 'published' &&
    (query.reviewTagId === undefined ||
      (!!selectedTag && publishedReviewTags(thread)?.has(query.reviewTagId) === true)) &&
    (query.q === undefined || matchesReviewText(thread.title, opening.body, query.q)) &&
    // The exact Subject read has already removed citations the viewer cannot read.
    ((query.ratingQuestionId === undefined && query.stars === undefined) ||
      revisionCitations(opening).some((citation) => {
        if (query.stars === undefined) return citation.questionId === query.ratingQuestionId;
        const rating = standardBookReviewRating(citation);
        return rating !== undefined && bookReviewStarBand(rating) === query.stars;
      }))
  );
}

function matchesReviewText(
  title: string | null,
  body: Extract<ThreadView['firstPost'], { availability: 'available' }>['body'],
  query: string,
): boolean {
  if (title !== null && normalizeReviewTitle(title).includes(query)) return true;
  return documentTextOutsideSpoilers(body).some((text) => normalizeReviewTitle(text).includes(query));
}

async function currentReviewTotal(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  route: number,
  input: SubjectThreadPageInput,
  context: ReadContext,
  initial: CandidatePage,
  selected: readonly ThreadView[],
  selectedTag: string | undefined,
): Promise<SubjectReviewTotal & { tags?: ReviewTheme[] }> {
  const incomplete = { state: 'incomplete' } as const;
  if (input.cursor !== undefined) return incomplete;
  const now = Date.now();
  const deadline = Math.min(context.deadline - REVIEW_TOTAL_FINAL_RESERVE_MS, now + REVIEW_TOTAL_MS);
  if (deadline <= now) return incomplete;
  const bounded = { ...context, deadline };
  try {
    const subject = await accessCheck(
      dependencies.access,
      context.actor,
      'subject:read',
      { route, id: subjectId, eligibility: subjectReadEligibility({ route, id: subjectId }) },
      { pool: dependencies.pool, deadline: bounded.deadline },
    );
    const counts = new Map<string, number>();
    const total = await withSubjectThreadPopulation<SubjectReviewTotal>(
      dependencies,
      bounded,
      subjectId,
      input.place,
      async (client, disclose, time) => {
        const partition = await readPartition(client, partitionOf(route));
        if (
          !partition ||
          partition.writeState === 'moved' ||
          partition.epoch !== initial.anchor.epoch ||
          partition.position !== initial.anchor.position ||
          !(await subject(client, time))
        )
          return incomplete;
        // The extra raw key distinguishes a full bounded read from a truncated one. It is never counted or exposed.
        const candidates = await readCandidateRange(client, route, subjectId, input, null, REVIEW_TOTAL_LIMIT + 1);
        if (
          candidates.length > REVIEW_TOTAL_LIMIT ||
          initial.candidates.some(
            (entry, index) =>
              entry.threadId !== candidates[index]?.threadId || entry.sortAt !== candidates[index]?.sortAt,
          )
        )
          return incomplete;
        const expected = new Map(selected.map((entry) => [entry.id, entry]));
        let count = 0;
        for (let offset = 0; offset < candidates.length; offset += REVIEW_TOTAL_BATCH) {
          const rows = await disclose(
            candidates.slice(offset, offset + REVIEW_TOTAL_BATCH).map(({ threadId }) => threadId),
          );
          for (const { value: thread } of rows) {
            if (
              !thread ||
              thread.kind !== 'review' ||
              (input.reviewQuery && !matchesReview(thread, input.reviewQuery, selectedTag))
            )
              continue;
            const previous = expected.get(thread.id);
            if (
              previous &&
              (!contentSourceWitness(previous) || contentSourceWitness(previous) !== contentSourceWitness(thread))
            )
              return incomplete;
            if (!input.reviewQuery?.reviewTagId) {
              for (const id of publishedReviewTags(thread) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
            }
            expected.delete(thread.id);
            count++;
          }
        }
        return expected.size ? incomplete : { state: 'exact', value: count };
      },
    );
    // Release the Content snapshot before asking Semantic for current exact labels.
    if (total.state !== 'exact' || !counts.size || counts.size > 100) return total;
    const concepts = await readReviewConcepts({ ...dependencies, ...bounded }, [...counts.keys()]);
    const tags = rankReviewThemes(counts, concepts.name);
    await concepts.verify();
    return tags.length ? { ...total, tags } : total;
  } catch (error) {
    if (
      classifyUnavailability(error) ||
      error instanceof ContentNotFoundError ||
      (error instanceof ProblemError && error.code === 'dependency_unavailable')
    )
      return incomplete;
    throw error;
  }
}

// Use the same reciprocal, currently readable account targets as the Follow control.
// Never compare account IDs directly to Subject keys or infer a relationship from Realm membership.
async function followedReviewers(dependencies: SubjectThreadDependencies, context: ReadContext, ids: string[]) {
  const { actor, deadline } = context;
  if (actor.kind !== 'account') throw new ProblemError('authentication_required');
  if (!actor.scopes.includes('follow:list')) throw new ProblemError('forbidden');
  if (!dependencies.readFollowedAccounts) throw new ProblemError('dependency_unavailable');
  await admitGroup({
    pool: dependencies.pool,
    access: () => dependencies.access,
    clock: dependencies.clock,
    actor,
    deadline,
    group: 'personal_library',
    clientAction: 'follow:list',
  });
  const reader = {
    pool: dependencies.pool,
    access: dependencies.access,
    routeKey: dependencies.routeKey,
    actor,
    deadline,
  };
  const accounts = ids.length
    ? await readAccountDiscoverySummaries(reader, [...new Set(ids)], { context: true })
    : undefined;
  const targets = [...(accounts?.values() ?? [])].flatMap((account) => {
    const target = account?.context?.followTarget;
    return account && target?.state === 'available'
      ? [{ id: account.id, kind: account.accountKind, subject: target.id, original: accountAgentId(account.id) }]
      : [];
  });
  if (!targets.length) return dependencies.readFollowedAccounts(dependencies.pool, actor, [], deadline);
  // A verified account can retain follows at its original key. Require both the original
  // and its terminal to resolve to the same currently readable account for this viewer.
  const visible = await readCurrentSubjectSummaries(reader, [
    ...new Set(targets.flatMap(({ subject, original }) => [subject, original])),
  ]);
  const admitted = targets.flatMap(({ original, subject, id, kind }) => {
    if (visible.summaries.get(subject)?.id !== subject) return [];
    const oldKey = original !== subject && visible.summaries.get(original)?.id === subject;
    return [{ id, kind, subject, ...(oldKey ? { original } : {}) }];
  });
  const matched = await dependencies.readFollowedAccounts(dependencies.pool, actor, admitted, deadline);
  if (matched.size) await visible.verify();
  return matched;
}

/** Pages a bounded subject/place/kind index range and discloses every candidate before returning it. */
export async function listSubjectThreads(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  context: SubjectThreadReadContext,
  selectionInput: SubjectThreadPageInput,
): Promise<SubjectThreadPage> {
  if (selectionInput.comments && selectionInput.kind !== 'discussion') throw new ProblemError('invalid_request');
  const input: SubjectThreadPageInput =
    selectionInput.comments && !selectionInput.sort ? { ...selectionInput, sort: 'newest' } : selectionInput;
  const subjectRoute = routeOf(subjectId);
  const placeRoute = routeOf(input.place);
  const limit = input.limit ?? PAGE_LIMIT;
  if (subjectRoute === null || placeRoute === null) throw new ContentNotFoundError();
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_LIMIT) throw new RangeError('Page limit must be 1 to 20');
  if (input.kind !== 'discussion' && input.kind !== 'review') throw new TypeError('Invalid subject thread kind');

  let reviewQuery: SubjectReviewQuery | undefined;
  try {
    reviewQuery = parseSubjectReviewQuery(input.reviewQuery);
  } catch {
    throw new ProblemError('invalid_request');
  }
  if ((reviewQuery || input.includeReviewTotal || input.following) && input.kind !== 'review')
    throw new ProblemError('invalid_request');
  if (input.following) await followedReviewers(dependencies, context, []);

  const now = dependencies.cursorNow();
  if (!Number.isSafeInteger(now)) throw new TypeError('Invalid content cursor');
  const request = { ...input, reviewQuery };
  const scope = binding(subjectId, request, context.actor);
  const byActivity = input.kind === 'discussion' && !input.sort;
  // A cursor is bound to subject, place, kind and viewer. Reject a mismatched
  // token before disclosure so it cannot be reported as a missing subject.
  if (!byActivity && input.cursor !== undefined) {
    const decoded = decodeCursor(dependencies.tokens, scope, input.cursor, now);
    if (!decoded.ok) invalidCursor(!!reviewQuery || !!input.following || !!input.comments);
  }
  const pageContext = await prepareSubjectThreadContext(
    dependencies,
    subjectId,
    input.place,
    input.kind,
    context,
    context.languages ?? [],
    input.comments ? 'rezics:VideoWork' : undefined,
  );
  const entryPage = await prepareSubjectThreadEntry(dependencies, pageContext.initial, context);
  const questionId = reviewQuery?.stars === undefined ? reviewQuery?.ratingQuestionId : BOOK_REVIEW_QUESTION_ID;
  const question =
    questionId === undefined ? undefined : await resolveRatingQuestionSelection(dependencies, questionId, context);
  const tag = reviewQuery?.reviewTagId;
  const selection = tag ? await readReviewConcepts({ ...dependencies, ...context }, [tag]) : undefined;
  const selectedReviewTagName = tag ? selection?.name(tag) : undefined;
  const rawLimit = limit * SCAN_FACTOR;
  const candidates = await pageCandidates(
    dependencies,
    subjectId,
    request,
    context,
    rawLimit,
    scope,
    now,
    question?.question.revision,
  );
  const ordered = byActivity
    ? await orderedDiscussions(
        dependencies,
        context,
        { subjectId, placeId: input.place },
        {
          route: 'subject.threads.active',
          viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
          query: { subjectId, place: input.place, limit, reader: discussionCursorReader(context.actor) },
        },
        candidates.anchor.epoch,
        new Date(now),
        limit,
        input.cursor,
      )
    : null;
  if (ordered) {
    if (ordered.candidates.length || ordered.next) delete candidates.emptyDiscussion;
    candidates.candidates = ordered.candidates.map(({ id, publishedAt }) => ({ threadId: id, sortAt: publishedAt }));
  }
  const entries: ThreadView[] = [];
  let pageAnchor = candidates.anchor;
  const anchors: AnchoredPosition[] = [pageAnchor];
  let scanned = 0;
  let lastScanned: Candidate | null = null;
  while (scanned < candidates.candidates.length && entries.length < limit) {
    // Never observe beyond the possible output frontier. Concealed keys make
    // room for another batch inside the original raw scan window.
    const batch = candidates.candidates.slice(scanned, scanned + limit - entries.length);
    const results = await readSubjectThreads(
      dependencies,
      batch.map((candidate) => candidate.threadId),
      subjectId,
      input.place,
      context,
    );
    const matches = results.map(({ value }) =>
      value &&
      value.kind === input.kind &&
      value.comment === input.comments &&
      (!input.comments || (value.visibility === 'published' && value.firstPost.availability !== 'withheld')) &&
      (!(reviewQuery || input.following) || matchesReview(value, reviewQuery ?? {}, selectedReviewTagName))
        ? value
        : null,
    );
    const authors = input.following
      ? await followedReviewers(
          dependencies,
          context,
          matches.flatMap((thread) => (thread ? [thread.authorId] : [])),
        )
      : undefined;
    for (const [index, result] of results.entries()) {
      scanned++;
      lastScanned = batch[index]!;
      anchors.push(result.anchor);
      const thread = matches[index];
      if (thread && (!authors || authors.has(thread.authorId))) entries.push(thread);
    }
  }

  const hasMore = scanned < candidates.candidates.length || candidates.candidates.length === rawLimit;
  // The optional population pass cannot certify a viewer's Follow snapshot. Never mix in public totals or themes.
  const reviewTotal =
    input.includeReviewTotal && !input.following
      ? await currentReviewTotal(
          dependencies,
          subjectId,
          subjectRoute,
          request,
          context,
          candidates,
          entries,
          selectedReviewTagName,
        )
      : undefined;
  const conversationActivity = await selectSubjectThreadConversationActivity(
    dependencies.pool,
    entries.map((entry) => entry.id),
    context.deadline,
  );
  let finalContext: SubjectThreadContext | undefined;
  let finalEntry: SubjectThreadEntry | undefined;
  const composed = await projectSubjectThreadCards(
    dependencies,
    {
      subjectId,
      observeThreads: (ids, current) => readSubjectThreads(dependencies, ids, subjectId, input.place, current),
    },
    entries,
    context,
    conversationActivity,
    async () => {
      const entry = await entryPage.finish();
      finalEntry = entry.entry;
      anchors.push(...entry.anchors);
      await selection?.verify();
      if (question) await assertCurrentRatingQuestionSelection(dependencies, question, context);
      if (
        candidates.emptyDiscussion &&
        Object.keys(input.reviewQuery ?? {}).length === 0 &&
        entryPage.initial.state === 'current' &&
        entry.entry.state === 'current' &&
        entry.entry.actions.createThread !== 'unavailable'
      ) {
        const result = await pageContext.finishEmptyDiscussion(candidates.emptyDiscussion);
        finalContext = result.context;
        if (result.confirmed) {
          pageAnchor = result.confirmed;
          // An advance on a shared authority home must not carry advice from an older cut.
          if (
            entry.anchors.some(
              (a) =>
                a.partition.partitionNo === pageAnchor.partition.partitionNo &&
                (a.epoch !== pageAnchor.epoch || a.position !== pageAnchor.position),
            )
          )
            throw new ProblemError('dependency_unavailable');
          anchors.push(pageAnchor);
          // Only the Subject observation was renewed. Keep both original policy and Access witnesses.
          finalEntry = {
            ...entry.entry,
            observations: { ...entry.entry.observations, subject: result.context.subject.source },
          };
        }
      } else finalContext = await pageContext.finish();
    },
  );
  if (input.following) {
    const current = await followedReviewers(
      dependencies,
      context,
      composed.entries.map((thread) => thread.authorId),
    );
    if (composed.entries.some((thread) => !current.has(thread.authorId)))
      throw new ProblemError('dependency_unavailable');
  }
  anchors.push(...composed.anchors);
  const evidence =
    ordered?.evidence ??
    (input.kind === 'discussion'
      ? await visibleReplies(
          dependencies,
          context,
          composed.entries.map((thread) => thread.id),
        )
      : null);
  await ordered?.confirm();
  return {
    context: finalContext!,
    ...(input.sort ? { sort: input.sort } : {}),
    ...(reviewQuery ? { reviewQuery } : {}),
    ...(input.following ? { following: true as const } : {}),
    ...(selectedReviewTagName ? { selectedReviewTagName } : {}),
    ...(reviewTotal
      ? composed.entries.length === entries.length && reviewTotal.state === 'exact'
        ? {
            reviewTotal: { state: 'exact' as const, value: reviewTotal.value },
            ...(reviewTotal.tags ? { reviewTags: reviewTotal.tags } : {}),
          }
        : { reviewTotal: { state: 'incomplete' as const } }
      : {}),
    entry: finalEntry!,
    entries: evidence
      ? composed.entries.map((thread) => ({
          ...thread,
          activity: discussionActivity(
            evidence.get(thread.id)!,
            'acceptedAnswer' in thread.card && !!thread.card.acceptedAnswer,
          ),
        }))
      : composed.entries,
    reactionsAsOf: composed.reactionsAsOf,
    anchor: pageAnchor,
    anchors,
    nextCursor: ordered
      ? ordered.next
      : hasMore && lastScanned
        ? encodeCursor(
            dependencies.tokens,
            scope,
            {
              epoch: candidates.anchor.epoch,
              after: [
                lastScanned.sortAt,
                lastScanned.threadId,
                ...(question === undefined ? [] : [question.question.revision]),
              ],
            },
            now,
          )
        : null,
  };
}
