import { projectPublicConversationActivity } from './community-projection/index.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readAcceptedAnswerPreview } from './accepted-answer.ts';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';
import answerCandidates from './subject-answer-candidates.sql';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { ConversationActivitySelection } from './conversation-activity.ts';
import type { FeedAuthor, FeedReactionCounts } from './feed-contract.ts';
import { prepareFeedContentContext } from './feed-context.ts';
import { feedPresentation } from './feed-summary.ts';
import { feedCapabilities } from './adapters/feed-bind.ts';
import type { Anchored, AnchoredPosition, FeedParentContext, FeedReviewContext, ReadContext } from './model.ts';
import { readDocumentMediaPresentations, type DocumentImagePresentation } from './media-presentation.ts';
import type { MediaDependencies } from './media.ts';
import {
  createContentReadingCardBatch,
  type ReadingPageDependencies,
  type SelectedReadingCardReaction,
  type SelectedReadingCardBatchResult,
  type SelectedReadingCardReference,
} from './reading-page.ts';
import {
  ContentNotFoundError,
  type ReactionCountFreshness,
  type ThreadView,
  type ViewerReactionKind,
} from './reads.ts';
import {
  staleSubjectThreadActivity,
  type SubjectThreadConversationActivity,
} from './subject-threads-conversation-activity.ts';

export type SubjectThreadCardDependencies = ReadingPageDependencies & MediaDependencies;

type CardAuthor =
  | Readonly<{ state: 'current'; identity: FeedAuthor }>
  | Readonly<{ state: 'unavailable' }>
  | Readonly<{ state: 'withheld' }>;

type CardMedia = Readonly<{
  state: 'none' | 'available' | 'unavailable' | 'withheld';
  images: readonly DocumentImagePresentation[];
}>;

type CardComments =
  | Readonly<{
      state: 'current';
      cohort: 'public';
      count: Readonly<{ kind: 'exact' | 'lower-bound'; value: number }>;
      lastActivityAt: string | null;
      source: Readonly<{ epoch: number; position: string }>;
    }>
  | Readonly<{ state: 'unavailable' | 'withheld' }>;

export type SubjectThreadCard = Readonly<{
  state: 'current' | 'erased';
  authors: Readonly<{ thread: CardAuthor; openingPost: CardAuthor }>;
  presentation:
    | Readonly<{ state: 'current'; language: string | null; spoiler: boolean }>
    | Readonly<{ state: 'withheld' }>;
  media: CardMedia;
  comments: CardComments;
  actions: Readonly<{
    state: 'current' | 'unavailable' | 'not_applicable';
    retryable: boolean;
    references: SelectedReadingCardBatchResult['actions']['references'];
  }>;
  reply: Readonly<{ state: 'available' | 'sign_in_required' | 'denied' | 'withheld' | 'unavailable' }>;
  watch:
    | Readonly<{ state: 'current'; watching: boolean }>
    | Readonly<{ state: 'sign_in_required' }>
    | Readonly<{ state: 'unavailable'; retryable: true }>
    | Readonly<{ state: 'withheld' }>;
  parentContext?: FeedParentContext;
  acceptedAnswer?: Readonly<{ postId: string; revisionId: string; excerpt: string | null }>;
  currentness: Readonly<{
    source: 'current';
    place: 'current';
    authors: 'current' | 'unavailable' | 'not_applicable';
    reactions: 'current' | 'unavailable' | 'not_applicable';
    actions: 'current' | 'unavailable' | 'not_applicable';
    watch: 'current' | 'sign_in_required' | 'unavailable' | 'not_applicable';
    media: 'current' | 'unavailable' | 'not_applicable';
    comments: 'current' | 'unavailable' | 'not_applicable';
  }>;
}>;

type CardReactions = Readonly<{ reactions?: FeedReactionCounts; viewerReaction?: ViewerReactionKind | null }>;

export type SubjectThreadCardEntry = ThreadView &
  CardReactions &
  Readonly<{
    firstPost: ThreadView['firstPost'] & CardReactions;
    card: SubjectThreadCard;
    reviewContext?: FeedReviewContext;
  }>;

function reactionFields(item: SelectedReadingCardReaction): CardReactions {
  return {
    ...(item.state === 'current' ? { reactions: (item.counts ?? {}) as FeedReactionCounts } : {}),
    ...(item.viewerSelection !== undefined ? { viewerReaction: item.viewerSelection as ViewerReactionKind | null } : {}),
  };
}

export type SubjectThreadCardProjection = Readonly<{
  entries: readonly SubjectThreadCardEntry[];
  anchors: readonly AnchoredPosition[];
  reactionsAsOf: ReactionCountFreshness | null;
}>;

type CurrentCardSelection = Omit<SelectedReadingCardBatchResult['selected'][number], 'state'> & {
  state: 'current' | 'erased';
};

function revisionId(thread: ThreadView): string | null {
  return 'revisionId' in thread.firstPost ? thread.firstPost.revisionId : null;
}

function cardReference(thread: ThreadView, subjectId: string | undefined): SelectedReadingCardReference {
  return {
    type: 'content.thread',
    id: thread.id,
    placeId: thread.placeId,
    sourceRevisionId: revisionId(thread),
    ...(subjectId ? { subjectId } : {}),
  };
}

function contentReference(thread: ThreadView) {
  return {
    key: thread.id,
    threadId: thread.id,
    postId: thread.firstPost.id,
    initialThread: thread,
    initialPost: thread.firstPost,
  } as const;
}

function author(
  state: CurrentCardSelection['state'],
  id: string | undefined,
  authors: SelectedReadingCardBatchResult['authors'],
): CardAuthor {
  if (state === 'erased' || !id) return { state: 'withheld' };
  if (authors.state !== 'current') return { state: 'unavailable' };
  const item = authors.items.find((candidate) => candidate.id === id);
  return item
    ? {
        state: 'current',
        identity: { displayName: item.displayName, handle: item.handle, avatar: item.avatar },
      }
    : { state: 'unavailable' };
}

function comments(
  selection: ConversationActivitySelection | undefined,
  selectedState: CurrentCardSelection['state'],
  postAvailability: ThreadView['firstPost']['availability'],
): CardComments {
  if (selectedState === 'erased' || postAvailability !== 'available') return { state: 'withheld' };
  if (!selection) throw new ProblemError('dependency_unavailable');
  const activity = projectPublicConversationActivity(selection);
  if (selection.status !== 'current' || activity.state !== 'current') return { state: 'withheld' };
  return {
    ...activity,
    source: {
      epoch: selection.witness.source.epoch,
      position: selection.witness.source.position.toString(),
    },
  };
}

function mediaFor(
  post: ThreadView['firstPost'],
  selectedState: CurrentCardSelection['state'],
  images: ReadonlyMap<string, DocumentImagePresentation>,
): CardMedia {
  if (selectedState === 'erased') return { state: 'withheld', images: [] };
  if (post.availability !== 'available') return { state: 'unavailable', images: [] };
  if (post.mediaIds.length === 0) return { state: 'none', images: [] };
  const selected = post.mediaIds.map((id) => images.get(id));
  if (selected.some((image) => !image || image.containerId !== post.threadId))
    return { state: 'unavailable', images: [] };
  return { state: 'available', images: selected as DocumentImagePresentation[] };
}

async function readMedia(
  dependencies: SubjectThreadCardDependencies,
  context: ReadContext,
  posts: readonly ThreadView['firstPost'][],
): Promise<ReadonlyMap<string, DocumentImagePresentation>> {
  requireAccessDeadline(context.deadline);
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const post of posts) {
    if (post.availability !== 'available') continue;
    if (post.mediaIds.length > 32 || new Set(post.mediaIds).size !== post.mediaIds.length)
      throw new ProblemError('dependency_unavailable');
    for (const id of post.mediaIds) {
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  const images = new Map<string, DocumentImagePresentation>();
  for (let offset = 0; offset < ids.length; offset += 32) {
    requireAccessDeadline(context.deadline);
    const page = await readDocumentMediaPresentations(dependencies, context.actor, ids.slice(offset, offset + 32), {
      deadline: context.deadline,
      routeKey: dependencies.routeKey,
    });
    requireAccessDeadline(context.deadline);
    for (const image of page.images) images.set(image.id, image);
  }
  requireAccessDeadline(context.deadline);
  return images;
}

function watch(
  result: SelectedReadingCardBatchResult,
  threadId: string,
  selectedState: CurrentCardSelection['state'],
): SubjectThreadCard['watch'] {
  if (selectedState === 'erased') return { state: 'withheld' };
  if (result.watch.state === 'sign_in_required') return { state: 'sign_in_required' };
  if (result.watch.state === 'unavailable') return { state: 'unavailable', retryable: true };
  const item = result.watch.items.find((candidate) => candidate.threadId === threadId);
  if (!item) throw new ProblemError('dependency_unavailable');
  if (item.state === 'current' && item.watching !== undefined) return { state: 'current', watching: item.watching };
  if (item.state === 'sign_in_required') return { state: 'sign_in_required' };
  return { state: 'unavailable', retryable: true };
}

function equalNativeThread(selected: ThreadView, current: ThreadView | null): boolean {
  if (!current) return false;
  return JSON.stringify(selected) === JSON.stringify(current);
}

/** Probe only retained cards together. Release the checkout before preparing exact reply disclosure. */
async function readAnswers(
  dependencies: SubjectThreadCardDependencies,
  discussions: readonly ThreadView[],
  context: ReadContext,
) {
  const answers = new Map<string, NonNullable<Awaited<ReturnType<typeof readAcceptedAnswerPreview>>>>();
  if (!discussions.length) return answers;
  const candidates = await withSubjectDiscussionReadSnapshot(dependencies.pool, context.deadline, (client) =>
    nativeSourceQuery(client, answerCandidates, {
      ids: discussions.map((thread) => thread.id),
      routes: discussions.map((thread) => thread.route),
    }),
  );
  const selected = new Set(candidates.map((row) => row.thread_id));
  for (const thread of discussions) {
    if (!selected.has(thread.id)) continue;
    const answer = await readAcceptedAnswerPreview(dependencies, thread, context.actor, context.deadline).catch(
      (error: unknown) => {
        if (
          error instanceof ContentNotFoundError ||
          (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden'))
        )
          return null;
        throw error;
      },
    );
    if (answer) answers.set(thread.id, answer);
  }
  return answers;
}

/** Adds bounded card fields around Subject's selected native threads and retains every final source check. */
export async function projectSubjectThreadCards(
  dependencies: SubjectThreadCardDependencies,
  scope: Readonly<{
    subjectId?: string;
    observeThreads(ids: readonly string[], current: ReadContext): Promise<readonly Anchored<ThreadView | null>[]>;
  }>,
  selected: readonly ThreadView[],
  context: ReadContext,
  activitySnapshot: SubjectThreadConversationActivity,
  finalDisclosure: () => Promise<void>,
): Promise<SubjectThreadCardProjection> {
  if (selected.length > 20) throw new RangeError('At most 20 Subject thread cards');
  if (selected.length === 0) {
    await finalDisclosure();
    return { entries: [], anchors: [], reactionsAsOf: null };
  }

  const references = selected.map((thread) => cardReference(thread, scope.subjectId));
  const { observeThreads } = scope;
  const cards = await createContentReadingCardBatch(dependencies, references, context.actor, context.deadline, {
    openingPostReactionsOnly: selected.every((thread) => thread.comment),
    observeThreads: async (ids, current) => {
      const rows = await observeThreads(ids, current);
      return new Map(ids.map((id, index) => [id, rows[index]!]));
    },
  });
  const initialActivity = activitySnapshot.selected;
  const content = await prepareFeedContentContext(
    dependencies,
    feedCapabilities().enrichment,
    selected.map(contentReference),
    context,
    [],
    {
      observeThreads,
    },
  );

  const cardResult = await cards.finish();
  const contentResult = await content.finish();
  const cardById = new Map(cardResult.selected.map((item) => [item.reference.id, item]));
  const mediaPosts: ThreadView['firstPost'][] = [];
  type FeedContextValue = NonNullable<ReturnType<typeof contentResult.contexts.get>>;
  const ready: {
    thread: ThreadView;
    selected: CurrentCardSelection;
    post: NonNullable<FeedContextValue['post']>;
    context: FeedContextValue;
  }[] = [];

  for (const thread of selected) {
    const selectedCard = cardById.get(thread.id);
    if (!selectedCard) throw new ProblemError('dependency_unavailable');
    if (selectedCard.state === 'withheld') continue;
    const currentSelection: CurrentCardSelection = {
      ...selectedCard,
      state: selectedCard.state === 'erased' ? 'erased' : 'current',
    };
    const composed = contentResult.contexts.get(thread.id);
    if (!composed?.thread || !composed.post) continue;
    if (
      !equalNativeThread(thread, composed.thread) ||
      JSON.stringify(thread.firstPost) !== JSON.stringify(composed.post)
    )
      throw new ProblemError('dependency_unavailable');
    if (currentSelection.state === 'current') mediaPosts.push(composed.post);
    ready.push({ thread, selected: currentSelection, post: composed.post, context: composed });
  }

  const images = await readMedia(dependencies, context, mediaPosts);
  const answers = await readAnswers(
    dependencies,
    ready.flatMap(({ thread, selected }) =>
      selected.state === 'current' && thread.kind === 'discussion' && !thread.comment ? [thread] : [],
    ),
    context,
  );
  await finalDisclosure();
  const finalActivity = await activitySnapshot.confirm(context.deadline);
  if (staleSubjectThreadActivity(finalActivity)) throw new ProblemError('dependency_unavailable');
  const activityById = new Map(finalActivity.map((item) => [item.threadId, item]));
  const entries: SubjectThreadCardEntry[] = [];
  let hasCurrentReaction = false;
  for (const item of ready) {
    const activitySelection = activityById.get(item.thread.id);
    const reactions = cardResult.reactions.items.find((reaction) =>
      item.thread.comment
        ? reaction.type === 'content.post' && reaction.id === item.post.id
        : reaction.type === 'content.thread' && reaction.id === item.thread.id,
    );
    const reactionCurrent =
      item.selected.state === 'current' &&
      (item.thread.comment || cardResult.currentness.reactions === 'current') &&
      reactions?.state === 'current';
    if (reactionCurrent) hasCurrentReaction = true;
    const threadAuthorId = item.thread.authorId;
    const openingAuthorId =
      item.post.availability === 'available' && 'authorId' in item.post ? item.post.authorId : undefined;
    const actionReferences =
      item.selected.state === 'current' && cardResult.actions.state === 'current'
        ? cardResult.actions.references.filter(
            (reference) => reference.id === item.thread.id || reference.id === item.post.id,
          )
        : [];
    const reply = item.selected.state === 'current' ? item.selected.reply : { state: 'withheld' as const };
    const cardMedia = mediaFor(item.post, item.selected.state, images);
    const presentation =
      item.selected.state === 'current' && item.post.availability === 'available'
        ? { state: 'current' as const, ...feedPresentation(item.post.body) }
        : { state: 'withheld' as const };
    // A public total and timestamp are not evidence for an account with a per-post denial.
    const commentView =
      context.actor.kind === 'account' && item.thread.kind === 'discussion'
        ? { state: 'withheld' as const }
        : comments(activitySelection, item.selected.state, item.post.availability);
    const authorView = {
      thread: author(item.selected.state, threadAuthorId, cardResult.authors),
      openingPost: author(item.selected.state, openingAuthorId, cardResult.authors),
    };
    const authorsCurrent =
      cardResult.authors.state === 'current' &&
      authorView.thread.state !== 'unavailable' &&
      authorView.openingPost.state !== 'unavailable';
    const watchView = watch(cardResult, item.thread.id, item.selected.state);
    const answer = answers.get(item.thread.id);
    const card: SubjectThreadCard = {
      ...(answer ? { acceptedAnswer: answer.value } : {}),
      state: item.selected.state,
      authors: authorView,
      presentation,
      media: cardMedia,
      comments: commentView,
      actions: {
        state: item.selected.state === 'erased' ? 'not_applicable' : cardResult.actions.state,
        retryable: item.selected.state !== 'erased' && cardResult.actions.retryable,
        references: actionReferences.filter((reference) => reference.state === 'current'),
      },
      reply,
      watch: watchView,
      ...(item.context.parentContext ? { parentContext: item.context.parentContext } : {}),
      currentness: {
        source: 'current',
        place: 'current',
        authors: item.selected.state === 'current' ? (authorsCurrent ? 'current' : 'unavailable') : 'not_applicable',
        reactions: item.selected.state === 'erased' ? 'not_applicable' : reactionCurrent ? 'current' : 'unavailable',
        actions: item.selected.state === 'erased' ? 'not_applicable' : cardResult.currentness.actions,
        watch:
          item.selected.state === 'erased'
            ? 'not_applicable'
            : watchView.state === 'current'
              ? 'current'
              : watchView.state === 'sign_in_required'
                ? 'sign_in_required'
                : 'unavailable',
        media:
          cardMedia.state === 'none' || cardMedia.state === 'available'
            ? 'current'
            : cardMedia.state === 'withheld'
              ? 'not_applicable'
              : 'unavailable',
        comments:
          commentView.state === 'current'
            ? 'current'
            : commentView.state === 'withheld'
              ? 'not_applicable'
              : 'unavailable',
      },
    };
    entries.push({
      ...item.thread,
      ...(!item.thread.comment && reactionCurrent ? reactionFields(reactions) : {}),
      ...(item.thread.comment && item.selected.state === 'current' && reactions && item.post.availability === 'available'
        ? { firstPost: { ...item.post, ...reactionFields(reactions) } }
        : {}),
      ...(item.selected.state === 'current' && item.context.reviewContext
        ? { reviewContext: item.context.reviewContext }
        : {}),
      card,
    });
  }

  const anchors: AnchoredPosition[] = [
    ...cardResult.anchors,
    ...Array.from(answers.values(), (answer) => answer.anchor),
    ...contentResult.anchors,
    ...initialActivity.flatMap((item) => (item.status === 'current' ? [item.witness.source] : [])),
    ...finalActivity.flatMap((item) => (item.status === 'current' ? [item.witness.source] : [])),
  ];
  return {
    entries,
    anchors,
    reactionsAsOf: hasCurrentReaction ? cardResult.reactions.reactionsAsOf : null,
  };
}
