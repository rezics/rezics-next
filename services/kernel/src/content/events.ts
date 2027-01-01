import { memoizedValue } from '../memoized.ts';
import { REVIEW_DISCOVERY_EVENTS } from './review-discovery-events.ts';
import { DISCOVERY_EVENTS, DISCOVERY_OPERATION_EVENTS } from './discovery-events.ts';
import { Type, type Static } from 'typebox';
import { BOARD_EVENTS } from './board-events.ts';
import { MEDIA_EVENTS } from './media-events.ts';
import { MEDIA_IMPORT_EVENTS } from './media-import-events.ts';
import { MEDIA_MODERATION_EVENTS } from './media-moderation-events.ts';
import { MODERATION_EVENTS } from './moderation-events.ts';
import { OPERATION_EVENTS } from './operation-events.ts';
import { REACTION_TARGET_FAMILIES } from './reaction-resource.ts';
import { REPORT_EVENTS } from './report-events.ts';
import { SOURCE_FENCE_EVENTS } from './source-fence-events.ts';

export const REACTION_KINDS = ['upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad'] as const;
export const COMMUNITY_POLL_BALLOT_CHANGED = 'com.rezics.content.community-poll.ballot-changed.v1';
export const COMMUNITY_POLL_CLOSED = 'com.rezics.content.community-poll.closed.v1';
const reactionKind = Type.Enum(REACTION_KINDS);

const UUID = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const discussionChange = Type.Object({ actorId: UUID, selectionId: UUID }, { additionalProperties: false });
const subjectIds = Type.Array(UUID, { maxItems: 128, uniqueItems: true });
const activityAt = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}(?:\\d{3})?Z$' });
const threadIndexFields = {
  placeId: UUID,
  kind: Type.Union([Type.Literal('discussion'), Type.Literal('review')]),
  subjectIds,
  activityAt,
  threadPublishedAt: Type.Optional(activityAt),
  question: Type.Optional(Type.Literal(true)),
  comment: Type.Optional(Type.Literal(true)),
};

/** Closed content event catalogue. Envelope identity and ordering belong to the kernel. */
const editionEvent = Type.Object(
  { editionId: UUID, editionRevision: Type.String({ pattern: '^[1-9][0-9]*$' }) },
  { additionalProperties: false },
);

export function CONTENT_EVENTS() {
  return memoizedValue(
    CONTENT_EVENTS,
    () =>
      ({
        'com.rezics.content.erasure-advanced.v1': Type.Object({ marker: UUID }, { additionalProperties: false }),
        'com.rezics.content.conversation-activity.projected.v1': Type.Object(
          {
            postIds: Type.Array(UUID, { maxItems: 100, minItems: 1, uniqueItems: true }),
            sourceEpoch: Type.Integer({ minimum: 1 }),
            sourcePosition: Type.String({ pattern: '^[1-9][0-9]*$' }),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.board.watch.changed.v1': Type.Object(
          {
            accountId: UUID,
            boardId: UUID,
            watching: Type.Boolean(),
            revision: Type.Integer({ minimum: 1 }),
            choiceIds: Type.Optional(Type.Array(UUID, { minItems: 1, maxItems: 32, uniqueItems: true })),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.watch.removed.v1': Type.Object(
          { accountId: UUID, kind: Type.Union([Type.Literal('thread'), Type.Literal('publication')]), watchId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.thread.reading-position.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.thread.read-frontier.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.discussion-list.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.discussion-view.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.favorite.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.own-drafts.repaired.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.hosted-catalogue.locator-repaired.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.board.slow-mode.changed.v1': Type.Object(
          { boardId: UUID, intervalSeconds: Type.Integer({ minimum: 0, maximum: 86400 }) },
          { additionalProperties: false },
        ),
        'com.rezics.content.feed.indexed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.feed.delivered.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.feed.erased.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.feed.expired.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.edition.creator-indexed.v1': Type.Object(
          { editionId: UUID, creatorAccountId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.edition.created.v1': editionEvent,
        'com.rezics.content.edition.published.v1': editionEvent,
        'com.rezics.content.edition.unpublished.v1': editionEvent,
        'com.rezics.content.knowledge.memo.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.knowledge.table.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.knowledge.memo-views.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.knowledge.lifecycle.changed.v1': Type.Object(
          {
            documentId: UUID,
            notebookId: UUID,
            generation: Type.String({ pattern: '^[1-9][0-9]*$' }),
            action: Type.Union([Type.Literal('trash'), Type.Literal('restore')]),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.knowledge.publication.changed.v1': Type.Object(
          {
            action: Type.Union([Type.Literal('selected'), Type.Literal('withdrawn')]),
            documentId: UUID,
            publicationId: UUID,
            revisionId: UUID,
            subjectId: UUID,
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.conversation.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.interactive.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.drive.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.music.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.video.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.page.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.benchmark.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.benchmark.reconciled.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.knowledge.notebook.created.v1': Type.Object(
          { notebookId: UUID, subjectId: UUID, structureRevisionId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.knowledge.notebook.renamed.v1': Type.Object(
          { notebookId: UUID, metadataRevisionId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.knowledge.collaborator.changed.v1': Type.Object(
          { notebookId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.knowledge.document.created.v1': Type.Object(
          { notebookId: UUID, documentId: UUID, placementId: UUID, revisionId: UUID, structureRevisionId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.knowledge.document.revised.v1': Type.Object(
          { documentId: UUID, previousRevisionId: UUID, revisionId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.knowledge.structure.changed.v1': Type.Object(
          {
            notebookId: UUID,
            structureRevisionId: UUID,
            revisionNumber: Type.String({ pattern: '^[1-9][0-9]*$' }),
            action: Type.Union([
              Type.Literal('notebook_created'),
              Type.Literal('placement_added'),
              Type.Literal('placement_moved'),
              Type.Literal('placement_reordered'),
            ]),
            placementId: Type.Union([UUID, Type.Null()]),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.discussion.links.purged.v1': Type.Object(
          { realmId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.discussion.link.changed.v1': Type.Object(
          {
            realmId: UUID,
            actorId: UUID,
            sourceId: UUID,
            targetId: UUID,
            linkId: UUID,
            duplicate: Type.Boolean(),
            linked: Type.Boolean(),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.discussion.fields.changed.v1': Type.Object(
          { realmId: UUID, actorId: UUID, revision: Type.Integer({ minimum: 1 }) },
          { additionalProperties: false },
        ),
        'com.rezics.content.thread.accepted-answer.changed.v1': discussionChange,
        'com.rezics.content.thread.status.changed.v1': discussionChange,
        'com.rezics.content.thread.classified.v1': Type.Object(
          {
            threadId: UUID,
            itemId: UUID,
            revisionId: UUID,
            actorId: UUID,
            realmId: UUID,
            policyRevision: Type.Integer({ minimum: 0 }),
            revision: Type.Integer({ minimum: 1 }),
            added: Type.Array(UUID, { maxItems: 32, uniqueItems: true }),
            removed: Type.Array(UUID, { maxItems: 32, uniqueItems: true }),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.contribution.submitted.v1': Type.Object({ postId: UUID }, { additionalProperties: false }),
        'com.rezics.content.contribution.indexed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.content.contribution.claimed.v1': Type.Object(
          {
            threadId: UUID,
            itemId: UUID,
            revisionId: UUID,
            actorId: UUID,
            originalActorId: UUID,
            opening: Type.Boolean(),
            ...threadIndexFields,
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.thread.created.v1': Type.Object(
          { threadId: UUID, itemId: UUID, revisionId: UUID, actorId: UUID, ...threadIndexFields },
          { additionalProperties: false },
        ),
        'com.rezics.content.post.created.v1': Type.Object(
          {
            threadId: UUID,
            itemId: UUID,
            revisionId: UUID,
            actorId: UUID,
            ...threadIndexFields,
            draftReply: Type.Optional(Type.Literal(true)),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.post.published.v1': Type.Object(
          { threadId: UUID, itemId: UUID, revisionId: UUID, actorId: UUID, ...threadIndexFields },
          { additionalProperties: false },
        ),
        'com.rezics.content.revision.created.v1': Type.Object(
          {
            threadId: UUID,
            itemId: UUID,
            revisionId: UUID,
            actorId: UUID,
            ...threadIndexFields,
            previousSubjectIds: Type.Optional(subjectIds),
            draftReply: Type.Optional(Type.Literal(true)),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.authored-field.created.v1': Type.Object(
          { id: UUID, subject: UUID, candidate: UUID, authorId: UUID },
          { additionalProperties: false },
        ),
        ...MEDIA_EVENTS,
        ...MEDIA_IMPORT_EVENTS,
        ...MEDIA_MODERATION_EVENTS,
        ...MODERATION_EVENTS,
        'com.rezics.content.post.restored.v1': Type.Object(
          { postId: UUID, securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }) },
          { additionalProperties: false },
        ),
        ...REPORT_EVENTS,
        'com.rezics.content.reaction.changed.v1': Type.Object(
          {
            actorId: UUID,
            targetKind: Type.Enum(REACTION_TARGET_FAMILIES),
            targetId: UUID,
            previousKind: Type.Union([reactionKind, Type.Null()]),
            kind: Type.Union([reactionKind, Type.Null()]),
          },
          { additionalProperties: false },
        ),
        [COMMUNITY_POLL_BALLOT_CHANGED]: Type.Object(
          { accountId: UUID, threadId: UUID },
          { additionalProperties: false },
        ),
        [COMMUNITY_POLL_CLOSED]: Type.Object({}, { additionalProperties: false }),
        ...OPERATION_EVENTS,
        ...BOARD_EVENTS,
        'com.rezics.content.author-item.projected.v1': Type.Object(
          {
            authorAccountId: UUID,
            itemKind: Type.Union([Type.Literal('thread'), Type.Literal('post')]),
            itemId: UUID,
            sourceEpoch: Type.Integer({ minimum: 1 }),
            sourcePosition: Type.String({ pattern: '^[1-9][0-9]*$' }),
          },
          { additionalProperties: false },
        ),
        'com.rezics.content.subject.review-summary.changed.v1': Type.Object(
          { subjectId: UUID, actorId: UUID },
          { additionalProperties: false },
        ),
        'com.rezics.content.subject-thread.projected.v1': Type.Object(
          {
            subjectId: UUID,
            threadId: UUID,
            sourceEpoch: Type.Integer({ minimum: 1 }),
            sourcePosition: Type.String({ pattern: '^[1-9][0-9]*$' }),
          },
          { additionalProperties: false },
        ),
        ...SOURCE_FENCE_EVENTS,
        ...REVIEW_DISCOVERY_EVENTS,
        ...DISCOVERY_EVENTS,
        ...DISCOVERY_OPERATION_EVENTS,
      }) as const,
  );
}

export type ContentEventType = keyof ReturnType<typeof CONTENT_EVENTS>;
export type ContentEventData<T extends ContentEventType> = Static<ReturnType<typeof CONTENT_EVENTS>[T]>;
