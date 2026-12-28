import { memoizedValue } from '../memoized.ts';
import { DocumentImagePresentationSchema } from './schemas.ts';
import { READING_PAGE_DOCUMENT_MEDIA_LIMIT } from './contract/reading-page.ts';
import { FeedViewerPersonalActionsSchema } from './feed-viewer-schema.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { FilterError, parseDiscoveryFilter } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { CoverSummarySchema, SubjectSummarySchema } from '../semantic/contract/index.ts';
import type { ThreadView } from './reads.ts';
import type { ItemView } from './model.ts';
import type {
  AccountDiscoverySummary,
  PublicReviewDiscoverySummary,
  PublicRealmDiscoverySummary,
} from '../search/index.ts';
import { CollectionCuratorSchema, CollectionDiscoverySummarySchema } from '../search/index.ts';
import { continuePageSchema } from '../library/contract/index.ts';
import { REACTION_KINDS } from './events.ts';
import type { ReactionCountFreshness, ViewerReactionKind } from './reads.ts';
import type { ReactionTarget } from './reactions.ts';
import { FeedParentContextSchema, FeedReviewContextSchema } from './feed-context-schema.ts';
import type { FeedParentContext } from './model.ts';
import {
  FEED_PAGE_LIMIT,
  FEED_PROSE_LIMIT,
  FEED_SUBJECT_MENTION_LIMIT,
  type FeedCollectionDiscoverySummary,
  type FeedContentSummary,
  type FeedFollowingCollectionSummary,
  type FeedItem,
  type PublishedFeedItem,
  type FeedPage,
} from './contract/index.ts';

const closed = { additionalProperties: false } as const;
const nullable = t.Union([t.String(), t.Null()]);
const uuid = t.String({ format: 'uuid' });
export const FeedSelectionIdSchema = t.String({ format: 'uuid' });
export type { FeedSelection } from './contract/feed.ts';

export const FeedKindSchema = t.String({ minLength: 1, maxLength: 256 });

/** Use the native kind.in literal grammar, including its UTF-8 byte and control-character bounds.
 * Exact IDs are preserved: no trimming, case folding or catalogue-type coercion. */
export function readFeedKind(kind: string | undefined): string | undefined {
  if (kind === undefined) return undefined;
  try {
    parseDiscoveryFilter({ kind: { in: [kind] } });
    return kind;
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map(({ code }) => ({ pointer: '/kind', code })),
      });
    throw error;
  }
}
const avatar = t.Object(
  {
    media: uuid,
    width: t.Integer({ minimum: 1 }),
    height: t.Integer({ minimum: 1 }),
    placeholder: t.Object({ thumbhash: t.String(), color: t.String() }, closed),
    variants: t.Array(
      t.Object({ format: t.Union([t.Literal('avif'), t.Literal('webp')]), width: t.Integer() }, closed),
    ),
    focalPoint: t.Union([t.Object({ x: t.Number(), y: t.Number() }, closed), t.Null()]),
    credit: t.Null(),
  },
  closed,
);
// The Accounts native discovery type owns these fields; no public profile fetch is performed by the feed.
const accountSummary = t.Unsafe<AccountDiscoverySummary>(
  t.Object(
    {
      id: uuid,
      accountKind: t.Union([t.Literal('actor'), t.Literal('organization')]),
      handle: nullable,
      displayName: nullable,
      automated: t.Boolean(),
      operatorId: t.Union([uuid, t.Null()]),
      avatar: t.Union([avatar, t.Null()]),
      verifiedAgent: t.Union([t.Object({ id: uuid, label: t.String(), type: t.String() }, closed), t.Null()]),
    },
    closed,
  ),
);
export const FeedAuthorSchema = t.Unsafe<Pick<AccountDiscoverySummary, 'displayName' | 'handle' | 'avatar'>>(
  t.Object({ displayName: nullable, handle: nullable, avatar: t.Union([avatar, t.Null()]) }, closed),
);
export type FeedAuthor = Static<typeof FeedAuthorSchema>;
export type FeedReactionTarget = Readonly<{
  targetKind: Extract<ReactionTarget['targetKind'], 'thread' | 'post'>;
  targetId: ReactionTarget['targetId'];
}>;
export type FeedReactionCounts = Partial<Record<ViewerReactionKind, number>>;
function reactionKind() {
  return memoizedValue(reactionKind, () => t.Union(REACTION_KINDS.map((kind) => t.Literal(kind))));
}
const reactionTarget = t.Unsafe<FeedReactionTarget>(
  t.Object({ targetKind: t.Union([t.Literal('thread'), t.Literal('post')]), targetId: uuid }, closed),
);
const reactionCounts = t.Unsafe<FeedReactionCounts>(
  t.Object(
    {
      upvote: t.Optional(t.Integer({ minimum: 1 })),
      downvote: t.Optional(t.Integer({ minimum: 1 })),
      like: t.Optional(t.Integer({ minimum: 1 })),
      love: t.Optional(t.Integer({ minimum: 1 })),
      laugh: t.Optional(t.Integer({ minimum: 1 })),
      insightful: t.Optional(t.Integer({ minimum: 1 })),
      sad: t.Optional(t.Integer({ minimum: 1 })),
    },
    closed,
  ),
);
const reactionFreshness = t.Unsafe<ReactionCountFreshness>(
  t.Object(
    {
      epoch: t.Integer({ minimum: 1 }),
      position: t.String({ pattern: '^[1-9][0-9]*$' }),
    },
    closed,
  ),
);
export type FeedReactionAdvice =
  | Readonly<{ target: FeedReactionTarget; state: 'current'; allowed: readonly ViewerReactionKind[] }>
  | Readonly<{ target: FeedReactionTarget; state: 'sign_in' | 'unavailable' }>;
function reactionAdvice() {
  return memoizedValue(reactionAdvice, () =>
    t.Unsafe<FeedReactionAdvice>(
      t.Union([
        t.Object(
          {
            target: reactionTarget,
            state: t.Literal('current'),
            allowed: t.Array(reactionKind(), { maxItems: REACTION_KINDS.length, uniqueItems: true }),
          },
          closed,
        ),
        t.Object({ target: reactionTarget, state: t.Union([t.Literal('sign_in'), t.Literal('unavailable')]) }, closed),
      ]),
    ),
  );
}
/** Feed-local only: Semantic summaries and public Search caches carry no viewer slot. */
export type FeedSubjectReactionKind = (typeof REACTION_KINDS)[number];
function feedSubjectReactions() {
  return memoizedValue(feedSubjectReactions, () => {
    const FeedSubjectReactionKindSchema = t.Unsafe<FeedSubjectReactionKind>(
      t.Union(REACTION_KINDS.map((kind) => t.Literal(kind))),
    );
    const subjectReactionCounts = t.Object(
      {
        upvote: t.Optional(t.Integer({ minimum: 1 })),
        downvote: t.Optional(t.Integer({ minimum: 1 })),
        like: t.Optional(t.Integer({ minimum: 1 })),
        love: t.Optional(t.Integer({ minimum: 1 })),
        laugh: t.Optional(t.Integer({ minimum: 1 })),
        insightful: t.Optional(t.Integer({ minimum: 1 })),
        sad: t.Optional(t.Integer({ minimum: 1 })),
      },
      closed,
    );
    const FeedSubjectReactionsSchema = t.Object(
      {
        target: t.Object({ targetKind: t.Literal('subject'), targetId: uuid }, closed),
        counts: t.Union([
          t.Object(
            {
              state: t.Literal('available'),
              values: subjectReactionCounts,
              asOf: t.Union([reactionFreshness, t.Null()]),
            },
            closed,
          ),
          t.Object({ state: t.Literal('unavailable') }, closed),
        ]),
        viewer: t.Optional(
          t.Union([
            t.Object(
              { state: t.Literal('available'), kind: t.Union([FeedSubjectReactionKindSchema, t.Null()]) },
              closed,
            ),
            t.Object({ state: t.Literal('unavailable') }, closed),
          ]),
        ),
        action: t.Union([t.Literal('sign_in'), t.Literal('allowed'), t.Literal('denied'), t.Literal('unavailable')]),
      },
      closed,
    );
    return FeedSubjectReactionsSchema;
  });
}
export type FeedSubjectReactions = Static<ReturnType<typeof feedSubjectReactions>>;
function feedProse() {
  return memoizedValue(feedProse, buildFeedProse);
}

function buildFeedProse() {
  const prose = t.String({ minLength: 1, maxLength: FEED_PROSE_LIMIT });
  const postRevision = t.Object({ postId: uuid, revisionId: uuid }, closed);
  const subjectMentions = t.Optional(
    t.Array(
      t.Object(
        { subjectId: uuid, offset: t.Integer({ minimum: 0, maximum: FEED_PROSE_LIMIT * 2 - 1 }), label: prose },
        closed,
      ),
      { minItems: 1, maxItems: FEED_SUBJECT_MENTION_LIMIT },
    ),
  );
  const contentProse = {
    excerpt: t.Optional(prose),
    revision: t.Optional(postRevision),
    truncated: t.Optional(t.Literal(true)),
    subjectMentions,
  };
  return { prose, postRevision, subjectMentions, contentProse };
}

function introduction() {
  const { prose, postRevision, subjectMentions } = feedProse();
  return memoizedValue(introduction, () =>
    t.Object(
      {
        language: t.String(),
        text: t.Optional(prose),
        revision: postRevision,
        truncated: t.Optional(t.Literal(true)),
        subjectMentions,
        photos: feedPhotos(),
      },
      closed,
    ),
  );
}

function feedSubjectSummary() {
  return memoizedValue(feedSubjectSummary, () =>
    t.Object(
      {
        ...SubjectSummarySchema.properties,
        subjectReactions: t.Optional(feedSubjectReactions()),
        authors: t.Optional(
          t.Array(
            t.Object(
              {
                id: uuid,
                label: t.Object({ value: t.String(), language: t.String() }, closed),
              },
              closed,
            ),
            { minItems: 1, maxItems: 3 },
          ),
        ),
        about: t.Optional(introduction()),
      },
      closed,
    ),
  );
}

export type { FeedContentSummary };
export type FeedConversationActivity =
  | Readonly<{
      state: 'current';
      cohort: 'public';
      count: ConversationActivityReplyCount;
      lastActivityAt: string | null;
    }>
  | Readonly<{ state: 'withheld' }>;
type ConversationActivityReplyCount = Readonly<
  { kind: 'exact'; value: number } | { kind: 'lower-bound'; value: number }
>;
type FeedContentSummaryFields = FeedContentSummary;
const conversationActivity = t.Unsafe<FeedConversationActivity>(
  t.Union([
    t.Object(
      {
        state: t.Literal('current'),
        cohort: t.Literal('public'),
        count: t.Object(
          { kind: t.Union([t.Literal('exact'), t.Literal('lower-bound')]), value: t.Integer({ minimum: 0 }) },
          closed,
        ),
        lastActivityAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
      },
      closed,
    ),
    t.Object({ state: t.Literal('withheld') }, closed),
  ]),
);
type FeedPostContentSummary = FeedContentSummaryFields & { parentContext?: FeedParentContext };
function feedPhotos() {
  return t.Optional(
    t.Array(t.Object({ image: DocumentImagePresentationSchema(), alt: t.String({ maxLength: 4096 }) }, closed), {
      minItems: 1,
      maxItems: READING_PAGE_DOCUMENT_MEDIA_LIMIT,
    }),
  );
}
function contentSummaryFields() {
  return memoizedValue(contentSummaryFields, () => ({
    photos: feedPhotos(),
    author: t.Optional(FeedAuthorSchema),
    publishedByDelegate: t.Optional(t.Literal(true)),
    ...feedProse().contentProse,
    reviewContext: t.Optional(FeedReviewContextSchema),
    conversationActivity: t.Optional(conversationActivity),
    reactionTarget: t.Optional(reactionTarget),
    reactions: t.Optional(reactionCounts),
    viewerReaction: t.Optional(t.Union([reactionKind(), t.Null()])),
    reactionAdvice: t.Optional(reactionAdvice()),
  }));
}
function threadSummary() {
  return memoizedValue(threadSummary, () =>
    t.Unsafe<Pick<ThreadView, 'id' | 'kind' | 'question' | 'title' | 'createdAt'> & FeedContentSummaryFields>(
      t.Object(
        {
          ...contentSummaryFields(),
          id: uuid,
          kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
          question: t.Optional(t.Literal(true)),
          title: nullable,
          createdAt: t.String(),
        },
        closed,
      ),
    ),
  );
}
function postSummary() {
  return memoizedValue(postSummary, () =>
    t.Unsafe<Pick<ItemView, 'id' | 'threadId' | 'createdAt'> & Pick<ThreadView, 'title'> & FeedPostContentSummary>(
      t.Object(
        {
          ...contentSummaryFields(),
          id: uuid,
          threadId: uuid,
          createdAt: t.String(),
          title: nullable,
          parentContext: t.Optional(FeedParentContextSchema),
        },
        closed,
      ),
    ),
  );
}
function collectionSummary() {
  return memoizedValue(collectionSummary, () =>
    t.Unsafe<FeedFollowingCollectionSummary>(
      t.Object(
        {
          id: uuid,
          title: t.String(),
          description: nullable,
          curator: CollectionCuratorSchema,
          presentationKind: nullable,
          presentationKindSource: t.Union([t.Literal('mixed'), t.Literal('owner')]),
          cover: CoverSummarySchema,
          coverSource: t.Union([t.Literal('owner'), t.Literal('member'), t.Literal('none'), t.Literal('pending')]),
        },
        closed,
      ),
    ),
  );
}
function discoveryCollectionSummary() {
  return memoizedValue(discoveryCollectionSummary, () =>
    t.Unsafe<FeedCollectionDiscoverySummary>(CollectionDiscoverySummarySchema()),
  );
}
function discoveryReviewSummary() {
  return memoizedValue(discoveryReviewSummary, () =>
    t.Unsafe<
      PublicReviewDiscoverySummary &
        Pick<
          FeedContentSummaryFields,
          | 'photos'
          | 'revision'
          | 'truncated'
          | 'subjectMentions'
          | 'reactionTarget'
          | 'reactions'
          | 'viewerReaction'
          | 'reviewContext'
          | 'conversationActivity'
          | 'reactionAdvice'
        >
    >(
      t.Object(
        {
          id: uuid,
          kind: t.Literal('review'),
          title: nullable,
          author: t.Optional(t.Object({ displayName: nullable, handle: nullable }, closed)),
          ...feedProse().contentProse,
          photos: feedPhotos(),
          subject: t.Optional(t.Union([t.Object({ id: uuid, title: nullable }, closed), t.Null()])),
          reviewContext: t.Optional(FeedReviewContextSchema),
          conversationActivity: t.Optional(conversationActivity),
          reactionTarget: t.Optional(reactionTarget),
          reactions: t.Optional(reactionCounts),
          viewerReaction: t.Optional(t.Union([reactionKind(), t.Null()])),
          reactionAdvice: t.Optional(reactionAdvice()),
        },
        closed,
      ),
    ),
  );
}
const discoveryRealmSummary = t.Unsafe<PublicRealmDiscoverySummary>(
  t.Object(
    {
      id: uuid,
      title: t.String({ minLength: 1 }),
      address: t.Union([t.String({ minLength: 1, maxLength: 256 }), t.Null()]),
      summary: t.Optional(t.String()),
    },
    closed,
  ),
);
const key = <Owner extends string, Kind extends string>(owner: Owner, kind: Kind) =>
  t.Object(
    {
      owner: t.Literal(owner),
      kind: t.Literal(kind),
      route: t.Integer({ minimum: 0, maximum: 65535 }),
      id: uuid,
    },
    closed,
  );
const destination = <Kind extends 'subject' | 'account' | 'thread' | 'collection'>(kind: Kind) =>
  t.Object(
    {
      kind: t.Literal(kind),
      id: uuid,
      title: nullable,
    },
    closed,
  );
const postDestination = t.Object(
  { kind: t.Literal('post'), id: uuid, title: nullable, threadId: uuid, postId: uuid },
  closed,
);
const realmDestination = t.Object({ kind: t.Literal('realm'), id: uuid, title: nullable, address: nullable }, closed);
const common = { id: t.String({ minLength: 1, maxLength: 512 }), occurredAt: nullable };
const semanticKey = t.Object(
  {
    owner: t.Literal('semantic'),
    kind: t.String({ minLength: 1 }),
    route: t.Integer({ minimum: 0, maximum: 65535 }),
    id: uuid,
  },
  closed,
);
export function FeedItemSchema() {
  return memoizedValue(FeedItemSchema, () =>
    t.Unsafe<PublishedFeedItem>(
      t.Union([
        t.Object(
          {
            ...common,
            source: t.Literal('discovery'),
            key: semanticKey,
            summary: t.Object({ ...feedSubjectSummary().properties, about: introduction() }, closed),
            destination: destination('subject'),
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('discovery'),
            key: key('accounts', 'account'),
            summary: accountSummary,
            destination: destination('account'),
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('discovery'),
            key: key('commerce', 'collection'),
            summary: discoveryCollectionSummary(),
            destination: destination('collection'),
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('discovery'),
            key: key('content', 'review'),
            summary: discoveryReviewSummary(),
            destination: destination('thread'),
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('discovery'),
            key: key('community', 'realm'),
            summary: discoveryRealmSummary,
            destination: realmDestination,
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('continue'),
            key: semanticKey,
            summary: feedSubjectSummary(),
            destination: destination('subject'),
            continue: continuePageSchema(SubjectSummarySchema).properties.subjects.items,
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('following'),
            key: semanticKey,
            summary: feedSubjectSummary(),
            destination: destination('subject'),
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('following'),
            key: key('content', 'thread'),
            summary: threadSummary(),
            destination: destination('thread'),
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('following'),
            key: key('content', 'post'),
            summary: postSummary(),
            destination: postDestination,
          },
          closed,
        ),
        t.Object(
          {
            ...common,
            source: t.Literal('following'),
            key: key('library', 'collection'),
            summary: collectionSummary(),
            destination: destination('collection'),
          },
          closed,
        ),
      ]),
    ),
  );
}
export const FeedSourceStateSchema = t.Union([
  t.Literal('ready'),
  t.Literal('preparing'),
  t.Literal('unavailable'),
  t.Literal('not_requested'),
]);
export function FeedPageSchema() {
  return memoizedValue(FeedPageSchema, () =>
    t.Unsafe<FeedPage>(
      t.Object(
        {
          feedItems: t.Array(FeedItemSchema(), { maxItems: FEED_PAGE_LIMIT }),
          viewerPersonalActions: t.Optional(FeedViewerPersonalActionsSchema()),
          viewerFollows: t.Optional(
            t.Union([
              t.Object({ state: t.Literal('unavailable') }, closed),
              t.Object(
                {
                  state: t.Literal('current'),
                  rows: t.Array(
                    t.Object(
                      {
                        targetId: uuid,
                        targetType: t.Union([t.Literal('collection'), t.Literal('realm')]),
                        following: t.Boolean(),
                        actions: t.Object({ follow: t.Boolean(), unfollow: t.Boolean() }, closed),
                      },
                      closed,
                    ),
                    { maxItems: FEED_PAGE_LIMIT },
                  ),
                },
                closed,
              ),
            ]),
          ),
          next: nullable,
          replay: t.Optional(t.String({ minLength: 1, maxLength: 32768 })),
          asOf: t.String({ format: 'date-time' }),
          reactionsAsOf: t.Optional(t.Union([reactionFreshness, t.Null()])),
          sources: t.Object(
            { discovery: FeedSourceStateSchema, following: FeedSourceStateSchema, continue: FeedSourceStateSchema },
            closed,
          ),
        },
        closed,
      ),
    ),
  );
}
export type { FeedItem, FeedPage };
export type FeedSourceState = Static<typeof FeedSourceStateSchema>;
export type FeedItemWire = Static<ReturnType<typeof FeedItemSchema>>;
export type FeedPageWire = Static<ReturnType<typeof FeedPageSchema>>;
