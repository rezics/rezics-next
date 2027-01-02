import {
  REVIEW_THEME_LIMIT,
  type ReviewTheme,
  LITERARY_REVIEW_PREVIEW_LIMIT,
  literaryReaderType,
  parseSubjectReviewQuery,
  standardBookReviewRating,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type PageRead,
} from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import { attachedDocumentPhotoAlts, checkDocument, hasDocumentContent, type DocumentSnapshot } from '@rezics/document';
import type { Count } from '../count';
import { readPageAuthors, type PageAuthors } from '../../identity/read';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../kernel/platform-closed';
import { conversationActivity, threadActivity } from '../../threads/activity';
import type { SubjectPublicationPlace } from '../../threads/publication-scope';
import { GLOBAL } from './subject-ratings';
import { activeRealmQuestion } from '../../ratings/work-sources-config';
import { readQuestionPoint, type HomeQuestion } from './home-feed-questions';
import { pageContext, type SubjectPageData } from './page-model';
import { subjectRead } from './subject-read';
import type { SubjectPageLoad } from './subject-page-load';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { assertSubjectPageReadActive, type SubjectPageReadLifetime } from './subject-page-read-lifetime';
import { isRecord } from './shared';
import { discussionOpening, documentExcerpt } from './document-excerpt';
import {
  COMMUNITY_POSITION_LIMIT,
  COMMUNITY_PROJECTED_BYTES,
  COMMUNITY_ROW_BYTES,
  COMMUNITY_TEXT_LIMIT,
  projectCommunityCard,
  projectNativeCommunityCard,
  projectCommunityReviewTarget,
  projectCommunityParentContext,
  withinCommunityBytes,
  type CommunityCard,
  type CommunityNativeCard,
} from './subject-community-card';
import { projectCommunityActionAdvice, type CommunityActionAdvice } from './subject-community-actions';

export type CommunityKind = 'review' | 'discussion';
export type CommunityFeedSource = 'direct' | 'realm' | 'both';
export type NativeCommunityPage = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['subjects']>['threads']['get']>>['data']
>;
export type NativeCommunityThread = NativeCommunityPage['threads'][number];
export type CommunityVoteCitation = { questionId: string; units: number; revision: number };
type ReactionKind = NonNullable<NativeCommunityThread['viewerReaction']>;
export type CommunityReactionCounts = Partial<Record<ReactionKind, number>>;
export type CommunityDisplayContext = {
  subjectId: string;
  subjectLabel: string | null;
  source?: NativeCommunityPage['context']['subject']['source'];
  place: SubjectPublicationPlace;
};
export type CommunityReactionFreshness = { epoch: number; position: string } | null;
export type CommunityThread = Pick<NativeCommunityThread, 'id' | 'title' | 'authorId' | 'boardId' | 'createdAt'> & {
  publishedAt?: string;
  /** Local occurrence identity preserves repeated native rows; it grants no authority. */
  rowKey?: string;
  position?: number;
  reviewTarget?: NonNullable<NativeCommunityThread['reviewContext']>['target'];
  parentContext?: NativeCommunityThread['card']['parentContext'];
  summary: string;
  continuation?: { postId: string; revisionId: string };
  spoilerPreview?: { postId: string; revisionId: string; text: string; truncated?: true };
  reviewBody?: DocumentSnapshot;
  reviewPostId?: string;
  reviewBodyTruncated?: true;
  licence: string;
  postRevisionId?: string;
  voteCitation?: CommunityVoteCitation | null;
  /** Undefined without a criterion. Null keeps an unproven match from falling back to another score. */
  matchedCitation?: CommunityVoteCitation | null;
  bookRating?: number;
  reactions?: CommunityReactionCounts;
  viewerReaction?: ReactionKind | null;
  card?: CommunityCard;
  nativeCard?: CommunityNativeCard;
  actions?: CommunityActionAdvice;
};

/** The current native card owns disclosure. A withheld count must not fall back to historical activity. */
export function subjectReplyCount(thread: CommunityThread) {
  if (thread.nativeCard) {
    const activity = conversationActivity(thread.nativeCard.comments);
    return activity.state === 'current' ? activity.count : undefined;
  }
  const recorded = thread.card?.activity;
  const value = recorded && threadActivity(recorded).replyCount;
  return value == null ? undefined : { kind: 'exact' as const, value };
}

export type CommunityEntryAction = 'allowed' | 'denied' | 'sign-in' | 'unavailable';
/** Native creation advice is scoped to the current Subject, publication place and kind. */
export type CommunityEntry =
  | { state: 'concealed' }
  | { state: 'unavailable' }
  | {
      state: 'current';
      policy: { title: string | null; revision: string };
      action: CommunityEntryAction;
    };
export type CommunityRegion = (
  | { state: 'loading' | 'unavailable' | 'closed' | 'expired' }
  | {
      state: 'ready';
      threads: CommunityThread[];
      /** Exact native continuation that supplied these rows for the requested page. */
      contentCursor?: string;
      next: string | null;
      context: CommunityDisplayContext;
      reactionsAsOf: CommunityReactionFreshness;
      reviewTotal?: ReviewTotal;
      reviewTags?: ReviewTheme[];
      selectedReviewTagName?: string;
      /** Current metadata for this reader's edition window. Null means the selected question was not disclosed. */
      editionQuestion?: HomeQuestion | null;
      entry?: CommunityEntry;
    }
) & { request?: CommunityRequest };
export type SubjectCommunity = {
  regions: Partial<Record<CommunityKind, CommunityRegion>>;
  nodes?: Record<string, CommunityRegion>;
  authors: PageAuthors;
  now: string;
  reader?: string | null;
  contextId?: string | null;
  sourceKey?: string;
  /** The mounted composition query; omitted by standalone lists and recorded presentation. */
  queryKey?: readonly unknown[] | undefined;
};

export const COMMUNITY_PREVIEW_LIMIT = 5;
export const COMMUNITY_PAGE_LIMIT = 20;
export const COMMUNITY_CURSOR_LIMIT = 4096;
const validCursor = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= COMMUNITY_CURSOR_LIMIT;

type ReviewTotal = { state: 'exact'; value: number } | { state: 'incomplete' };

function tagName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 512 && !!value.trim();
}
function admittedReviewTags(value: unknown, total: ReviewTotal | undefined) {
  if (total?.state !== 'exact' || !Array.isArray(value) || !value.length || value.length > REVIEW_THEME_LIMIT) return;
  const tags: ReviewTheme[] = [];
  for (const tag of value) {
    if (
      !isRecord(tag) ||
      typeof tag.id !== 'string' ||
      !tagName(tag.name) ||
      typeof tag.count !== 'number' ||
      !Number.isSafeInteger(tag.count) ||
      tag.count < 1 ||
      tag.count > total.value ||
      tags.some((other) => other.id === tag.id)
    )
      return;
    try {
      parseSubjectReviewQuery({ reviewTagId: tag.id });
    } catch {
      return;
    }
    tags.push({ id: tag.id, name: tag.name, count: tag.count });
  }
  return tags;
}

function admittedReviewTotal(value: unknown, returned: number): ReviewTotal | undefined {
  if (value === undefined) return;
  if (
    isRecord(value) &&
    value.state === 'exact' &&
    typeof value.value === 'number' &&
    Number.isSafeInteger(value.value) &&
    value.value >= returned
  )
    return { state: 'exact', value: value.value };
  return { state: 'incomplete' };
}

/** A continued native range only establishes a lower bound on the permitted population. */
export function communityWindowCount(size: number, next: unknown, reviewTotal?: unknown): Count | undefined {
  const total = admittedReviewTotal(reviewTotal, size);
  if (total?.state === 'exact') return { value: total.value, relation: 'exact' };
  if (total?.state === 'incomplete') return { value: size, relation: 'lower_bound' };
  if (next === null) return { value: size, relation: 'exact' };
  if (validCursor(next)) return { value: size, relation: 'lower_bound' };
}

/** Template placement opens a region; no Semantic Context or publication pointer selects a Content place. */
export function communityKinds(nodes: readonly unknown[]): CommunityKind[] {
  const kinds = new Set<CommunityKind>();
  function walk(content: readonly unknown[]) {
    for (const node of content) {
      if (!isRecord(node)) continue;
      if (node.type === 'ReviewList') kinds.add('review');
      if (node.type === 'ThreadList') kinds.add('discussion');
      if (isRecord(node.props)) for (const value of Object.values(node.props)) if (Array.isArray(value)) walk(value);
    }
  }
  walk(nodes);
  return [...kinds];
}

export type CommunityRequest = Extract<PageRead, { kind: 'subjectThreads' }>;
const nativeId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const reactionKinds = new Set<ReactionKind>(['upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad']);

function communityCitation(value: unknown): value is CommunityVoteCitation {
  return (
    isRecord(value) &&
    nativeId(value.questionId) &&
    Number.isSafeInteger(value.units) &&
    (value.units as number) >= 0 &&
    (value.units as number) <= 4096 &&
    Number.isSafeInteger(value.revision) &&
    (value.revision as number) >= 1 &&
    (value.revision as number) <= 2_147_483_647 &&
    Object.keys(value).every((key) => key === 'questionId' || key === 'units' || key === 'revision')
  );
}

function matchingCitation(questionId: string, primary: unknown, citations: unknown) {
  if (citations === undefined) return communityCitation(primary) && primary.questionId === questionId ? primary : null;
  if (!Array.isArray(citations) || citations.length > 5 || !citations.every(communityCitation)) return null;
  const first = citations[0];
  if (
    primary !== undefined &&
    (!communityCitation(primary) ||
      first?.questionId !== primary.questionId ||
      first.units !== primary.units ||
      first.revision !== primary.revision)
  )
    return null;
  const matches = citations.filter((citation) => citation.questionId === questionId);
  return matches.length === 1 ? matches[0]! : null;
}

function historicalCardInput(thread: unknown): unknown {
  if (!isRecord(thread)) return undefined;
  if (!isRecord(thread.card) || thread.card.version !== 1) return thread.card;
  // Keep the versioned historical seam strict while reading Content's adjacent native action advice.
  const historical = Object.fromEntries(
    Object.entries(thread.card).filter(([key]) =>
      ['version', 'threadId', 'postRevisionId', 'citation', 'activity', 'media'].includes(key),
    ),
  );
  return historical;
}

function communityContext(value: unknown, expected: CommunityRequest): CommunityDisplayContext | null {
  if (!isRecord(value) || value.kind !== expected.threadKind || !isRecord(value.subject) || !isRecord(value.place))
    return null;
  const subject = value.subject;
  const source = subject.source;
  const label = subject.label;
  if (
    subject.id !== expected.id ||
    !isRecord(source) ||
    !Number.isInteger(source.partition) ||
    (source.partition as number) < 0 ||
    (source.partition as number) > 4095 ||
    !Number.isInteger(source.epoch) ||
    (source.epoch as number) < 1 ||
    typeof source.position !== 'string' ||
    source.position.length > COMMUNITY_POSITION_LIMIT ||
    !/^[0-9]+$/.test(source.position) ||
    (label !== null &&
      (!isRecord(label) ||
        typeof label.value !== 'string' ||
        label.value.length > COMMUNITY_TEXT_LIMIT ||
        typeof label.language !== 'string' ||
        label.language.length > 64))
  )
    return null;
  const subjectLabel = label === null ? null : (label as { value: string }).value;
  const observation = {
    partition: source.partition as number,
    epoch: source.epoch as number,
    position: source.position,
  };

  if (expected.place === GLOBAL) {
    return value.place.kind === 'global' && value.place.id === GLOBAL
      ? { subjectId: expected.id, subjectLabel, source: observation, place: { kind: 'global', id: GLOBAL } }
      : null;
  }
  if (
    value.place.kind !== 'realm' ||
    value.place.id !== expected.place ||
    (value.place.visibility !== 'public' && value.place.visibility !== 'protected') ||
    typeof value.place.title !== 'string' ||
    value.place.title.length > 2048 ||
    new TextEncoder().encode(value.place.title).length > 4096 ||
    !nativeId(value.place.headRevisionId)
  )
    return null;
  return {
    subjectId: expected.id,
    subjectLabel,
    source: observation,
    place: {
      kind: 'realm',
      id: expected.place,
      title: value.place.title,
      headRevisionId: value.place.headRevisionId,
      visibility: value.place.visibility,
    },
  };
}

function communityReactionFreshness(value: unknown): CommunityReactionFreshness | undefined {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    !Number.isInteger(value.epoch) ||
    (value.epoch as number) < 1 ||
    typeof value.position !== 'string' ||
    value.position.length > COMMUNITY_POSITION_LIMIT ||
    !/^[1-9][0-9]*$/.test(value.position)
  )
    return undefined;
  return { epoch: value.epoch as number, position: value.position };
}

const entryActions = new Set<string>(['allowed', 'denied', 'sign-in', 'unavailable']);

/** Bind native advice to the exact Subject, place and kind. */
function communityEntry(value: unknown, expected: CommunityRequest): CommunityEntry | undefined {
  if (!isRecord(value) || !isRecord(value.request)) return;
  const { request } = value;
  if (request.subjectId !== expected.id || request.placeId !== expected.place || request.kind !== expected.threadKind)
    return;
  if (value.state === 'concealed') return { state: 'concealed' };
  if (value.state === 'unavailable') return { state: 'unavailable' };
  if (value.state !== 'current' || !isRecord(value.actions)) return;
  const { createThread } = value.actions;
  const { policy } = value;
  if (
    typeof createThread !== 'string' ||
    !entryActions.has(createThread) ||
    !isRecord(policy) ||
    (policy.title !== null && (typeof policy.title !== 'string' || policy.title.length > COMMUNITY_TEXT_LIMIT)) ||
    typeof policy.revision !== 'string' ||
    !/^[1-9][0-9]{0,19}$/u.test(policy.revision) ||
    (policy.community !== null && !isRecord(policy.community))
  )
    return;
  return {
    state: 'current',
    policy: { title: policy.title, revision: policy.revision },
    action: createThread as CommunityEntryAction,
  };
}

function communityReactionCounts(value: unknown): CommunityReactionCounts | null {
  if (!isRecord(value)) return null;
  const counts: CommunityReactionCounts = {};
  for (const [kind, count] of Object.entries(value)) {
    if (!reactionKinds.has(kind as ReactionKind) || !Number.isSafeInteger(count) || (count as number) < 1) return null;
    counts[kind as ReactionKind] = count as number;
  }
  return counts;
}

/** Validate only native identity, disclosure and projected fields; never hydrate a missing row. */
function project(
  thread: unknown,
  expected: CommunityRequest,
  admitViewer: boolean,
  options: { direct?: boolean; allowProtected?: boolean } = {},
): CommunityThread | null {
  if (
    !isRecord(thread) ||
    !withinCommunityBytes(thread, COMMUNITY_ROW_BYTES) ||
    !nativeId(thread.id) ||
    !nativeId(thread.authorId) ||
    !nativeId(thread.boardId) ||
    (thread.title !== null && (typeof thread.title !== 'string' || thread.title.length > COMMUNITY_TEXT_LIMIT)) ||
    typeof thread.createdAt !== 'string' ||
    thread.createdAt.length > 40 ||
    !Number.isFinite(Date.parse(thread.createdAt)) ||
    thread.kind !== expected.threadKind ||
    !Array.isArray(thread.subjectIds) ||
    thread.subjectIds.includes(expected.id) !== (options.direct ?? true) ||
    (thread.visibility !== 'published' && (!options.allowProtected || thread.visibility !== 'protected')) ||
    thread.availability !== 'available'
  )
    return null;
  const post = thread.firstPost;
  if (
    !isRecord(post) ||
    !nativeId(post.id) ||
    post.id === thread.id ||
    post.threadId !== thread.id ||
    post.boardId !== thread.boardId ||
    post.availability !== 'available' ||
    (post.visibility !== 'published' && (!options.allowProtected || post.visibility !== 'protected')) ||
    !checkDocument(post.body)
  )
    return null;
  if (typeof post.licence !== 'string' || post.licence.length < 1 || post.licence.length > 128) return null;
  const citationPresent = Object.hasOwn(post, 'voteCitation');
  if (citationPresent && post.voteCitation !== null && !communityCitation(post.voteCitation)) return null;
  const mediaIds = Array.isArray(post.mediaIds)
    ? post.mediaIds.filter((id): id is string => typeof id === 'string')
    : [];
  const revealable =
    isRecord(thread.card) &&
    thread.card.version !== 1 &&
    thread.card.state === 'current' &&
    isRecord(thread.card.presentation) &&
    thread.card.presentation.state === 'current' &&
    thread.card.presentation.spoiler === true;
  const referencedMedia =
    thread.card === undefined
      ? new Map<string, string>()
      : attachedDocumentPhotoAlts(post.body.doc, mediaIds, revealable);
  const card = projectCommunityCard(historicalCardInput(thread), {
    id: thread.id,
    postRevisionId: post.revisionId,
    mediaIds,
    images: referencedMedia,
    citation: citationPresent ? (post.voteCitation as CommunityVoteCitation | null) : undefined,
  });
  const nativeCard = projectNativeCommunityCard(thread.card, {
    threadId: thread.id,
    ...(thread.kind === 'discussion' && thread.placeId === expected.place ? { discussionOpeningId: post.id } : {}),
    mediaIds,
    images: referencedMedia,
  });
  if (isRecord(thread.card) && 'state' in thread.card && !nativeCard) return null;
  const actions = nativeId(post.revisionId)
    ? projectCommunityActionAdvice(thread, { threadId: thread.id, postRevisionId: post.revisionId })
    : undefined;
  const reactionsPresent = Object.hasOwn(thread, 'reactions');
  const reactions = reactionsPresent ? communityReactionCounts(thread.reactions) : undefined;
  if (reactionsPresent && reactions === null) return null;
  const viewerPresent = Object.hasOwn(thread, 'viewerReaction');
  if (
    admitViewer &&
    viewerPresent &&
    thread.viewerReaction !== null &&
    !reactionKinds.has(thread.viewerReaction as ReactionKind)
  )
    return null;
  const reviewTarget = projectCommunityReviewTarget(thread.reviewContext);
  const parentContext = nativeCard ? projectCommunityParentContext(thread.card) : undefined;
  const review = expected.threadKind === 'review';
  const reviewBodyAdmitted = review && (!nativeCard || nativeCard.presentation);
  const citations =
    Array.isArray(post.voteCitations) && post.voteCitations.length <= 5 ? post.voteCitations : [post.voteCitation];
  const standardRating = review
    ? citations
        .filter(communityCitation)
        .map(standardBookReviewRating)
        .find((rating) => rating !== undefined)
    : undefined;
  const criterion = review && expected.reviewQuery?.ratingQuestionId;
  const opening = !review && (!nativeCard || nativeCard.presentation) ? discussionOpening(post.body) : undefined;
  const summary = reviewBodyAdmitted ? documentExcerpt(post.body, 280).text : (opening?.text ?? '');
  const projected: CommunityThread = {
    ...(reviewTarget ? { reviewTarget } : {}),
    ...(parentContext ? { parentContext } : {}),
    id: thread.id,
    title: thread.title,
    authorId: thread.authorId,
    boardId: thread.boardId,
    createdAt: thread.createdAt,
    ...(typeof thread.publishedAt === 'string' &&
    thread.publishedAt.length <= 40 &&
    Number.isFinite(Date.parse(thread.publishedAt))
      ? { publishedAt: thread.publishedAt }
      : {}),
    summary,
    ...(opening &&
      !opening.complete &&
      nativeId(post.revisionId) && {
        continuation: { postId: post.id, revisionId: post.revisionId },
      }),
    licence: post.licence,
    ...(nativeId(post.revisionId) ? { postRevisionId: post.revisionId } : {}),
    ...(standardRating === undefined ? {} : { bookRating: standardRating }),
    ...(criterion && { matchedCitation: matchingCitation(criterion, post.voteCitation, post.voteCitations) }),
    ...(citationPresent ? { voteCitation: post.voteCitation as CommunityVoteCitation | null } : {}),
    ...(reactionsPresent ? { reactions: reactions! } : {}),
    ...(admitViewer && viewerPresent ? { viewerReaction: thread.viewerReaction as ReactionKind | null } : {}),
    ...(card ? { card } : {}),
    ...(nativeCard ? { nativeCard } : {}),
    ...(actions ? { actions } : {}),
  };
  if (!withinCommunityBytes(projected, COMMUNITY_PROJECTED_BYTES)) return null;
  if (!review && nativeCard?.presentation?.spoiler && nativeId(post.revisionId)) {
    const revealed = discussionOpening(post.body, true);
    const spoilerPreview = {
      postId: post.id,
      revisionId: post.revisionId,
      text: revealed.text,
      ...(!revealed.complete && { truncated: true as const }),
    };
    const withPreview = { ...projected, spoilerPreview };
    if (withinCommunityBytes(withPreview, COMMUNITY_PROJECTED_BYTES)) return withPreview;
  }
  if (reviewBodyAdmitted && hasDocumentContent(post.body)) {
    const withBody = { ...projected, reviewBody: post.body, reviewPostId: post.id };
    if (withinCommunityBytes(withBody, COMMUNITY_PROJECTED_BYTES)) return withBody;
    const preview = { ...projected, reviewBodyTruncated: true as const };
    if (withinCommunityBytes(preview, COMMUNITY_PROJECTED_BYTES)) return preview;
  }
  return projected;
}

/** A current mixed-feed row may be admitted through its publication place or exact Subject reference. */
export function projectCommunityFeedThread(
  value: unknown,
  contextValue: unknown,
  subject: string,
  kind: CommunityKind | 'question',
  source: CommunityFeedSource,
  admitViewer: boolean,
) {
  if (
    !isRecord(contextValue) ||
    !isRecord(contextValue.place) ||
    !nativeId(contextValue.place.id) ||
    !isRecord(value) ||
    value.placeId !== contextValue.place.id ||
    (value.question === true) !== (kind === 'question') ||
    (source !== 'direct' && source !== 'realm' && source !== 'both')
  )
    return;
  const request: CommunityRequest = {
    kind: 'subjectThreads',
    id: subject,
    place: contextValue.place.id,
    threadKind: kind === 'review' ? 'review' : 'discussion',
    limit: 1,
  };
  const context = communityContext(contextValue, request);
  if (!context || (source !== 'direct' && (kind === 'question' || context.place.kind !== 'realm'))) return;
  const thread = project(value, request, admitViewer, {
    direct: source !== 'realm',
    allowProtected: admitViewer,
  });
  if (thread) return { thread, place: context.place, source };
}

export function subjectFeedCanPublish(source: unknown, id: string, place = GLOBAL): boolean {
  const advice = communityEntry(source, { kind: 'subjectThreads', id, place, threadKind: 'discussion', limit: 1 });
  return advice?.state === 'current' && (advice.action === 'allowed' || advice.action === 'sign-in');
}

export function regionAuthorIds(region: CommunityRegion): string[] {
  return region.state === 'ready'
    ? region.threads
        .filter((thread) => !thread.nativeCard || thread.nativeCard.author !== null)
        .map((thread) => thread.authorId)
    : [];
}

/** One native page per placed region and one shared public identity batch; continuations are never drained. */
export async function readSubjectCommunity(
  client: KernelClient,
  subjectId: string,
  kinds: readonly CommunityKind[],
  paged = false,
  cursor?: string,
  requestedReader?: string | null,
  requestedPlace = GLOBAL,
  literaryReviewPreview = false,
): Promise<SubjectCommunity> {
  const entries = await Promise.all(
    [...new Set(kinds)].map(async (kind): Promise<[CommunityKind, CommunityRegion]> => {
      const limit = paged
        ? COMMUNITY_PAGE_LIMIT
        : kind === 'review' && literaryReviewPreview
          ? LITERARY_REVIEW_PREVIEW_LIMIT
          : COMMUNITY_PREVIEW_LIMIT;
      const request: CommunityRequest = {
        kind: 'subjectThreads',
        id: subjectId,
        place: requestedPlace,
        threadKind: kind,
        limit,
        ...(cursor !== undefined ? { cursor } : {}),
      };
      if (cursor !== undefined && (!paged || !validCursor(cursor))) return [kind, { state: 'unavailable', request }];
      try {
        const result = await client.subjects({ id: subjectId }).threads.get({
          query: {
            place: requestedPlace,
            kind,
            limit: String(limit),
            ...(cursor !== undefined ? { cursor } : {}),
          },
        });
        if (isPlatformClosedProblem(result.status, result.error?.value)) return [kind, { state: 'closed', request }];
        const region = composedCommunityRegion(
          { status: result.status, body: result.error ? result.error.value : result.data },
          request,
          typeof requestedReader === 'string',
        );
        return [kind, region];
      } catch (error) {
        return [kind, { state: isPlatformClosedError(error) ? 'closed' : 'unavailable', request }];
      }
    }),
  );
  const authorIds = entries.flatMap(([, region]) => regionAuthorIds(region));
  return {
    regions: Object.fromEntries(entries),
    authors: await readPageAuthors(client, authorIds),
    now: new Date().toISOString(),
    reader: requestedReader ?? null,
    sourceKey: crypto.randomUUID(),
  };
}

function stripViewerReaction(row: unknown): unknown {
  if (!isRecord(row)) return row;
  const { viewerReaction: _viewerReaction, ...thread } = row;
  if (!isRecord(thread.firstPost)) return thread;
  const { viewerReaction: _firstPostViewerReaction, ...firstPost } = thread.firstPost;
  return { ...thread, firstPost };
}

function stripSubjectThreadViewerSlots(
  reads: SubjectPageData['reads'],
  plan: ReturnType<typeof planReads>,
): SubjectPageData['reads'] {
  const next = { ...reads };
  for (const [key, descriptor] of Object.entries(plan.reads)) {
    if (descriptor.kind !== 'subjectThreads') continue;
    const read = next[key];
    if (!read || !isRecord(read.body) || !Array.isArray(read.body.threads)) continue;
    next[key] = { ...read, body: { ...read.body, threads: read.body.threads.map(stripViewerReaction) } };
  }
  return next;
}

/** Decode only the existing native DTO. A failed/unrequested read cannot become an empty invitation. */
function decodeCommunityRegion(
  read: { status: number; body: unknown } | undefined,
  expected?: CommunityRequest,
  admitViewer: boolean | 'following' = false,
): CommunityRegion {
  if (!read) return { state: 'unavailable' };
  if (isPlatformClosedProblem(read.status, read.body)) return { state: 'closed' };
  if (
    expected?.cursor &&
    isRecord(read.body) &&
    ((read.status === 400 && read.body.code === 'invalid_cursor') ||
      (read.status === 409 && read.body.code === 'stale_cursor'))
  )
    return { state: 'expired' };
  if (
    read.status !== 200 ||
    !expected ||
    !Number.isInteger(expected.limit) ||
    expected.limit < 1 ||
    expected.limit > COMMUNITY_PAGE_LIMIT ||
    !isRecord(read.body) ||
    read.body.following !== (admitViewer === 'following' ? true : undefined) ||
    (admitViewer === 'following' &&
      (expected.threadKind !== 'review' || 'reviewTotal' in read.body || 'reviewTags' in read.body)) ||
    !withinCommunityBytes(read.body, expected.limit * COMMUNITY_ROW_BYTES + 64 * 1024) ||
    !Array.isArray(read.body.threads) ||
    read.body.threads.length > expected.limit ||
    (read.body.next !== null && !validCursor(read.body.next))
  )
    return { state: 'unavailable' };
  try {
    const acknowledged = parseSubjectReviewQuery(read.body.reviewQuery);
    if (
      read.body.sort !== expected.sort ||
      (read.body.reviewQuery !== undefined && !acknowledged) ||
      acknowledged?.reviewTagId !== expected.reviewQuery?.reviewTagId ||
      acknowledged?.q !== expected.reviewQuery?.q ||
      acknowledged?.ratingQuestionId !== expected.reviewQuery?.ratingQuestionId ||
      acknowledged?.stars !== expected.reviewQuery?.stars
    )
      return { state: 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
  const context = communityContext(read.body.context, expected);
  const reactionsAsOf = Object.hasOwn(read.body, 'reactionsAsOf')
    ? communityReactionFreshness(read.body.reactionsAsOf)
    : undefined;
  const entry = communityEntry(read.body.entry, expected);
  if (!context || reactionsAsOf === undefined || entry === undefined) return { state: 'unavailable' };
  try {
    const threads: CommunityThread[] = [];
    const occurrences = new Map<string, number>();
    for (const row of read.body.threads) {
      if (expected.threadKind === 'review' && (!isRecord(row) || row.placeId !== expected.place))
        return { state: 'unavailable' };
      const thread = project(row, expected, !!admitViewer);
      if (!thread) return { state: 'unavailable' };
      const occurrence = occurrences.get(thread.id) ?? 0;
      occurrences.set(thread.id, occurrence + 1);
      threads.push({ ...thread, rowKey: `${thread.id}:${occurrence}`, position: threads.length });
    }
    const reviewTotal =
      expected.threadKind === 'review' ? admittedReviewTotal(read.body.reviewTotal, threads.length) : undefined;
    const selected = expected.reviewQuery?.reviewTagId;
    const reviewTags = !selected && !expected.cursor && admittedReviewTags(read.body.reviewTags, reviewTotal);
    return {
      state: 'ready',
      ...(reviewTags ? { reviewTags } : {}),
      ...(selected && tagName(read.body.selectedReviewTagName)
        ? { selectedReviewTagName: read.body.selectedReviewTagName }
        : {}),
      threads,
      next: read.body.next,
      context,
      reactionsAsOf,
      entry,
      ...(reviewTotal === undefined ? {} : { reviewTotal }),
    };
  } catch {
    return { state: 'unavailable' };
  }
}

// Preserve the original request even on failure; recovery never silently starts a different window.
export function composedCommunityRegion(
  read: { status: number; body: unknown } | undefined,
  expected?: CommunityRequest,
  admitViewer: boolean | 'following' = false,
): CommunityRegion {
  const region = decodeCommunityRegion(read, expected, admitViewer);
  return expected ? { ...region, request: { ...expected } } : region;
}

function literaryCommunityOverview(page: SubjectPageData): boolean {
  if (page.account || (page.requestedView ?? 'overview') !== 'overview') return false;
  const reading = subjectRead(page);
  const type = reading?.subject.type ?? page.catalogue?.type;
  if (!type) return false;
  const bases = page.catalogue?.state === 'released' ? page.catalogue.definitions?.types[type]?.bases : undefined;
  const summary = reading?.body.summary;
  const ancestors =
    isRecord(summary) && Array.isArray(summary.types)
      ? summary.types.filter((value): value is string => typeof value === 'string')
      : undefined;
  return literaryReaderType(type, bases ?? ancestors);
}

type ReviewVisit = {
  place: string;
  editionId?: string;
  cursor: string | undefined;
  node: string | undefined;
  sort: CommunityRequest['sort'];
  reviewQuery: CommunityRequest['reviewQuery'];
  authorization: string | undefined;
};

/** A choice of review place never selects a factual Context. Only Content can admit this window. */
async function readCommunityThreads(
  client: KernelClient,
  request: CommunityRequest,
  visit: Pick<ReviewVisit, 'editionId' | 'authorization'>,
  signal?: AbortSignal,
) {
  try {
    const result = await client.subjects({ id: request.id }).threads.get({
      query: {
        place: request.place,
        kind: request.threadKind,
        limit: String(request.limit),
        ...(request.sort ? { sort: request.sort } : {}),
        ...(request.cursor ? { cursor: request.cursor } : { reviewTotal: '1' as const }),
        ...request.reviewQuery,
      },
      ...(visit.authorization ? { headers: { authorization: visit.authorization } } : {}),
      fetch: { cache: 'no-store', ...(signal ? { signal } : {}) },
    });
    signal?.throwIfAborted();
    const region = composedCommunityRegion(
      { status: result.status, body: result.error ? result.error.value : result.data },
      request,
      !!visit.authorization,
    );
    const id = request.reviewQuery?.ratingQuestionId;
    if (region.state === 'ready' && id && visit.authorization && visit.editionId === request.id) {
      // Only the admitted window can request its selected meaning. No question directory or vote read.
      const result = await readQuestionPoint(client, id, visit.authorization, signal);
      signal?.throwIfAborted();
      const question = result.status === 'ready' ? result.question : undefined;
      region.editionQuestion =
        question &&
        (question.realmId
          ? activeRealmQuestion(question, question.realmId, 'release')
          : question.grain === 'work' || question.grain === 'release')
          ? question
          : null;
    }
    return region;
  } catch (error) {
    signal?.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable', request } satisfies CommunityRegion;
  }
}

// Keep the address, summary and filters of the requested page. Only the last admitted
// response supplies cards, place, command advice and activity. No read for a partial page.
async function fillCommunityPage(
  client: KernelClient,
  initial: Extract<CommunityRegion, { state: 'ready' }>,
  request: CommunityRequest,
  authorization: string | undefined,
  signal: AbortSignal,
): Promise<CommunityRegion> {
  const { value, reason } = await readSparseWindows<CommunityRegion>({
    cursor: request.cursor ?? null,
    signal,
    read: async (cursor) =>
      !cursor || cursor === request.cursor
        ? initial
        : readCommunityThreads(client, { ...request, cursor }, { authorization }, signal),
    next: (page) => (page.state === 'ready' && !page.threads.length ? page.next : null),
  });
  if (value.state !== 'ready') return value;
  if (reason === 'cycle') return { state: 'expired', request };
  if (!value.request?.cursor) return value;
  const first = initial.context;
  const last = value.context;
  if (
    first.source?.partition !== last.source?.partition ||
    first.source?.epoch !== last.source?.epoch ||
    (first.place.kind === 'realm' &&
      (last.place.kind !== 'realm' || first.place.headRevisionId !== last.place.headRevisionId))
  )
    return { state: 'expired', request };
  return {
    ...value,
    request,
    contentCursor: value.request.cursor,
    ...(initial.reviewTags ? { reviewTags: initial.reviewTags } : {}),
    ...(initial.reviewTotal ? { reviewTotal: initial.reviewTotal } : {}),
    ...(initial.editionQuestion !== undefined ? { editionQuestion: initial.editionQuestion } : {}),
  };
}

/** Use the guarded composition leaves and their exact cursor, with one shared public identity batch. */
export async function withComposedCommunity(
  client: KernelClient,
  loaded: SubjectPageLoad,
  signal?: SubjectPageReadLifetime,
  reviewVisit?: ReviewVisit,
  selected?: { kind: CommunityKind; node: string | undefined; authorization: string | undefined },
): Promise<SubjectPageLoad> {
  assertSubjectPageReadActive(signal);
  if (loaded.kind !== 'page' || !loaded.page.subject || loaded.page.account) return loaded;
  const plan = planReads(platformRegistry, loaded.page.document as CompositionDocument, {
    ...pageContext(loaded.page),
    literaryReviewPreview: literaryCommunityOverview(loaded.page),
  });
  const reader = loaded.page.requestedReader ?? null;
  const reads = reader === null ? stripSubjectThreadViewerSlots(loaded.page.reads, plan) : loaded.page.reads;
  const nodes: Record<string, CommunityRegion> = {};
  const regions: SubjectCommunity['regions'] = {};
  let placedReviews: CommunityRegion | undefined;
  for (const [node, key] of Object.entries(plan.nodes)) {
    const descriptor = plan.reads[key];
    if (descriptor?.kind !== 'subjectThreads') continue;
    let region: CommunityRegion;
    if (reviewVisit && descriptor.threadKind === 'review') {
      const request: CommunityRequest = {
        ...descriptor,
        place: reviewVisit.place,
        ...(reviewVisit.cursor ? { cursor: reviewVisit.cursor } : {}),
        ...(reviewVisit.sort ? { sort: reviewVisit.sort } : {}),
        ...(reviewVisit.reviewQuery ? { reviewQuery: reviewVisit.reviewQuery } : {}),
      };
      // Discard the Global preview even on refusal. Never keep two lists under one heading.
      delete reads[key];
      region =
        reviewVisit.node && node !== reviewVisit.node
          ? { state: 'unavailable', request }
          : (placedReviews ??= await readCommunityThreads(client, request, reviewVisit, signal));
    } else {
      region = composedCommunityRegion(reads[key], descriptor, reader !== null);
    }
    if (
      selected &&
      signal &&
      selected.kind === descriptor.threadKind &&
      (selected.node ? node === selected.node : !regions[selected.kind]) &&
      (reader === null) === (selected.authorization === undefined) &&
      region.state === 'ready' &&
      !region.threads.length &&
      region.next &&
      region.request
    ) {
      region = await fillCommunityPage(client, region, region.request, selected.authorization, signal);
    }
    nodes[node] = region;
    regions[descriptor.threadKind] ??= region;
  }
  const authorIds = Object.values(nodes).flatMap(regionAuthorIds);
  assertSubjectPageReadActive(signal);
  const authors = await readPageAuthors(client, authorIds, signal);
  assertSubjectPageReadActive(signal);
  return {
    ...loaded,
    page: {
      ...loaded.page,
      reads,
      community: {
        nodes,
        regions,
        authors,
        now: new Date().toISOString(),
        reader,
        contextId: loaded.page.context?.id ?? null,
        // An observation replacement retires its visit even at an identical URL.
        sourceKey: crypto.randomUUID(),
      },
    },
  };
}

/** Tab availability comes exclusively from the native composition status. */
export function communityOverview(overview: SubjectPageData): SubjectPageData {
  return overview;
}

/** Standalone compatibility loader. The actual page query consumes composition leaves through withComposedCommunity. */
export async function withSubjectCommunity(
  client: KernelClient,
  loaded: SubjectPageLoad,
  view?: string,
  cursor?: string,
): Promise<SubjectPageLoad> {
  if (loaded.kind !== 'page' || !loaded.page.subject || loaded.page.account) return loaded;
  if (loaded.page.requestedRealm || (loaded.page.context && loaded.page.context.population.kind !== 'global'))
    return loaded;
  const kinds = communityKinds(loaded.page.document.content);
  if (!kinds.length) return loaded;
  const community = await readSubjectCommunity(
    client,
    loaded.page.subject,
    kinds,
    (view ?? loaded.page.requestedView ?? 'overview') !== 'overview',
    cursor,
    loaded.page.requestedReader ?? null,
    GLOBAL,
    literaryCommunityOverview(loaded.page),
  );
  community.contextId = loaded.page.context?.id ?? null;
  return { ...loaded, page: { ...loaded.page, community } };
}
