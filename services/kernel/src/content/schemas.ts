import { InteractiveAttachmentSchema, InteractivePresentationSchema } from '@rezics/operations/interactive-post';
import { DiscussionActivitySchema, ReplyStatus } from './discussion-activity-schema.ts';
import { FicAttachmentSchema } from '@rezics/operations/fic-post';
import { InitialClassification } from './discussion-classification.ts';
import { ReportTriageSchema, TriageNotesSchema } from './report-triage-schemas.ts';
import { memoizedValue } from '../memoized.ts';
import { CommunityPollInputSchema } from './community-poll-schemas.ts';
import { REVIEW_TAG_LIMIT, REVIEW_THEME_LIMIT, SUBJECT_REVIEW_TITLE_LIMIT } from '@rezics/composition';
import { ZONE_IMAGE_PURPOSES } from '@rezics/composition/zone-media';
import {
  MediaImportRequestSchema,
  MediaImportAcceptedSchema,
  MediaImportStatusSchema,
  CoverCreditSchema,
  checkMediaImportRequest,
  checkMediaImportStatus,
} from '@rezics/definitions/media-import';
import { translationLimit } from './post-languages.ts';
import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language-limits';
import { DocumentSnapshotSchema, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import type { Static, TSchema, TProperties } from 'typebox';
import type { ContributedPostEntry } from './contribution-present.ts';
import { CommunityPresentationSchema } from './community-presentation-model.ts';
export { CommunityPresentationSchema } from './community-presentation-model.ts';
import { REACTION_KINDS } from './events.ts';
import { MAX_REVIEW_CITATIONS } from './review-citations.ts';
import { MAX_RATING_STORED_UNITS } from '../rating/question-scale.ts';
import type { AuthorPostEntry, AuthorThreadEntry } from './author-item-reads.ts';
import { AuthorConversationActivitySchema } from './author-item-context-schema.ts';
import { AuthorContributionSelectionSchema } from './author-contribution-actions-schema.ts';
import type { BoardView } from './model.ts';
import type { FeedReviewContext } from './model.ts';
import { FeedAuthorSchema, FeedParentContextSchema, FeedReviewContextSchema } from './feed-context-schema.ts';
import { ContributionAttributionSchema } from '../access/contribution-attribution.ts';
import type { ItemView, PostEntry, ThreadView } from './reads.ts';
import { RELATED_REPORT_CASE_LIMIT, type ReporterReportView, type ReportReadView, type ReportView } from './reports.ts';
import type { ReportInspection } from './report-inspection.ts';
import type { Operation } from './operation-contract.ts';
import type { DocumentMediaPage } from './media-presentation.ts';
import type { OwnDraftEntry } from './own-drafts.ts';
import { RealmPresentationImageSchema } from './realm-presentation-image.ts';
export { RealmPresentationImageSchema };
import type { SubjectThreadCard, SubjectThreadCardEntry } from './subject-threads-cards.ts';
import type { SubjectThreadEntry } from './subject-entry.ts';

type ViewerReactionKind = (typeof REACTION_KINDS)[number];
type ViewerReactionSlot = { readonly viewerReaction?: ViewerReactionKind | null };
type ReactionCountMap = { readonly [kind in ViewerReactionKind]?: number };
type ReactionCountsSlot = { readonly reactions?: ReactionCountMap };

import { DiscussionChoices } from './discussion-classification.ts';
import { strictContentSchema } from './schema-validation.ts';
export { strictContentSchema } from './schema-validation.ts';

const closed = { additionalProperties: false } as const;
export { SourceFenceQuerySchema, SourceFenceResponseSchema } from './source-fence-schemas.ts';
export const ContentIdSchema = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
export const WatchManagementKindSchema = t.Union([t.Literal('thread'), t.Literal('publication')]);
export const WatchManagementAdviceSchema = t.Union([t.Literal('available'), t.Literal('denied')]);
export const WatchManagementViewerSchema = t.Object(
  { state: t.Literal('current'), accountId: ContentIdSchema },
  closed,
);
export const WatchManagementActionsSchema = t.Object({ remove: WatchManagementAdviceSchema }, closed);
export const WatchManagementCommandSchema = t.Object(
  {
    watchId: ContentIdSchema,
    kind: WatchManagementKindSchema,
    expectedRevision: t.Integer({ minimum: 1, maximum: 2147483646 }),
  },
  closed,
);
const watchManagementIdentity = {
  id: ContentIdSchema,
  kind: WatchManagementKindSchema,
  revision: t.Integer({ minimum: 1, maximum: 2147483646 }),
  createdAt: t.String({ format: 'date-time' }),
};

export function watchSchemas() {
  return memoizedValue(watchSchemas, buildWatchSchemas);
}

function buildWatchSchemas() {
  const WatchChoiceSchema = t.Object(
    {
      choiceId: DiscussionChoices.items,
      fieldName: t.String({ minLength: 1, maxLength: 80 }),
      name: t.String({ minLength: 1, maxLength: 512 }),
    },
    closed,
  );
  const watchPolicyRevision = t.Integer({ minimum: 0, maximum: 2147483647 });
  const WatchSelectionSchema = t.Object(
    {
      choiceIds: t.Array(DiscussionChoices.items, { minItems: 1, maxItems: 32, uniqueItems: true }),
      policyRevision: watchPolicyRevision,
    },
    closed,
  );
  const WatchScopeSchema = t.Object(
    {
      choices: t.Array(WatchChoiceSchema, { minItems: 1, maxItems: 32 }),
      policyRevision: watchPolicyRevision,
      incomplete: t.Boolean(),
    },
    closed,
  );
  const WatchManagementItemSchema = t.Union([
    t.Object(
      {
        ...watchManagementIdentity,
        kind: t.Literal('thread'),
        state: t.Literal('available'),
        resourceId: ContentIdSchema,
        title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
        place: t.Object(
          { placeId: ContentIdSchema, title: t.Union([t.String({ maxLength: 1024 }), t.Null()]) },
          closed,
        ),
        command: WatchManagementCommandSchema,
      },
      closed,
    ),
    t.Object(
      {
        ...watchManagementIdentity,
        kind: t.Literal('publication'),
        state: t.Literal('available'),
        scope: t.Optional(WatchScopeSchema),
        resourceId: ContentIdSchema,
        title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
        place: t.Object(
          { placeId: ContentIdSchema, title: t.Union([t.String({ maxLength: 1024 }), t.Null()]) },
          closed,
        ),
        command: WatchManagementCommandSchema,
      },
      closed,
    ),
    t.Object(
      { ...watchManagementIdentity, state: t.Literal('unavailable'), command: WatchManagementCommandSchema },
      closed,
    ),
  ]);
  const WatchManagementPageSchema = t.Object(
    {
      viewer: WatchManagementViewerSchema,
      actions: WatchManagementActionsSchema,
      items: t.Array(WatchManagementItemSchema, { maxItems: 20 }),
      next: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
    },
    closed,
  );
  return { WatchSelectionSchema, WatchScopeSchema, WatchManagementItemSchema, WatchManagementPageSchema };
}

type WatchSchemas = ReturnType<typeof watchSchemas>;
export type WatchScope = Static<WatchSchemas['WatchScopeSchema']>;
export type WatchSelection = Static<WatchSchemas['WatchSelectionSchema']>;
export type WatchManagementItem = Static<WatchSchemas['WatchManagementItemSchema']>;
export type WatchManagementPage = Static<WatchSchemas['WatchManagementPageSchema']>;
export type WatchManagementKind = Static<typeof WatchManagementKindSchema>;
export type WatchManagementAdvice = Static<typeof WatchManagementAdviceSchema>;
export type WatchManagementViewer = Static<typeof WatchManagementViewerSchema>;
export type WatchManagementActions = Static<typeof WatchManagementActionsSchema>;
export type WatchManagementCommand = Static<typeof WatchManagementCommandSchema>;

const nullableId = t.Union([ContentIdSchema, t.Null()]);
const reportTarget = t.Object(
  {
    kind: t.Union([
      t.Literal('board'),
      t.Literal('thread'),
      t.Literal('post'),
      t.Literal('subject'),

      t.Literal('realm'),
      t.Literal('account'),
      t.Literal('manuscript'),
    ]),
    id: ContentIdSchema,
  },
  closed,
);
const ruleRef = t.Optional(
  t.Object(
    {
      postId: ContentIdSchema,
      revisionId: ContentIdSchema,
      blockId: t.String({ minLength: 1, maxLength: 256 }),
    },
    closed,
  ),
);
const reportReason = t.Union([
  t.Literal('realm_rule'),
  t.Literal('off_topic'),
  t.Literal('inappropriate'),
  t.Literal('spam'),
  t.Literal('illegal'),
  t.Literal('other'),
]);
const reportCreationTarget = t.Object(
  {
    ...reportTarget.properties,
    kind: t.Union([
      t.Literal('thread'),
      t.Literal('post'),
      t.Literal('subject'),
      t.Literal('realm'),
      t.Literal('account'),
      t.Literal('manuscript'),
    ]),
  },
  closed,
);
const reportInput = {
  target: reportTarget,
  ruleRef,
  revisionId: t.Optional(ContentIdSchema),
  manuscript: t.Optional(
    t.Object(
      {
        catalogueId: ContentIdSchema,
        sha256: t.String({ pattern: '^[a-f0-9]{64}$' }),
        publicationId: t.Optional(ContentIdSchema),
        occurrenceId: t.Optional(ContentIdSchema),
        language: t.Optional(t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH })),
      },
      closed,
    ),
  ),
  profileVersion: t.Optional(t.String({ pattern: '^[a-f0-9]{64}$' })),
  botToken: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
};
export const ReportInputSchema = t.Object(
  {
    ...reportInput,
    target: reportCreationTarget,
    reason: reportReason,
    evidence: t.Optional(t.String({ maxLength: 4096 })),
  },
  {
    ...closed,
    allOf: [
      {
        if: { properties: { reason: { const: 'realm_rule' } } },
        then: {
          required: ['ruleRef'],
          properties: { target: { properties: { kind: { enum: ['post', 'thread'] } } } },
        },
        else: { not: { required: ['ruleRef'] } },
      },
      {
        if: { properties: { target: { properties: { kind: { const: 'manuscript' } } } } },
        then: { required: ['manuscript', 'revisionId'] },
        else: { not: { required: ['manuscript'] } },
      },
      {
        if: { properties: { target: { properties: { kind: { const: 'account' } } } } },
        then: { required: ['profileVersion'], not: { required: ['revisionId'] } },
        else: { not: { required: ['profileVersion'] } },
      },
      {
        if: { properties: { reason: { enum: ['illegal', 'other'] } }, required: ['reason'] },
        then: { required: ['evidence'], properties: { evidence: { type: 'string', minLength: 1 } } },
      },
    ],
  },
);
export const ReportOutcomeSchema = t.Union([
  t.Literal('actioned'),
  t.Literal('dismissed'),
  t.Literal('withdrawn'),
  t.Null(),
]);
export const ReportReceiptSchema = t.Object({ reportId: ContentIdSchema }, closed);
function ModeratorReportResponseSchema() {
  return memoizedValue(ModeratorReportResponseSchema, () =>
    t.Object(
      {
        report: t.Unsafe<ReportView>(
          t.Object(
            {
              id: ContentIdSchema,
              partition: t.Integer({ minimum: 0, maximum: 4095 }),
              target: reportTarget,
              revisionId: nullableId,
              ruleRef,
              reason: reportReason,
              evidence: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
              reporterId: nullableId,
              outcome: ReportOutcomeSchema,
              resolvedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
              createdAt: t.String({ format: 'date-time' }),
              transactionId: t.String({ format: 'uuid' }),
              triage: t.Optional(ReportTriageSchema),
            },
            closed,
          ),
        ),
      },
      closed,
    ),
  );
}
const reporterReport = t.Unsafe<ReporterReportView>(
  t.Object(
    {
      id: ContentIdSchema,
      target: reportTarget,
      revisionId: nullableId,
      ruleRef,
      reason: reportReason,
      evidence: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
      reporterId: ContentIdSchema,
      outcome: ReportOutcomeSchema,
      resolvedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
      createdAt: t.String({ format: 'date-time' }),
      targetAvailability: t.Union([t.Literal('available'), t.Literal('unavailable')]),
      currentAccountHandle: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
    },
    closed,
  ),
);
export function ReportResponseSchema() {
  return memoizedValue(ReportResponseSchema, () =>
    t.Object(
      {
        report: t.Unsafe<ReportReadView>(t.Union([reporterReport, ModeratorReportResponseSchema().properties.report])),
        inspection: t.Optional(
          t.Unsafe<ReportInspection>(
            t.Object(
              {
                reportedRevision: t.Object(
                  {
                    state: t.Union([
                      t.Literal('available'),
                      t.Literal('taken-down'),
                      t.Literal('erased'),
                      t.Literal('withheld'),
                      t.Literal('unavailable'),
                    ]),
                    value: t.Unknown(),
                    destination: t.Union([
                      t.Object(
                        {
                          placeId: ContentIdSchema,
                          threadId: ContentIdSchema,
                        },
                        closed,
                      ),
                      t.Null(),
                    ]),
                  },
                  closed,
                ),
                currentTarget: t.Object(
                  {
                    state: t.Union([
                      t.Literal('available'),
                      t.Literal('taken-down'),
                      t.Literal('erased'),
                      t.Literal('withheld'),
                      t.Literal('unavailable'),
                    ]),
                    value: t.Unknown(),
                    destination: t.Union([
                      t.Object(
                        {
                          placeId: ContentIdSchema,
                          threadId: ContentIdSchema,
                        },
                        closed,
                      ),
                      t.Null(),
                    ]),
                  },
                  closed,
                ),
                viewer: t.Object(
                  {
                    canDismiss: t.Boolean(),
                    canTakeDown: t.Boolean(),
                    canRestrictRevision: t.Optional(t.Literal(true)),
                    canInspectRestricted: t.Optional(t.Literal(true)),
                  },
                  closed,
                ),
                notes: t.Optional(TriageNotesSchema),
                relatedCases: t.Optional(
                  t.Array(
                    t.Object(
                      {
                        id: ContentIdSchema,
                        outcome: ReportOutcomeSchema,
                        createdAt: t.String({ format: 'date-time' }),
                        resolvedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
                      },
                      closed,
                    ),
                    { maxItems: RELATED_REPORT_CASE_LIMIT },
                  ),
                ),
              },
              closed,
            ),
          ),
        ),
      },
      closed,
    ),
  );
}

const subjects = t.Array(ContentIdSchema, { maxItems: 128, uniqueItems: true });
const media = t.Array(ContentIdSchema, { maxItems: 32, uniqueItems: true });
const externalContribution = t.Optional(
  t.Object(
    {
      provider: t.Literal('telegram'),
      userId: t.String({ pattern: '^[1-9][0-9]{0,15}$' }),
    },
    closed,
  ),
);
const publishingAs = t.Optional(t.Object({ accountId: ContentIdSchema, grantId: ContentIdSchema }, closed));
function voteCitation() {
  return memoizedValue(voteCitation, () =>
    t.Object(
      {
        questionId: ContentIdSchema,
        units: t.Integer({ minimum: 0, maximum: MAX_RATING_STORED_UNITS }),
        revision: t.Integer({ minimum: 1, maximum: 2_147_483_647 }),
      },
      closed,
    ),
  );
}
const licence = t.String({ minLength: 1, maxLength: 128 });
function document() {
  return memoizedValue(document, () => t.Unsafe<DocumentSnapshot>(DocumentSnapshotSchema));
}
const visibility = t.Union([
  t.Literal('published'),
  t.Literal('draft'),
  t.Literal('protected'),
  t.Literal('taken_down'),
]);
function buildReactionKind() {
  return t.Unsafe<ViewerReactionKind>(t.Union(REACTION_KINDS.map((kind) => t.Literal(kind))));
}
function reactionKind() {
  return memoizedValue(reactionKind, buildReactionKind);
}
function subjectReactionKind() {
  return memoizedValue(subjectReactionKind, buildReactionKind);
}
function viewerReaction() {
  return memoizedValue(viewerReaction, () => ({ viewerReaction: t.Optional(t.Union([reactionKind(), t.Null()])) }));
}
const reactionCount = t.Integer({ minimum: 1 });
const reactions = {
  reactions: t.Optional(
    t.Object(
      {
        upvote: t.Optional(reactionCount),
        downvote: t.Optional(reactionCount),
        like: t.Optional(reactionCount),
        love: t.Optional(reactionCount),
        laugh: t.Optional(reactionCount),
        insightful: t.Optional(reactionCount),
        sad: t.Optional(reactionCount),
      },
      closed,
    ),
  ),
};
const reactionFreshness = t.Union([
  t.Object({ epoch: t.Integer({ minimum: 1 }), position: t.String({ pattern: '^[1-9][0-9]*$' }) }, closed),
  t.Null(),
]);
const availability = t.Union([t.Literal('available'), t.Literal('erased')]);
const metadata = {
  id: ContentIdSchema,
  route: t.Integer({ minimum: 0, maximum: 65535 }),
  visibility,
  securityRevision: t.String({ pattern: '^[1-9][0-9]*$' }),
  createdAt: t.String({ format: 'date-time' }),
};
const references = { licence, subjectIds: subjects, boardId: ContentIdSchema };
function item() {
  return memoizedValue(item, () => ({
    ...metadata,
    ...references,
    threadId: ContentIdSchema,
    authorId: t.Optional(ContentIdSchema),
    publishedByDelegate: t.Optional(t.Literal(true)),
    parentId: nullableId,
    revisionId: ContentIdSchema,
    sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
    mediaIds: media,
    voteCitation: t.Union([voteCitation(), t.Null()]),
    voteCitations: t.Optional(t.Array(voteCitation(), { maxItems: MAX_REVIEW_CITATIONS })),
    revisedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
    attribution: t.Optional(ContributionAttributionSchema()),
    parent: t.Optional(
      t.Object(
        {
          postId: ContentIdSchema,
          attribution: ContributionAttributionSchema(),
          publishedByDelegate: t.Optional(t.Literal(true)),
        },
        closed,
      ),
    ),
    ...viewerReaction(),
    ...reactions,
  }));
}

const postLanguage = t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH });
const translationPin = { language: postLanguage, revisionId: ContentIdSchema, sourceRevisionId: ContentIdSchema };
const translationTitle = t.Optional(t.String({ minLength: 1, maxLength: 1024 }));

/** The erased variant cannot carry authored bytes, even to an authorized reader. */
function itemVariants<P extends TProperties>(fields: P) {
  return t.Union([
    t.Object(
      {
        ...fields,
        availability: t.Literal('available'),
        presentation: t.Optional(InteractivePresentationSchema),
        body: document(),
        translations: t.Optional(
          t.Object(
            {
              sourceLanguage: postLanguage,
              sourceRevisionId: ContentIdSchema,
              choices: t.Array(t.Object(translationPin, closed), { maxItems: translationLimit }),
            },
            closed,
          ),
        ),
        translation: t.Optional(t.Object({ ...translationPin, title: translationTitle, body: document() }, closed)),
      },
      closed,
    ),
    t.Object(
      {
        ...fields,
        availability: t.Literal('erased'),
        removed: t.Literal(true),
        body: t.Null(),
        sha256: t.Null(),
        restorableUntil: t.Optional(t.String({ format: 'date-time' })),
      },
      closed,
    ),
  ]);
}

export function ItemViewSchema() {
  return memoizedValue(ItemViewSchema, () =>
    t.Unsafe<ItemView & ViewerReactionSlot & ReactionCountsSlot>(itemVariants(item())),
  );
}
export const ErasedPlaceholderSchema = t.Object(
  {
    id: ContentIdSchema,
    threadId: ContentIdSchema,
    route: metadata.route,
    parentId: nullableId,
    removed: t.Literal(true),
    availability: t.Literal('erased'),
    restorableUntil: t.Optional(t.String({ format: 'date-time' })),
    body: t.Null(),
    sha256: t.Null(),
  },
  closed,
);
function postVariants<P extends TProperties>(fields: P) {
  return t.Union([
    itemVariants(fields),
    ErasedPlaceholderSchema,
    t.Object(
      {
        ...fields,
        availability: t.Literal('withheld'),
        removed: t.Literal(true),
        body: t.Null(),
        sha256: t.Null(),
        decisionId: t.Optional(ContentIdSchema),
      },
      closed,
    ),
  ]);
}

export function PostEntrySchema() {
  return memoizedValue(PostEntrySchema, () =>
    t.Unsafe<PostEntry & ViewerReactionSlot & ReactionCountsSlot>(postVariants(item())),
  );
}

/** Point reads serialize Accounts attribution without changing native authorization types. */
export function ContributedPostResponseSchema() {
  return memoizedValue(ContributedPostResponseSchema, () =>
    t.Object(
      {
        post: t.Unsafe<ContributedPostEntry & ViewerReactionSlot & ReactionCountsSlot>(
          postVariants({
            ...item(),
            attribution: ContributionAttributionSchema(),
          }),
        ),
      },
      closed,
    ),
  );
}

function threadViewFields() {
  return {
    interactivePilot: t.Optional(t.Literal(true)),
    activity: t.Optional(DiscussionActivitySchema),
    ...metadata,
    ...references,
    placeId: ContentIdSchema,
    authorId: ContentIdSchema,
    publishedByDelegate: t.Optional(t.Literal(true)),
    kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
    question: t.Optional(t.Literal(true)),
    comment: t.Optional(t.Literal(true)),
    publishedAt: t.Optional(t.String({ format: 'date-time' })),
    title: t.Union([t.String(), t.Null()]),
    availability,
    firstPost: PostEntrySchema(),
    reviewContext: t.Optional(FeedReviewContextSchema),
    ...viewerReaction(),
    ...reactions,
  };
}

export function ThreadViewSchema() {
  return memoizedValue(ThreadViewSchema, () =>
    t.Unsafe<ThreadView & ViewerReactionSlot & ReactionCountsSlot & Readonly<{ reviewContext?: FeedReviewContext }>>(
      t.Object(threadViewFields(), closed),
    ),
  );
}
export const BoardRecordSchema = t.Object(
  {
    ...metadata,
    realmId: nullableId,
    title: t.Union([t.String(), t.Null()]),
    purpose: t.Union([t.Literal('discussion'), t.Literal('reviews')]),
    availability,
  },
  closed,
);
export function BoardViewSchema() {
  return memoizedValue(BoardViewSchema, () =>
    t.Unsafe<BoardView>(
      t.Object(
        { ...BoardRecordSchema.properties, community: t.Union([CommunityPresentationSchema(), t.Null()]) },
        closed,
      ),
    ),
  );
}
const openingReview = t.Object({ authorId: ContentIdSchema, realmHeadRevisionId: nullableId }, closed);
const reviewedSecurityRevision = t.String({ pattern: '^[1-9][0-9]*$', maxLength: 20 });
const replyReview = t.Object(
  {
    ...openingReview.properties,
    placeId: ContentIdSchema,
    openingRevisionId: ContentIdSchema,
    parentRevisionId: ContentIdSchema,
    boardSecurityRevision: reviewedSecurityRevision,
    threadSecurityRevision: reviewedSecurityRevision,
    parentSecurityRevision: reviewedSecurityRevision,
  },
  closed,
);
export type OpeningReview = Static<typeof openingReview>;
export type ReplyReview = Static<typeof replyReview>;

export function ThreadInputSchema() {
  return memoizedValue(ThreadInputSchema, () => {
    const opening = {
      placeId: ContentIdSchema,
      precondition: t.Optional(openingReview),
      classification: t.Optional(InitialClassification),
      body: document(),
      licence,
      mediaIds: t.Optional(media),
    };
    return t.Union([
      t.Object(
        {
          ...opening,
          fic: t.Optional(FicAttachmentSchema),
          presentation: t.Optional(InteractiveAttachmentSchema),
          publishingAs,
          externalContribution,
          kind: t.Optional(t.Union([t.Literal('discussion'), t.Literal('review')])),
          question: t.Optional(t.Literal(true)),
          subjectId: t.Optional(ContentIdSchema),
          subjectIds: t.Optional(subjects),
          title: t.String({ minLength: 1, maxLength: 1024 }),
          visibility: t.Union([t.Literal('published'), t.Literal('draft'), t.Literal('protected')]),
          poll: t.Optional(CommunityPollInputSchema),
          reviewTagIds: t.Optional(t.Array(ContentIdSchema, { maxItems: REVIEW_TAG_LIMIT, uniqueItems: true })),
          voteCitation: t.Optional(voteCitation()),
          voteCitations: t.Optional(t.Array(voteCitation(), { maxItems: MAX_REVIEW_CITATIONS })),
        },
        closed,
      ),
      t.Object(
        {
          ...opening,
          kind: t.Optional(t.Literal('discussion')),
          comment: t.Literal(true),
          subjectId: ContentIdSchema,
          title: t.Null(),
          visibility: t.Literal('published'),
        },
        closed,
      ),
    ]);
  });
}
export function PostInputSchema() {
  return memoizedValue(PostInputSchema, () =>
    t.Object(
      {
        fic: t.Optional(FicAttachmentSchema),
        presentation: t.Optional(InteractiveAttachmentSchema),
        precondition: t.Optional(replyReview),
        publishingAs,
        externalContribution,
        visibility: t.Optional(t.Union([t.Literal('published'), t.Literal('draft'), t.Literal('protected')])),
        body: document(),
        licence,
        parentId: t.Optional(nullableId),
        subjectIds: t.Optional(subjects),
        boardId: t.Optional(ContentIdSchema),
        mediaIds: t.Optional(media),
      },
      closed,
    ),
  );
}
export function RevisionInputSchema() {
  return memoizedValue(RevisionInputSchema, () =>
    t.Object(
      {
        fic: t.Optional(FicAttachmentSchema),
        presentation: t.Optional(t.Union([InteractiveAttachmentSchema, t.Null()])),
        title: t.Optional(t.String({ minLength: 1, maxLength: 1024 })),
        classification: t.Optional(InitialClassification),
        translation: t.Optional(
          t.Object({ sourceLanguage: postLanguage, language: postLanguage, title: translationTitle }, closed),
        ),
        visibility: t.Optional(t.Union([t.Literal('published'), t.Literal('draft')])),
        body: document(),
        licence: t.Optional(licence),
        subjectIds: t.Optional(subjects),
        boardId: t.Optional(ContentIdSchema),
        mediaIds: t.Optional(media),
        reviewTagIds: t.Optional(t.Array(ContentIdSchema, { maxItems: REVIEW_TAG_LIMIT, uniqueItems: true })),
        voteCitation: t.Optional(voteCitation()),
        voteCitations: t.Optional(t.Array(voteCitation(), { maxItems: MAX_REVIEW_CITATIONS })),
      },
      closed,
    ),
  );
}
export const ContentPageQuerySchema = t.Object(
  {
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
  },
  closed,
);
export function ReactionInputSchema() {
  return memoizedValue(ReactionInputSchema, () => t.Object({ kind: reactionKind() }, closed));
}
export function ReactionResponseSchema() {
  return memoizedValue(ReactionResponseSchema, () => t.Object({ kind: reactionKind() }, closed));
}
export function SubjectReactionInputSchema() {
  return memoizedValue(SubjectReactionInputSchema, () => t.Object({ kind: subjectReactionKind() }, closed));
}
export function SubjectReactionResponseSchema() {
  return memoizedValue(SubjectReactionResponseSchema, () => t.Object({ kind: subjectReactionKind() }, closed));
}
export function SubjectOwnReactionResponseSchema() {
  return memoizedValue(SubjectOwnReactionResponseSchema, () =>
    t.Object({ kind: t.Union([subjectReactionKind(), t.Null()]) }, closed),
  );
}
export const SubjectReactionRedirectResponseSchema = t.Object(
  {
    redirect: t.Object({ from: ContentIdSchema, to: ContentIdSchema }, closed),
  },
  closed,
);
export function ThreadResponseSchema() {
  return memoizedValue(ThreadResponseSchema, () =>
    t.Object(
      {
        thread: ThreadViewSchema(),
        reactionsAsOf: t.Optional(reactionFreshness),
        authorErasure: t.Optional(t.Object({ authorId: ContentIdSchema, mayErase: t.Boolean() }, closed)),
      },
      closed,
    ),
  );
}
export function PostResponseSchema() {
  return memoizedValue(PostResponseSchema, () => t.Object({ post: PostEntrySchema() }, closed));
}
export function BoardResponseSchema() {
  return memoizedValue(BoardResponseSchema, () => t.Object({ board: BoardViewSchema() }, closed));
}
const ReviewDestinationSourceSchema = t.Object(
  {
    partition: t.Integer({ minimum: 0, maximum: 4095 }),
    epoch: t.Integer({ minimum: 1 }),
    position: t.String({ pattern: '^[0-9]+$' }),
  },
  closed,
);
export const ReviewDestinationPageSchema = t.Object(
  {
    state: t.Union([
      t.Literal('choices'),
      t.Literal('sparse'),
      t.Literal('no-destinations'),
      t.Literal('exhausted'),
      t.Literal('denied'),
      t.Literal('expired'),
    ]),
    viewer: t.Object({ state: t.Union([t.Literal('current'), t.Literal('denied')]) }, closed),
    context: t.Union([
      t.Object(
        {
          subject: t.Object(
            {
              id: ContentIdSchema,
              label: t.Union([
                t.Object({ value: t.String({ maxLength: 4096 }), language: t.String({ maxLength: 64 }) }, closed),
                t.Null(),
              ]),
              source: ReviewDestinationSourceSchema,
            },
            closed,
          ),
          realm: t.Object(
            {
              id: ContentIdSchema,
              title: t.String({ maxLength: 4096 }),
              headRevisionId: ContentIdSchema,
            },
            closed,
          ),
        },
        closed,
      ),
      t.Null(),
    ]),
    items: t.Array(
      t.Object(
        {
          id: ContentIdSchema,
          title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
          purpose: t.Literal('reviews'),
          actions: t.Object({ createReview: t.Literal('allowed') }, closed),
          native: t.Object(
            {
              kind: t.Literal('review'),
              boardId: ContentIdSchema,
              subjectIds: t.Tuple([ContentIdSchema]),
              subjectSource: ReviewDestinationSourceSchema,
              realmHeadRevisionId: ContentIdSchema,
              boardSecurityRevision: t.String({ pattern: '^[1-9][0-9]*$' }),
            },
            closed,
          ),
        },
        closed,
      ),
      { maxItems: 20 },
    ),
    next: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
  },
  closed,
);
export const GlobalBoardDirectoryQuerySchema = t.Object(
  {
    purpose: t.Optional(t.Union([t.Literal('discussion'), t.Literal('reviews')])),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
  },
  closed,
);
export function GlobalBoardDirectoryResponseSchema() {
  return memoizedValue(GlobalBoardDirectoryResponseSchema, () =>
    t.Object({ boards: t.Array(BoardViewSchema(), { maxItems: 100 }), next: t.Union([t.String(), t.Null()]) }, closed),
  );
}
export function PostPageResponseSchema() {
  return memoizedValue(PostPageResponseSchema, () =>
    t.Object(
      {
        posts: t.Array(PostEntrySchema(), { maxItems: 100 }),
        next: t.Union([t.String(), t.Null()]),
        reactionsAsOf: t.Optional(reactionFreshness),
      },
      closed,
    ),
  );
}
export const AvatarSummarySchema = t.Union([
  t.Object(
    {
      media: ContentIdSchema,
      width: t.Integer({ minimum: 1 }),
      height: t.Integer({ minimum: 1 }),
      placeholder: t.Object(
        { thumbhash: t.String({ maxLength: 44 }), color: t.String({ pattern: '^#[0-9a-f]{6}$' }) },
        closed,
      ),
      variants: t.Array(
        t.Object({ format: t.Union([t.Literal('avif'), t.Literal('webp')]), width: t.Integer({ minimum: 1 }) }, closed),
        { maxItems: 12 },
      ),
      focalPoint: t.Union([
        t.Object({ x: t.Number({ minimum: 0, maximum: 1 }), y: t.Number({ minimum: 0, maximum: 1 }) }, closed),
        t.Null(),
      ]),
      credit: t.Null(),
    },
    closed,
  ),
  t.Null(),
]);
const historyAuthor = t.Union([
  t.Object(
    {
      id: ContentIdSchema,
      state: t.Literal('available'),
      displayName: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
      handle: t.Union([t.String({ maxLength: 64 }), t.Null()]),
      avatar: AvatarSummarySchema,
    },
    closed,
  ),
  t.Object({ id: ContentIdSchema, state: t.Literal('concealed') }, closed),
]);
const historyMention = t.Union([
  t.Object({ id: ContentIdSchema, state: t.Literal('available'), handle: t.String({ maxLength: 64 }) }, closed),
  t.Object({ id: ContentIdSchema, state: t.Literal('concealed') }, closed),
]);
function historyCover() {
  return memoizedValue(historyCover, () =>
    t.Union([
      t.Object(
        {
          media: ContentIdSchema,
          width: t.Integer({ minimum: 1 }),
          height: t.Integer({ minimum: 1 }),
          placeholder: t.Object(
            { thumbhash: t.String({ maxLength: 44 }), color: t.String({ pattern: '^#[0-9a-f]{6}$' }) },
            closed,
          ),
          variants: t.Array(
            t.Object(
              { format: t.Union([t.Literal('avif'), t.Literal('webp')]), width: t.Integer({ minimum: 1 }) },
              closed,
            ),
            { maxItems: 12 },
          ),
          statement: t.Optional(t.String({ format: 'uuid' })),
          aspectRatio: t.Optional(t.Number({ minimum: 1 / 64, maximum: 64 })),
          zoom: t.Optional(t.Integer({ minimum: 100, maximum: 300 })),
          focalPoint: t.Union([
            t.Object({ x: t.Number({ minimum: 0, maximum: 1 }), y: t.Number({ minimum: 0, maximum: 1 }) }, closed),
            t.Null(),
          ]),
          credit: t.Union([CoverCreditSchema, t.Null()]),
        },
        closed,
      ),
      t.Null(),
    ]),
  );
}
function historySubjectSummary() {
  return memoizedValue(historySubjectSummary, () =>
    t.Object(
      {
        id: ContentIdSchema,
        type: t.String({ minLength: 1, maxLength: 128 }),
        types: t.Array(t.String({ minLength: 1, maxLength: 128 }), { maxItems: 128 }),
        label: t.Union([
          t.Object({ value: t.String({ maxLength: 4096 }), language: t.String({ maxLength: 64 }) }, closed),
          t.Null(),
        ]),
        description: t.Optional(
          t.Object({ value: t.String({ maxLength: 250 }), language: t.String({ maxLength: 64 }) }, closed),
        ),
        creativeWork: t.Boolean(),
        cover: historyCover(),
      },
      closed,
    ),
  );
}
function historySubject() {
  return memoizedValue(historySubject, () =>
    t.Union([
      t.Object({ id: ContentIdSchema, state: t.Literal('available'), summary: historySubjectSummary() }, closed),
      t.Object({ id: ContentIdSchema, state: t.Literal('concealed'), summary: t.Null() }, closed),
    ]),
  );
}
const historyQuestion = t.Object(
  {
    id: ContentIdSchema,
    revision: t.Integer({ minimum: 1 }),
    label: t.String({ maxLength: 4096 }),
    grain: t.Union([t.Literal('work'), t.Literal('release'), t.Literal('episode'), t.Literal('character')]),
    scale: t.Object({ min: t.Integer(), max: t.Integer(), displayStep: t.Integer({ minimum: 1 }) }, closed),
    realmId: t.Optional(ContentIdSchema),
    meaning: t.Optional(t.String({ maxLength: 4096 })),
    canonicalLabel: t.Optional(t.String({ maxLength: 4096 })),
    labelRevision: t.Optional(t.Integer({ minimum: 1 })),
    lifecycle: t.Optional(
      t.Object(
        { state: t.Union([t.Literal('active'), t.Literal('retired')]), revision: t.Integer({ minimum: 1 }) },
        closed,
      ),
    ),
  },
  closed,
);
function historyReviewItem() {
  return memoizedValue(historyReviewItem, () =>
    t.Union([
      t.Object(
        {
          revisionId: ContentIdSchema,
          state: t.Literal('available'),
          citation: voteCitation(),
          question: historyQuestion,
          citations: t.Optional(
            t.Array(t.Object({ citation: voteCitation(), question: historyQuestion }, closed), {
              maxItems: MAX_REVIEW_CITATIONS,
            }),
          ),
        },
        closed,
      ),
      t.Object(
        { revisionId: ContentIdSchema, state: t.Literal('unavailable'), citation: t.Null(), question: t.Null() },
        closed,
      ),
    ]),
  );
}
const mediaDigest = t.String({ pattern: '^[0-9a-f]{64}$' });
const imageDimension = t.Integer({ minimum: 1 });
function historyImage() {
  return memoizedValue(historyImage, () =>
    t.Object(
      {
        id: ContentIdSchema,
        containerId: ContentIdSchema,
        digest: mediaDigest,
        width: imageDimension,
        height: imageDimension,
        variants: t.Array(
          t.Object(
            {
              format: t.Union([t.Literal('avif'), t.Literal('webp')]),
              width: t.Integer({ minimum: 1, maximum: 2560 }),
              height: imageDimension,
            },
            closed,
          ),
          { minItems: 1, maxItems: 12 },
        ),
        placeholder: t.Union([
          t.Object(
            { thumbhash: t.String({ minLength: 1, maxLength: 44 }), color: t.String({ pattern: '^#[0-9a-f]{6}$' }) },
            closed,
          ),
          t.Null(),
        ]),
        focalPoint: t.Union([
          t.Object({ x: t.Number({ minimum: 0, maximum: 1 }), y: t.Number({ minimum: 0, maximum: 1 }) }, closed),
          t.Null(),
        ]),
        credit: t.Union([CoverCreditSchema, t.Null()]),
      },
      closed,
    ),
  );
}
function historyMediaItem() {
  return memoizedValue(historyMediaItem, () =>
    t.Union([
      t.Object(
        {
          id: ContentIdSchema,
          state: t.Literal('available'),
          image: historyImage(),
        },
        closed,
      ),
      t.Object({ id: ContentIdSchema, state: t.Literal('concealed') }, closed),
    ]),
  );
}
const historyOperation = t.Object(
  {
    action: t.String({ minLength: 1, maxLength: 128 }),
    operationId: t.String({ minLength: 1, maxLength: 256 }),
    state: t.Union([
      t.Literal('available'),
      t.Literal('denied'),
      t.Literal('sign_in_required'),
      t.Literal('unavailable'),
      t.Literal('not_applicable'),
    ]),
  },
  closed,
);
const historyActionReference = t.Union([
  t.Object(
    {
      type: t.Literal('content.thread'),
      id: ContentIdSchema,
      state: t.Union([t.Literal('current'), t.Literal('withheld')]),
      operations: t.Array(historyOperation, { maxItems: 256 }),
    },
    closed,
  ),
  t.Object(
    {
      type: t.Literal('content.post'),
      id: ContentIdSchema,
      sourceRevisionId: ContentIdSchema,
      state: t.Union([t.Literal('current'), t.Literal('withheld')]),
      operations: t.Array(historyOperation, { maxItems: 256 }),
    },
    closed,
  ),
]);
const historyPageCurrentness = t.Object(
  {
    source: t.Literal('current'),
    conversation: t.Literal('current'),
    place: t.Literal('current'),
    head: t.Literal('current'),
    authors: t.Union([t.Literal('current'), t.Literal('unavailable')]),
    mentions: t.Union([t.Literal('current'), t.Literal('unavailable')]),
    subjects: t.Union([t.Literal('current'), t.Literal('unavailable')]),
    reviewScores: t.Union([t.Literal('current'), t.Literal('unavailable')]),
    media: t.Union([t.Literal('current'), t.Literal('unavailable')]),
    actions: t.Union([t.Literal('current'), t.Literal('unavailable')]),
  },
  closed,
);
export function HistoryPageContextSchema() {
  return memoizedValue(HistoryPageContextSchema, () =>
    t.Object(
      {
        viewer: t.Union([
          t.Object({ kind: t.Literal('account'), id: ContentIdSchema }, closed),
          t.Object({ kind: t.Literal('anonymous') }, closed),
        ]),
        conversation: t.Object(
          {
            id: ContentIdSchema,
            kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
            title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
            authorId: ContentIdSchema,
            publishedByDelegate: t.Optional(t.Literal(true)),
            boardId: ContentIdSchema,
            placeId: ContentIdSchema,
            subjectIds: t.Array(ContentIdSchema, { maxItems: 128 }),
            createdAt: t.String({ format: 'date-time' }),
          },
          closed,
        ),
        place: t.Union([
          t.Object({ kind: t.Literal('global'), id: ContentIdSchema }, closed),
          t.Object({ kind: t.Literal('realm'), id: ContentIdSchema }, closed),
        ]),
        head: t.Object(
          {
            postId: ContentIdSchema,
            revisionId: t.Union([ContentIdSchema, t.Null()]),
            state: t.Union([t.Literal('current'), t.Literal('erased')]),
            authorId: t.Union([ContentIdSchema, t.Null()]),
            publishedByDelegate: t.Optional(t.Literal(true)),
            createdAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
            revisedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
          },
          closed,
        ),
        authors: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            items: t.Array(historyAuthor, { maxItems: 102 }),
          },
          closed,
        ),
        mentions: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            items: t.Array(historyMention, { maxItems: 100 }),
          },
          closed,
        ),
        subjects: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            limit: t.Literal(4),
            items: t.Array(historySubject(), { maxItems: 4 }),
          },
          closed,
        ),
        reviewScores: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            items: t.Array(historyReviewItem(), { maxItems: 100 }),
          },
          closed,
        ),
        media: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            items: t.Array(historyMediaItem(), { maxItems: 3200 }),
          },
          closed,
        ),
        actions: t.Object(
          {
            state: t.Union([t.Literal('current'), t.Literal('unavailable')]),
            retryable: t.Boolean(),
            references: t.Array(historyActionReference, { maxItems: 2 }),
          },
          closed,
        ),
        navigation: t.Object(
          {
            exact: t.Array(t.Object({ postId: ContentIdSchema, revisionId: ContentIdSchema }, closed), {
              maxItems: 100,
            }),
            compareToHead: t.Array(
              t.Object(
                { postId: ContentIdSchema, fromRevisionId: ContentIdSchema, toRevisionId: ContentIdSchema },
                closed,
              ),
              { maxItems: 100 },
            ),
          },
          closed,
        ),
        currentness: historyPageCurrentness,
        retry: t.Union([
          t.Object(
            {
              state: t.Literal('same_cursor'),
              cursor: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
            },
            closed,
          ),
          t.Object({ state: t.Literal('none') }, closed),
        ]),
      },
      closed,
    ),
  );
}
export function RevisionPageResponseSchema() {
  return memoizedValue(RevisionPageResponseSchema, () =>
    t.Object(
      {
        revisions: t.Array(ItemViewSchema(), { maxItems: 100 }),
        next: t.Union([t.String(), t.Null()]),
        page: HistoryPageContextSchema(),
      },
      closed,
    ),
  );
}

/** A distinct closed projection: a header can never masquerade as an ItemView. */
export function PostRevisionHeaderSchema() {
  return memoizedValue(PostRevisionHeaderSchema, () =>
    t.Object(
      {
        postId: ContentIdSchema,
        threadId: ContentIdSchema,
        revisionId: ContentIdSchema,
        sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
        recordedAt: t.String({ format: 'date-time' }),
        authorId: ContentIdSchema,
        publishedByDelegate: t.Optional(t.Literal(true)),
        licence,
        kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
        documentKind: t.Union([t.Literal('opening'), t.Literal('reply')]),
        subjectIds: t.Array(ContentIdSchema, { maxItems: 128 }),
      },
      closed,
    ),
  );
}
export function PostRevisionHeadersResponseSchema() {
  return memoizedValue(PostRevisionHeadersResponseSchema, () =>
    t.Object(
      {
        revisions: t.Array(PostRevisionHeaderSchema(), { maxItems: 100 }),
        next: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
      },
      closed,
    ),
  );
}

// Portable semantic validators include the shared bulk Rights checks. The exact
// portable schema also supplies OpenAPI; Elysia must not strip unknown members.
export function MediaImportInputSchema() {
  return memoizedValue(MediaImportInputSchema, () =>
    strictContentSchema(MediaImportRequestSchema, checkMediaImportRequest),
  );
}
export function MediaImportReceiptSchema() {
  return memoizedValue(MediaImportReceiptSchema, () => strictContentSchema(MediaImportAcceptedSchema));
}
export function MediaImportPollSchema() {
  return memoizedValue(MediaImportPollSchema, () =>
    strictContentSchema(MediaImportStatusSchema, checkMediaImportStatus),
  );
}
function boardQuestion() {
  return memoizedValue(boardQuestion, () =>
    t.Object(
      {
        threadId: ContentIdSchema,
        status: DiscussionActivitySchema.properties.replyStatus,
        answer: t.Optional(t.Object({ postId: ContentIdSchema, revisionId: ContentIdSchema }, closed)),
      },
      closed,
    ),
  );
}

export function BoardThreadsQuerySchema() {
  return memoizedValue(BoardThreadsQuerySchema, () =>
    t.Object(
      {
        ...ContentPageQuerySchema.properties,
        sort: t.Optional(
          t.Union([
            t.Literal('newest'),
            t.Literal('oldest'),
            t.Literal('active'),
            t.Literal('recent'),
            t.Literal('hot'),
          ]),
        ),
        query: t.Optional(t.String({ maxLength: 4096 })),
        questionsOnly: t.Optional(t.Literal('yes')),
        replyStatus: t.Optional(ReplyStatus),
      },
      closed,
    ),
  );
}
export function BoardThreadsResponseSchema() {
  return memoizedValue(BoardThreadsResponseSchema, () =>
    t.Object(
      {
        pinnedThreads: t.Array(ThreadViewSchema(), { maxItems: 5 }),
        threads: t.Array(ThreadViewSchema(), { maxItems: 100 }),
        questions: t.Optional(t.Array(boardQuestion(), { maxItems: 105 })),
        next: t.Union([t.String(), t.Null()]),
        rankRefreshedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
      },
      closed,
    ),
  );
}
const boardAdvice = t.Union([
  t.Literal('allowed'),
  t.Literal('denied'),
  t.Literal('sign-in'),
  t.Literal('unavailable'),
]);
const boardAuthor = t.Union([
  t.Object(
    {
      state: t.Literal('available'),
      id: ContentIdSchema,
      kind: t.Union([t.Literal('actor'), t.Literal('organization')]),
      handle: t.Union([t.String(), t.Null()]),
      displayName: t.Union([t.String(), t.Null()]),
      automated: t.Boolean(),
    },
    closed,
  ),
  t.Object({ state: t.Literal('unavailable') }, closed),
]);
const boardOpeningCounts = t.Union([
  t.Object(
    {
      state: t.Literal('as-of'),
      values: t.Object(
        {
          upvote: t.Optional(reactionCount),
          downvote: t.Optional(reactionCount),
          like: t.Optional(reactionCount),
          love: t.Optional(reactionCount),
          laugh: t.Optional(reactionCount),
          insightful: t.Optional(reactionCount),
          sad: t.Optional(reactionCount),
        },
        closed,
      ),
      source: t.Object({ epoch: t.Integer({ minimum: 1 }), position: t.String({ pattern: '^[1-9][0-9]*$' }) }, closed),
    },
    closed,
  ),
  t.Object({ state: t.Literal('unavailable') }, closed),
]);
const boardOpeningComments = t.Union([
  t.Object(
    {
      state: t.Literal('current'),
      cohort: t.Union([t.Literal('public'), t.Literal('viewer')]),
      count: t.Object(
        { kind: t.Union([t.Literal('exact'), t.Literal('lower-bound')]), value: t.Integer({ minimum: 0 }) },
        closed,
      ),
      lastActivityAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
      source: t.Object({ epoch: t.Integer({ minimum: 1 }), position: t.String({ pattern: '^[1-9][0-9]*$' }) }, closed),
    },
    closed,
  ),
  t.Object({ state: t.Literal('unavailable') }, closed),
]);
function boardOpeningMedia() {
  return memoizedValue(boardOpeningMedia, () =>
    t.Union([
      t.Object({ state: t.Literal('none'), images: t.Array(RealmPresentationImageSchema(), { maxItems: 0 }) }, closed),
      t.Object(
        {
          state: t.Literal('available'),
          images: t.Array(RealmPresentationImageSchema(), { minItems: 1, maxItems: 32 }),
        },
        closed,
      ),
      t.Object(
        { state: t.Literal('unavailable'), images: t.Array(RealmPresentationImageSchema(), { maxItems: 0 }) },
        closed,
      ),
    ]),
  );
}
export function BoardOpeningCardSchema() {
  return memoizedValue(BoardOpeningCardSchema, () =>
    t.Object(
      {
        thread: ThreadViewSchema(),
        target: t.Object({ kind: t.Literal('thread'), id: ContentIdSchema, boardId: ContentIdSchema }, closed),
        authors: t.Object({ thread: boardAuthor, openingPost: boardAuthor }, closed),
        media: boardOpeningMedia(),
        interaction: t.Object(
          {
            target: t.Object({ kind: t.Literal('thread'), id: ContentIdSchema }, closed),
            counts: boardOpeningCounts,
            viewer: t.Union([
              t.Object({ state: t.Literal('current'), reaction: t.Union([reactionKind(), t.Null()]) }, closed),
              t.Object({ state: t.Literal('not-applicable') }, closed),
            ]),
          },
          closed,
        ),
        comments: boardOpeningComments,
        actions: t.Object({ reply: boardAdvice, react: boardAdvice, share: t.Literal('available') }, closed),
      },
      closed,
    ),
  );
}
/** Private, exact selected inspection; it is not a Board page or command. */
export const BoardPinAdviceInputSchema = t.Object(
  {
    selected: t.Array(
      t.Object(
        {
          threadId: ContentIdSchema,
          placeId: ContentIdSchema,
          sourceRevisionId: ContentIdSchema,
        },
        closed,
      ),
      { maxItems: 25 },
    ),
    pinRevision: t.Optional(t.String({ pattern: '^(0|[1-9][0-9]{0,18})$' })),
  },
  closed,
);
export const BoardPinAdviceResponseSchema = t.Union([
  t.Object({ state: t.Literal('stale') }, closed),
  t.Object(
    {
      state: t.Literal('ready'),
      viewer: t.Object({ kind: t.Literal('account'), id: ContentIdSchema }, closed),
      boardId: ContentIdSchema,
      pinRevision: t.String({ pattern: '^(0|[1-9][0-9]{0,18})$' }),
      management: t.Union([t.Literal('allowed'), t.Literal('denied')]),
      threads: t.Array(
        t.Object(
          {
            threadId: ContentIdSchema,
            pinned: t.Boolean(),
            actions: t.Array(t.Union([t.Literal('pin'), t.Literal('unpin')]), { maxItems: 1 }),
            reportsReadable: t.Optional(t.Literal(true)),
          },
          closed,
        ),
        { maxItems: 25 },
      ),
    },
    closed,
  ),
]);
export const BoardThreadPinInputSchema = t.Object({ pinned: t.Boolean() }, closed);
export const BoardThreadPinResponseSchema = t.Object(
  {
    boardId: ContentIdSchema,
    threadId: ContentIdSchema,
    pinned: t.Boolean(),
    pinPosition: t.Union([t.Integer({ minimum: 1, maximum: 5 }), t.Null()]),
  },
  closed,
);
/** The shared sitemap feed shape: every feed pages with an opaque cursor and lists items that carry `lastModified`. */
export const SitemapQuerySchema = t.Object(
  {
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 1000, multipleOf: 1 })),
  },
  closed,
);
export const sitemapLastModified = t.String({ format: 'date-time' });
export function sitemapPageSchema<Item extends TSchema>(item: Item) {
  return t.Object({ items: t.Array(item, { maxItems: 1000 }), next: t.Union([t.String(), t.Null()]) }, closed);
}
export const SitemapBoardItemSchema = t.Object({ id: ContentIdSchema, lastModified: sitemapLastModified }, closed);
export const SitemapThreadItemSchema = t.Object(
  { id: ContentIdSchema, title: t.Union([t.String(), t.Null()]), lastModified: sitemapLastModified },
  closed,
);
export const SitemapBoardPageSchema = sitemapPageSchema(SitemapBoardItemSchema);
export const SitemapThreadPageSchema = sitemapPageSchema(SitemapThreadItemSchema);
export function SubjectThreadsQuerySchema() {
  return memoizedValue(SubjectThreadsQuerySchema, () =>
    t.Object(
      {
        place: ContentIdSchema,
        kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
        comments: t.Optional(t.Literal('1')),
        q: t.Optional(t.String({ minLength: 1, maxLength: SUBJECT_REVIEW_TITLE_LIMIT })),
        reviewTagId: t.Optional(ContentIdSchema),
        ratingQuestionId: t.Optional(ContentIdSchema),
        stars: t.Optional(t.Numeric({ minimum: 1, maximum: 10, multipleOf: 1 })),
        sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')])),
        following: t.Optional(t.Literal('1')),
        reviewTotal: t.Optional(t.Literal('1')),
        cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 20, multipleOf: 1 })),
      },
      closed,
    ),
  );
}
function subjectThreadCardAuthor() {
  return memoizedValue(subjectThreadCardAuthor, () =>
    t.Union([
      t.Object({ state: t.Literal('current'), identity: FeedAuthorSchema }, closed),
      t.Object({ state: t.Literal('unavailable') }, closed),
      t.Object({ state: t.Literal('withheld') }, closed),
    ]),
  );
}
const subjectThreadCardOperation = t.Object(
  {
    action: t.String(),
    operationId: t.String(),
    state: t.Union([
      t.Literal('available'),
      t.Literal('sign_in_required'),
      t.Literal('denied'),
      t.Literal('withheld'),
      t.Literal('unavailable'),
      t.Literal('not_applicable'),
    ]),
  },
  closed,
);
const subjectThreadCardActionReference = t.Object(
  {
    type: t.Union([t.Literal('content.thread'), t.Literal('content.post')]),
    id: ContentIdSchema,
    sourceRevisionId: t.Optional(ContentIdSchema),
    state: t.Union([t.Literal('current'), t.Literal('withheld')]),
    operations: t.Array(subjectThreadCardOperation, { maxItems: 256 }),
  },
  closed,
);
function subjectThreadCardImage() {
  return memoizedValue(subjectThreadCardImage, () =>
    t.Object(
      {
        id: ContentIdSchema,
        containerId: ContentIdSchema,
        digest: t.String({ pattern: '^[0-9a-f]{64}$' }),
        width: t.Integer({ minimum: 1 }),
        height: t.Integer({ minimum: 1 }),
        variants: t.Array(
          t.Object(
            {
              format: t.Union([t.Literal('avif'), t.Literal('webp')]),
              width: t.Integer({ minimum: 1, maximum: 2560 }),
              height: t.Integer({ minimum: 1 }),
            },
            closed,
          ),
          { minItems: 1, maxItems: 12 },
        ),
        placeholder: t.Union([
          t.Object(
            { thumbhash: t.String({ minLength: 1, maxLength: 44 }), color: t.String({ pattern: '^#[0-9a-f]{6}$' }) },
            closed,
          ),
          t.Null(),
        ]),
        focalPoint: t.Union([
          t.Object({ x: t.Number({ minimum: 0, maximum: 1 }), y: t.Number({ minimum: 0, maximum: 1 }) }, closed),
          t.Null(),
        ]),
        credit: t.Union([CoverCreditSchema, t.Null()]),
      },
      closed,
    ),
  );
}

export const AcceptedAnswerPreviewSchema = t.Object(
  {
    postId: t.String({ format: 'uuid' }),
    revisionId: t.String({ format: 'uuid' }),
    excerpt: t.Union([t.String({ maxLength: 320 }), t.Null()]),
  },
  closed,
);

export function SubjectThreadCardSchema() {
  return memoizedValue(SubjectThreadCardSchema, () =>
    t.Unsafe<SubjectThreadCard>(
      t.Object(
        {
          state: t.Union([t.Literal('current'), t.Literal('erased')]),
          authors: t.Object({ thread: subjectThreadCardAuthor(), openingPost: subjectThreadCardAuthor() }, closed),
          presentation: t.Union([
            t.Object(
              { state: t.Literal('current'), language: t.Union([t.String(), t.Null()]), spoiler: t.Boolean() },
              closed,
            ),
            t.Object({ state: t.Literal('withheld') }, closed),
          ]),
          media: t.Object(
            {
              state: t.Union([
                t.Literal('none'),
                t.Literal('available'),
                t.Literal('unavailable'),
                t.Literal('withheld'),
              ]),
              images: t.Array(subjectThreadCardImage(), { maxItems: 32 }),
            },
            closed,
          ),
          comments: t.Union([
            t.Object(
              {
                state: t.Literal('current'),
                cohort: t.Literal('public'),
                count: t.Object(
                  { kind: t.Union([t.Literal('exact'), t.Literal('lower-bound')]), value: t.Integer({ minimum: 0 }) },
                  closed,
                ),
                lastActivityAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
                source: t.Object(
                  { epoch: t.Integer({ minimum: 1 }), position: t.String({ pattern: '^[0-9]+$' }) },
                  closed,
                ),
              },
              closed,
            ),
            t.Object({ state: t.Union([t.Literal('unavailable'), t.Literal('withheld')]) }, closed),
          ]),
          actions: t.Object(
            {
              state: t.Union([t.Literal('current'), t.Literal('unavailable'), t.Literal('not_applicable')]),
              retryable: t.Boolean(),
              references: t.Array(subjectThreadCardActionReference, { maxItems: 2 }),
            },
            closed,
          ),
          reply: t.Object(
            {
              state: t.Union([
                t.Literal('available'),
                t.Literal('sign_in_required'),
                t.Literal('denied'),
                t.Literal('withheld'),
                t.Literal('unavailable'),
              ]),
            },
            closed,
          ),
          watch: t.Union([
            t.Object({ state: t.Literal('current'), watching: t.Boolean() }, closed),
            t.Object({ state: t.Literal('sign_in_required') }, closed),
            t.Object({ state: t.Literal('unavailable'), retryable: t.Literal(true) }, closed),
            t.Object({ state: t.Literal('withheld') }, closed),
          ]),
          parentContext: t.Optional(FeedParentContextSchema),
          acceptedAnswer: t.Optional(AcceptedAnswerPreviewSchema),
          currentness: t.Object(
            {
              source: t.Literal('current'),
              place: t.Literal('current'),
              authors: t.Union([t.Literal('current'), t.Literal('unavailable'), t.Literal('not_applicable')]),
              reactions: t.Union([t.Literal('current'), t.Literal('unavailable'), t.Literal('not_applicable')]),
              actions: t.Union([t.Literal('current'), t.Literal('unavailable'), t.Literal('not_applicable')]),
              watch: t.Union([
                t.Literal('current'),
                t.Literal('sign_in_required'),
                t.Literal('unavailable'),
                t.Literal('not_applicable'),
              ]),
              media: t.Union([t.Literal('current'), t.Literal('unavailable'), t.Literal('not_applicable')]),
              comments: t.Union([t.Literal('current'), t.Literal('unavailable'), t.Literal('not_applicable')]),
            },
            closed,
          ),
        },
        closed,
      ),
    ),
  );
}
function SubjectThreadEntrySchema() {
  return memoizedValue(SubjectThreadEntrySchema, () =>
    t.Unsafe<SubjectThreadCardEntry>(
      t.Object(
        {
          ...threadViewFields(),
          card: SubjectThreadCardSchema(),
        },
        closed,
      ),
    ),
  );
}
function subjectThreadPlaceSchema() {
  return t.Union([
    t.Object({ kind: t.Literal('global'), id: ContentIdSchema }, closed),
    t.Object(
      {
        kind: t.Literal('realm'),
        id: ContentIdSchema,
        title: t.String(),
        headRevisionId: ContentIdSchema,
        visibility: t.Union([t.Literal('public'), t.Literal('protected')]),
      },
      closed,
    ),
  ]);
}

function subjectThreadPublicationEntrySchema() {
  const request = {
    subjectId: ContentIdSchema,
    placeId: ContentIdSchema,
    kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
  };
  const placeRequest = t.Object(request, closed);
  const source = t.Object(
    {
      partition: t.Integer({ minimum: 0, maximum: 4095 }),
      epoch: t.Integer({ minimum: 1 }),
      position: t.String({ pattern: '^[0-9]+$' }),
    },
    closed,
  );
  const observations = t.Object(
    {
      subject: source,
      place: subjectThreadPlaceSchema(),
      policy: t.Object({ initial: source, final: source }, closed),
      access: t.Object({ initial: t.Array(source, { maxItems: 1 }), final: t.Array(source, { maxItems: 1 }) }, closed),
    },
    closed,
  );
  const current = {
    state: t.Literal('current'),
    actions: t.Object({ createThread: boardAdvice }, closed),
    observations,
  };
  return t.Unsafe<SubjectThreadEntry>(
    t.Union([
      t.Object(
        {
          state: t.Union([t.Literal('concealed'), t.Literal('unavailable')]),
          request: placeRequest,
        },
        closed,
      ),
      t.Object(
        {
          ...current,
          request: placeRequest,
          policy: t.Object(
            {
              title: t.Union([t.String(), t.Null()]),
              community: t.Union([CommunityPresentationSchema(), t.Null()]),
              revision: t.String({ pattern: '^[1-9][0-9]*$' }),
            },
            closed,
          ),
        },
        closed,
      ),
    ]),
  );
}
export function SubjectThreadsResponseSchema() {
  return memoizedValue(SubjectThreadsResponseSchema, () =>
    t.Object(
      {
        sort: SubjectThreadsQuerySchema().properties.sort,
        following: t.Optional(t.Literal(true)),
        reviewTags: t.Optional(
          t.Array(
            t.Object(
              {
                id: ContentIdSchema,
                name: t.String({ minLength: 1, maxLength: 512 }),
                count: t.Integer({ minimum: 1, maximum: 200 }),
              },
              closed,
            ),
            { maxItems: REVIEW_THEME_LIMIT },
          ),
        ),
        selectedReviewTagName: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
        reviewTotal: t.Optional(
          t.Union([
            t.Object({ state: t.Literal('exact'), value: t.Integer({ minimum: 0, maximum: 200 }) }, closed),
            t.Object({ state: t.Literal('incomplete') }, closed),
          ]),
        ),
        reviewQuery: t.Optional(
          t.Object(
            {
              q: SubjectThreadsQuerySchema().properties.q,
              reviewTagId: SubjectThreadsQuerySchema().properties.reviewTagId,
              ratingQuestionId: SubjectThreadsQuerySchema().properties.ratingQuestionId,
              stars: t.Optional(t.Integer({ minimum: 1, maximum: 10 })),
            },
            closed,
          ),
        ),
        entry: subjectThreadPublicationEntrySchema(),
        threads: t.Array(SubjectThreadEntrySchema(), { maxItems: 20 }),
        next: t.Union([t.String(), t.Null()]),
        reactionsAsOf: reactionFreshness,
        context: t.Object(
          {
            subject: t.Object(
              {
                id: ContentIdSchema,
                label: t.Union([t.Object({ value: t.String(), language: t.String() }, closed), t.Null()]),
                source: t.Object(
                  {
                    partition: t.Integer({ minimum: 0, maximum: 4095 }),
                    epoch: t.Integer({ minimum: 1 }),
                    position: t.String({ pattern: '^[0-9]+$' }),
                  },
                  closed,
                ),
              },
              closed,
            ),
            place: subjectThreadPlaceSchema(),
            kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
          },
          closed,
        ),
      },
      closed,
    ),
  );
}

const subjectCommunityThreadKind = t.Union([t.Literal('discussion'), t.Literal('review'), t.Literal('question')]);

export function SubjectCommunityQuerySchema() {
  return memoizedValue(SubjectCommunityQuerySchema, () =>
    t.Object(
      {
        replyStatus: t.Optional(ReplyStatus),
        sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest'), t.Literal('active')])),
        kind: t.Optional(t.Union([t.Literal('all'), subjectCommunityThreadKind, t.Literal('quotation')])),
        cursor: ContentPageQuerySchema.properties.cursor,
        limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|20)$' })),
      },
      closed,
    ),
  );
}

export function SubjectCommunityResponseSchema() {
  return memoizedValue(SubjectCommunityResponseSchema, () =>
    t.Object(
      {
        entries: t.Array(
          t.Union([
            t.Object(
              {
                kind: subjectCommunityThreadKind,
                activity: t.Optional(DiscussionActivitySchema),
                source: t.Union([t.Literal('direct'), t.Literal('realm'), t.Literal('both')]),
                publishedAt: t.String({ format: 'date-time' }),
                context: SubjectThreadsResponseSchema().properties.context,
                thread: SubjectThreadEntrySchema(),
              },
              closed,
            ),
            t.Object(
              {
                kind: t.Literal('quotation'),
                id: ContentIdSchema,
                label: t.Union([t.String(), t.Null()]),
                publishedAt: t.String({ format: 'date-time' }),
              },
              closed,
            ),
          ]),
          { maxItems: 20 },
        ),
        entry: subjectThreadPublicationEntrySchema(),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}

export const AuthorPostsQuerySchema = t.Object(
  {
    order: t.Optional(t.Union([t.Literal('oldest'), t.Literal('newest')])),
    realmId: t.Optional(ContentIdSchema),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 20, multipleOf: 1 })),
  },
  closed,
);
export const AuthorThreadsQuerySchema = t.Object(
  {
    ...AuthorPostsQuerySchema.properties,
    reviewSubjectId: t.Optional(ContentIdSchema),
    reviewPlaceId: t.Optional(ContentIdSchema),
    kind: t.Optional(t.Union([t.Literal('discussion'), t.Literal('review')])),
  },
  closed,
);
export function AuthorThreadsResponseSchema() {
  return memoizedValue(AuthorThreadsResponseSchema, () =>
    t.Object(
      {
        actionSelection: t.Optional(AuthorContributionSelectionSchema),
        threads: t.Array(
          t.Unsafe<AuthorThreadEntry>(
            t.Object(
              {
                ...threadViewFields(),
                conversationActivity: t.Optional(AuthorConversationActivitySchema),
              },
              closed,
            ),
          ),
          { maxItems: 20 },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}
export function AuthorPostsResponseSchema() {
  return memoizedValue(AuthorPostsResponseSchema, () =>
    t.Object(
      {
        actionSelection: t.Optional(AuthorContributionSelectionSchema),
        posts: t.Array(
          t.Unsafe<AuthorPostEntry>(
            t.Object(
              {
                ...item(),
                availability: t.Literal('available'),
                body: document(),
                thread: t.Object({ id: ContentIdSchema, title: t.Union([t.String(), t.Null()]) }, closed),
                parentContext: t.Optional(FeedParentContextSchema),
                conversationActivity: t.Optional(AuthorConversationActivitySchema),
              },
              closed,
            ),
          ),
          { maxItems: 20 },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}

const mediaLength = t.Integer({ minimum: 1, maximum: 20 * 1024 * 1024 });
export const KnowledgeMediaSelectionSchema = t.Union([
  t.Object(
    {
      representation: t.Literal('authoring'),
      documentId: ContentIdSchema,
      revisionId: ContentIdSchema,
      sourceSha256: mediaDigest,
    },
    closed,
  ),
  t.Object(
    {
      representation: t.Literal('public'),
      documentId: ContentIdSchema,
      revisionId: ContentIdSchema,
      sourceSha256: mediaDigest,
      publicationId: ContentIdSchema,
    },
    closed,
  ),
]);
const manuscriptTarget = {
  catalogueId: ContentIdSchema,
  documentId: ContentIdSchema,
  revisionId: ContentIdSchema,
  sha256: mediaDigest,
};
const manuscriptLanguage = t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH });
const manuscriptMediaSelection = t.Union([
  t.Object(manuscriptTarget, closed),
  t.Object(
    {
      ...manuscriptTarget,
      publicationId: ContentIdSchema,
      occurrenceId: ContentIdSchema,
      language: t.Optional(manuscriptLanguage),
    },
    closed,
  ),
]);
export const DocumentMediaInputSchema = t.Object(
  {
    knowledge: t.Optional(KnowledgeMediaSelectionSchema),
    manuscript: t.Optional(manuscriptMediaSelection),
    ids: t.Array(t.Intersect([ContentIdSchema, t.String({ minLength: 36, maxLength: 36 })]), {
      minItems: 1,
      maxItems: 32,
      uniqueItems: true,
    }),
  },
  closed,
);
export function DocumentImagePresentationSchema() {
  return memoizedValue(DocumentImagePresentationSchema, () =>
    t.Unsafe<DocumentMediaPage['images'][number]>(
      t.Object(
        {
          id: ContentIdSchema,
          containerId: ContentIdSchema,
          digest: mediaDigest,
          width: imageDimension,
          height: imageDimension,
          variants: t.Array(
            t.Object(
              {
                format: t.Union([t.Literal('avif'), t.Literal('webp')]),
                width: t.Integer({ minimum: 1, maximum: 2560 }),
                height: imageDimension,
              },
              closed,
            ),
            { minItems: 1, maxItems: 12 },
          ),
          placeholder: t.Union([
            t.Object(
              {
                thumbhash: t.String({ minLength: 1, maxLength: 44 }),
                color: t.String({ pattern: '^#[0-9a-f]{6}$' }),
              },
              closed,
            ),
            t.Null(),
          ]),
          focalPoint: t.Union([
            t.Object(
              {
                x: t.Number({ minimum: 0, maximum: 1 }),
                y: t.Number({ minimum: 0, maximum: 1 }),
              },
              closed,
            ),
            t.Null(),
          ]),
          credit: t.Union([CoverCreditSchema, t.Null()]),
        },
        closed,
      ),
    ),
  );
}
export function DocumentMediaPageSchema() {
  return memoizedValue(DocumentMediaPageSchema, () =>
    t.Unsafe<DocumentMediaPage>(
      t.Object(
        {
          images: t.Array(DocumentImagePresentationSchema(), { maxItems: 32 }),
        },
        closed,
      ),
    ),
  );
}
const reservationRequestId = t.String({ minLength: 1, maxLength: 255 });
const mediaReservationFields = {
  mediaType: t.Union([
    t.Literal('image/avif'),
    t.Literal('image/gif'),
    t.Literal('image/jpeg'),
    t.Literal('image/png'),
    t.Literal('image/webp'),
  ]),
  byteCount: mediaLength,
  sha256: t.Optional(mediaDigest),
};
const zoneImagePurposes = [t.Literal(ZONE_IMAGE_PURPOSES[0]), t.Literal(ZONE_IMAGE_PURPOSES[1])] as const;
export const MediaReservationInputSchema = t.Union([
  t.Object(
    {
      containerId: ContentIdSchema,
      purpose: t.Union([
        t.Literal('post-image'),
        t.Literal('knowledge-image'),
        t.Literal('blog-image'),
        t.Literal('manuscript-image'),
        t.Literal('avatar'),
      ]),
      ...mediaReservationFields,
    },
    closed,
  ),
  t.Object(
    {
      newThread: t.Object(
        {
          placeId: ContentIdSchema,
          subjectId: t.Optional(ContentIdSchema),
          idempotencyKey: reservationRequestId,
        },
        closed,
      ),
      purpose: t.Literal('post-image'),
      ...mediaReservationFields,
    },
    closed,
  ),
]);
export const RealmMediaReservationInputSchema = t.Object(
  { purpose: t.Union([t.Literal('realm-icon'), t.Literal('realm-banner')]), ...mediaReservationFields },
  closed,
);
export const ZoneMediaReservationInputSchema = t.Object(
  { purpose: t.Union([...zoneImagePurposes]), ...mediaReservationFields },
  closed,
);
export const MediaCompletionInputSchema = t.Object(
  {
    containerId: ContentIdSchema,
    reservationRequestId,
    byteCount: mediaLength,
    sha256: mediaDigest,
  },
  closed,
);
const mediaReservationMetadata = t.Object(
  {
    id: ContentIdSchema,
    state: t.Union([
      t.Literal('reserved'),
      t.Literal('uploaded'),
      t.Literal('available'),
      t.Literal('rejected'),
      t.Literal('erased'),
    ]),
    byteCount: mediaLength,
    mediaType: t.String(),
    sha256: t.Union([mediaDigest, t.Null()]),
    containerId: ContentIdSchema,
    uploaderId: ContentIdSchema,
    key: t.String(),
    reservationRequestId,
  },
  closed,
);
export const MediaReservationResponseSchema = t.Object(
  {
    media: t.Union([
      mediaReservationMetadata,
      t.Object(
        {
          ...mediaReservationMetadata.properties,
          purpose: t.Union([
            t.Literal('knowledge-image'),
            t.Literal('blog-image'),
            t.Literal('manuscript-image'),
            t.Literal('avatar'),
            t.Literal('realm-icon'),
            t.Literal('realm-banner'),
            ...zoneImagePurposes,
          ]),
        },
        closed,
      ),
    ]),
  },
  closed,
);
export const MediaCompletionResponseSchema = t.Object(
  {
    media: t.Object({ id: ContentIdSchema, state: t.Literal('uploaded') }, closed),
  },
  closed,
);
export const MediaDownloadQuerySchema = t.Object(
  {
    variant: t.String({ minLength: 1, maxLength: 32 }),
    knowledgeRepresentation: t.Optional(t.Union([t.Literal('authoring'), t.Literal('public')])),
    knowledgeDocumentId: t.Optional(ContentIdSchema),
    knowledgeRevisionId: t.Optional(ContentIdSchema),
    knowledgeSourceSha256: t.Optional(mediaDigest),
    knowledgePublicationId: t.Optional(ContentIdSchema),
    manuscriptCatalogueId: t.Optional(ContentIdSchema),
    manuscriptDocumentId: t.Optional(ContentIdSchema),
    manuscriptRevisionId: t.Optional(ContentIdSchema),
    manuscriptSha256: t.Optional(mediaDigest),
    manuscriptPublicationId: t.Optional(ContentIdSchema),
    manuscriptOccurrenceId: t.Optional(ContentIdSchema),
    manuscriptLanguage: t.Optional(manuscriptLanguage),
  },
  closed,
);
export const MediaDownloadResponseSchema = t.Object(
  {
    allowed: t.Literal(true),
    key: t.String(),
    sha256: mediaDigest,
    mediaType: t.String(),
    byteCount: t.Integer({ minimum: 1 }),
    publicCache: t.Literal(false),
    cacheControl: t.Union([t.Literal('private, no-cache'), t.Literal('private, no-store')]),
  },
  closed,
);
export const AvatarUploadAdviceQuerySchema = t.Object({}, closed);
export const AvatarUploadAdviceResponseSchema = t.Object(
  {
    viewerState: t.Literal('signed_in'),
    viewer: t.Object({ accountId: ContentIdSchema }, closed),
    target: t.Object({ containerId: ContentIdSchema, purpose: t.Literal('avatar') }, closed),
    constraints: t.Object(
      {
        mediaTypes: t.Tuple([
          t.Literal('image/avif'),
          t.Literal('image/gif'),
          t.Literal('image/jpeg'),
          t.Literal('image/png'),
          t.Literal('image/webp'),
        ]),
        maxByteCount: t.Literal(20_971_520),
      },
      closed,
    ),
    allowedActions: t.Union([t.Tuple([t.Literal('upload')]), t.Tuple([])]),
  },
  closed,
);
export type AvatarUploadAdvice = Static<typeof AvatarUploadAdviceResponseSchema>;

const ownMediaVariant = t.String({
  pattern: '^(original|(avif|webp)-([1-9]|[1-9][0-9]|[12][0-9]{2}|3[01][0-9]|320|640|960|1280|1920|2560))$',
});
const ownMediaAction = (operationId: string) => t.Object({ operationId: t.Literal(operationId) }, closed);
export const OwnMediaInventoryQuerySchema = t.Object(
  { cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })) },
  closed,
);
export const OwnMediaInventoryEntrySchema = t.Object(
  {
    id: ContentIdSchema,
    purpose: t.Union([
      t.Literal('post-image'),
      t.Literal('knowledge-image'),
      t.Literal('blog-image'),
      t.Literal('manuscript-image'),
      t.Literal('avatar'),
      t.Literal('realm-icon'),
      t.Literal('realm-banner'),
      ...zoneImagePurposes,
      t.Literal('cover'),
    ]),
    state: t.Union([
      t.Literal('reserved'),
      t.Literal('uploaded'),
      t.Literal('available'),
      t.Literal('rejected'),
      t.Literal('erased'),
    ]),
    declaredMediaType: t.Union([t.String({ maxLength: 64 }), t.Null()]),
    actualMediaType: t.Union([t.String({ maxLength: 64 }), t.Null()]),
    declaredByteCount: t.Union([mediaLength, t.Null()]),
    actualByteCount: t.Union([mediaLength, t.Null()]),
    createdAt: t.String({ format: 'date-time' }),
    claimedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
    collectionPending: t.Boolean(),
    takenDown: t.Boolean(),
    container: t.Union([
      t.Object(
        {
          id: ContentIdSchema,
          kind: t.Union([t.Literal('thread'), t.Literal('post'), t.Literal('realm'), t.Literal('account')]),
        },
        closed,
      ),
      t.Null(),
    ]),
    actions: t.Object(
      {
        read: t.Union([
          t.Object(
            {
              operationId: t.Literal('media.authorize_download'),
              variants: t.Array(ownMediaVariant, { minItems: 1, maxItems: 13 }),
              recheckAtUse: t.Literal(true),
            },
            closed,
          ),
          t.Null(),
        ]),
        remove: t.Union([ownMediaAction('media.delete'), t.Null()]),
        resume: t.Union([
          t.Object(
            {
              operationId: t.Literal('media.read_reservation'),
              mode: t.Union([t.Literal('same-reservation'), t.Literal('processing')]),
              requiresOriginalFile: t.Literal(true),
            },
            closed,
          ),
          t.Null(),
        ]),
        retry: t.Union([
          t.Object(
            {
              operationId: t.Literal('media.create'),
              guidance: t.Literal('choose-new-file'),
            },
            closed,
          ),
          t.Null(),
        ]),
      },
      closed,
    ),
  },
  closed,
);
export const OwnMediaInventoryPageSchema = t.Object(
  {
    availability: t.Literal('available'),
    entries: t.Array(OwnMediaInventoryEntrySchema, { maxItems: 20 }),
    nextCursor: t.Union([t.String({ minLength: 1, maxLength: 2048 }), t.Null()]),
  },
  closed,
);
export type OwnMediaInventoryPage = Static<typeof OwnMediaInventoryPageSchema>;

/** Only report lists accept these selectors; unrelated content pages remain unchanged. */
export const ReportPageQuerySchema = t.Object(
  {
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
    status: t.Optional(t.Union([t.Literal('all'), t.Literal('pending'), t.Literal('resolved')])),
    targetKind: t.Optional(
      t.Union([
        t.Literal('all'),
        t.Literal('board'),
        t.Literal('thread'),
        t.Literal('post'),
        t.Literal('subject'),

        t.Literal('realm'),
      ]),
    ),
    triage: t.Optional(t.Union([t.Literal('urgent'), t.Literal('mine'), t.Literal('unassigned')])),
    order: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')])),
  },
  closed,
);

export function ReportPageResponseSchema() {
  return memoizedValue(ReportPageResponseSchema, () =>
    t.Object(
      {
        reports: t.Array(ModeratorReportResponseSchema().properties.report, { maxItems: 100 }),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}

export const CatalogueReportPageQuerySchema = t.Object(
  {
    ...ReportPageQuerySchema.properties,
    targetKind: t.Optional(
      t.Union([...ReportPageQuerySchema.properties.targetKind.anyOf, t.Literal('account'), t.Literal('manuscript')]),
    ),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
  },
  closed,
);
export function CatalogueReportPageResponseSchema() {
  return memoizedValue(CatalogueReportPageResponseSchema, () =>
    t.Object(
      {
        ...ReportPageResponseSchema().properties,
        reports: t.Array(ModeratorReportResponseSchema().properties.report, { maxItems: 50 }),
      },
      closed,
    ),
  );
}

export const ModerationReasonSchema = t.Object({ reason: t.String({ minLength: 1, maxLength: 1024 }) }, closed);
export const ModerationResponseSchema = t.Object({ securityRevision: t.String({ pattern: '^[1-9][0-9]*$' }) }, closed);
export const AuthorErasureInputSchema = t.Object({ authorId: ContentIdSchema }, closed);
const operationCount = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const operationCounts = { processedPosts: operationCount, movedPosts: operationCount };
const operationBase = {
  name: t.String({ pattern: '^operations/[0-9a-f-]{36}$' }),
  metadata: t.Object(
    {
      type: t.Literal('content.author_erasure'),
      threadId: ContentIdSchema,
      authorId: ContentIdSchema,
      ...operationCounts,
      steps: operationCount,
    },
    closed,
  ),
};
/** Pending has no result; a completed AIP-151 operation has exactly one arm. */
export const OperationSchema = t.Unsafe<Operation>(
  t.Union([
    t.Object({ ...operationBase, done: t.Literal(false) }, closed),
    t.Object({ ...operationBase, done: t.Literal(true), response: t.Object(operationCounts, closed) }, closed),
    t.Object(
      {
        ...operationBase,
        done: t.Literal(true),
        error: t.Object(
          {
            code: t.Integer({ minimum: 1, maximum: 16 }),
            message: t.String(),
            details: t.Optional(t.Array(t.Unknown())),
          },
          closed,
        ),
      },
      closed,
    ),
  ]),
);

export const ContentEditionInputSchema = t.Object(
  {
    postId: ContentIdSchema,
    revisionId: ContentIdSchema,
    targetSubjectId: ContentIdSchema,
  },
  closed,
);
export const EditionSubjectIdentitySchema = t.Object(
  {
    id: ContentIdSchema,
    kind: t.Union([t.Literal('available'), t.Literal('missing'), t.Literal('withheld')]),
    label: t.Union([t.Object({ value: t.String(), language: t.String() }, closed), t.Null()]),
  },
  closed,
);
export const EditionIdentitySchema = t.Object(
  {
    subject: EditionSubjectIdentitySchema,
    revisionCreatedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
  },
  closed,
);
export const EditionSourceIdentitySchema = t.Object(
  {
    postId: ContentIdSchema,
    revisionId: ContentIdSchema,
    sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
    revisionCreatedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
    subjects: t.Array(EditionSubjectIdentitySchema, { maxItems: 128 }),
  },
  closed,
);
export const ContentEditionSchema = t.Object(
  {
    editionId: ContentIdSchema,
    identity: t.Optional(EditionIdentitySchema),
    editionRevision: t.String({ pattern: '^[1-9][0-9]*$' }),
    state: t.Union([t.Literal('draft'), t.Literal('published'), t.Literal('withdrawn')]),
    targetSubjectId: ContentIdSchema,
    creatorAccountId: ContentIdSchema,
    revisionId: ContentIdSchema,
    sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
    licence: t.String(),
  },
  closed,
);
export function ContentEditionRevisionSchema() {
  return memoizedValue(ContentEditionRevisionSchema, () =>
    t.Object(
      {
        editionId: ContentIdSchema,
        revisionId: ContentIdSchema,
        sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
        licence: t.String(),
        body: DocumentSnapshotSchema,
      },
      closed,
    ),
  );
}
export const ContentEditionCommandSchema = t.Object(
  {
    editionId: ContentIdSchema,
    editionRevision: t.String({ pattern: '^[1-9][0-9]*$' }),
  },
  closed,
);

/** Private account-home metadata; full document bytes are selected separately. */
export const OwnDraftQuerySchema = t.Object(
  {
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 20, multipleOf: 1 })),
  },
  closed,
);
const draftAction = t.Union([t.String({ maxLength: 256 }), t.Null()]);
export const OwnDraftEntrySchema = t.Unsafe<OwnDraftEntry>(
  t.Object(
    {
      id: ContentIdSchema,
      threadId: ContentIdSchema,
      firstPostId: ContentIdSchema,
      revisionId: ContentIdSchema,
      authorId: ContentIdSchema,
      kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
      documentKind: t.Union([t.Literal('opening'), t.Literal('reply')]),
      title: t.Union([t.String({ maxLength: 512 }), t.Null()]),
      savedAt: t.String({ format: 'date-time' }),
      licence,
      language: t.Union([t.String({ maxLength: 256 }), t.Null()]),
      subjectIds: subjects,
      mediaIds: media,
      board: t.Object(
        { id: ContentIdSchema, title: t.Union([t.String({ maxLength: 512 }), t.Null()]), realmId: nullableId },
        closed,
      ),
      actions: t.Object(
        { resume: t.String({ maxLength: 256 }), edit: draftAction, publish: draftAction, erase: draftAction },
        closed,
      ),
    },
    closed,
  ),
);
export const OwnDraftResponseSchema = t.Object(
  {
    state: t.Union([t.Literal('ready'), t.Literal('preparing')]),
    viewer: t.Object({ accountId: ContentIdSchema, authnEpoch: t.Integer({ minimum: 1 }) }, closed),
    drafts: t.Array(OwnDraftEntrySchema, { maxItems: 20 }),
    next: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
  },
  closed,
);
