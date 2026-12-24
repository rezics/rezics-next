import { Type, type Static } from 'typebox';
export declare const REACTION_KINDS: readonly ['upvote', 'downvote', 'like', 'love', 'laugh', 'insightful', 'sad'];
export declare const COMMUNITY_POLL_BALLOT_CHANGED = "com.rezics.content.community-poll.ballot-changed.v1";
export declare const COMMUNITY_POLL_CLOSED = "com.rezics.content.community-poll.closed.v1";
export declare function CONTENT_EVENTS(): {
    readonly "com.rezics.content.review-discovery.opened.v1": Type.TObject<{
        route: Type.TInteger;
        id: Type.TString;
    }>;
    readonly "com.rezics.content.review-discovery.progress.v1": Type.TObject<{
        route: Type.TInteger;
        id: Type.TString;
        version: Type.TString;
        complete: Type.TBoolean;
    }>;
    readonly "com.rezics.content.review-discovery.changed.v1": Type.TObject<{
        partition: Type.TInteger;
        through: Type.TString;
        ids: Type.TArray<Type.TString>;
        origin: Type.TObject<{
            partition: Type.TInteger;
            epoch: Type.TInteger;
            position: Type.TString;
            eventIndex: Type.TInteger;
            id: Type.TString;
            type: Type.TString;
        }>;
    }>;
    readonly "com.rezics.content.realm-discovery.changed.v1": Type.TObject<{
        realmId: Type.TString;
        realmEpoch: Type.TString;
        boardId: Type.TString;
        threadId: Type.TString;
        sourceRoute: Type.TInteger;
        creationDay: Type.TString;
        sourceVersion: Type.TString;
        contributing: Type.TBoolean;
        change: Type.TUnion<[Type.TLiteral<1>, Type.TLiteral<-1>]>;
    }>;
    readonly "com.rezics.content.realm-discovery.prepared.v1": Type.TObject<{
        route: Type.TInteger;
        intent: Type.TString;
        generation: Type.TString;
    }>;
    readonly "com.rezics.content.realm-discovery.outcome.v1": Type.TObject<{
        route: Type.TInteger;
        intent: Type.TString;
        generation: Type.TString;
    }>;
    readonly 'com.rezics.content.board-thread.projected.v1': Type.TObject<{
        boardId: Type.TString;
        threadId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.board-thread.pin.changed.v1': Type.TObject<{
        boardId: Type.TString;
        threadId: Type.TString;
        actorId: Type.TString;
        pinned: Type.TBoolean;
        pinPosition: Type.TUnion<[Type.TInteger, Type.TNull]>;
    }>;
    readonly 'com.rezics.content.media.reserved.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.uploaded.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.available.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.rejected.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        decisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.erased.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.collection-pending.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.collected.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.import-requested.v1': Type.TObject<{
        mediaId: Type.TString;
    }>;
    readonly 'com.rezics.content.media.taken-down.v1': Type.TObject<{
        mediaId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.restricted.v1': Type.TObject<{
        targetKind: Type.TLiteral<"manuscript">;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.restored.v1': Type.TObject<{
        targetKind: Type.TLiteral<"manuscript">;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.erasure-requested.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
    }>;
    readonly 'com.rezics.content.manuscript.erased.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.appeal-created.v1': Type.TObject<{
        appealId: Type.TString;
        partyRoute: Type.TInteger;
    }>;
    readonly 'com.rezics.content.moderation.appeal-resolved.v1': Type.TObject<{
        appealId: Type.TString;
        partyRoute: Type.TInteger;
    }>;
    readonly 'com.rezics.content.moderation.publication-signal-reviewed.v1': Type.TObject<{
        boardId: Type.TString;
        signalId: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.takedown.v1': Type.TObject<{
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.restored.v1': Type.TObject<{
        targetKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.revision-restricted.v1': Type.TObject<{
        targetKind: Type.TLiteral<"post">;
        targetId: Type.TString;
        revisionId: Type.TString;
        mode: Type.TUnion<[Type.TLiteral<"public">, Type.TLiteral<"hard">]>;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.moderation.revision-restored.v1': Type.TObject<{
        targetKind: Type.TLiteral<"post">;
        targetId: Type.TString;
        revisionId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.post.erased.v1': Type.TObject<{
        postId: Type.TString;
        securityRevision: Type.TString;
        accountErasure: Type.TOptional<Type.TLiteral<true>>;
    }>;
    readonly 'com.rezics.content.moderation.erasure.v1': Type.TObject<{
        threadId: Type.TString;
        postIds: Type.TArray<Type.TString>;
        mediaIds: Type.TArray<Type.TString>;
    }>;
    readonly 'com.rezics.content.author-erasure.requested.v1': Type.TObject<{
        operationId: Type.TString;
        threadId: Type.TString;
        authorId: Type.TString;
    }>;
    readonly 'com.rezics.content.report-locator.installed.v1': Type.TObject<{
        partition: Type.TInteger;
        epoch: Type.TInteger;
        position: Type.TString;
        expected: Type.TString;
        applied: Type.TString;
        complete: Type.TBoolean;
    }>;
    readonly 'com.rezics.content.report-locator.coverage.v1': Type.TObject<{
        partition: Type.TInteger;
    }>;
    readonly 'com.rezics.content.catalogue-report.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.triaged.v1': Type.TObject<{
        reportId: Type.TString;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.content.report-assignment.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.resolved.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.withdrawn.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    readonly 'com.rezics.content.report.created.v1': Type.TObject<{
        reportId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">, Type.TLiteral<"realm">, Type.TLiteral<"account">, Type.TLiteral<"manuscript">]>;
        targetId: Type.TString;
        revisionId: Type.TOptional<Type.TString>;
    }>;
    readonly 'com.rezics.content.report-target.projected.v1': Type.TObject<{
        reportId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">, Type.TLiteral<"realm">, Type.TLiteral<"account">, Type.TLiteral<"manuscript">]>;
        targetId: Type.TString;
    }>;
    readonly 'com.rezics.content.source_fence.taken_down.v1': Type.TObject<{
        route: Type.TInteger;
        source: Type.TString;
        external_id: Type.TString;
        field_group: Type.TUnion<[Type.TLiteral<"facts">, Type.TLiteral<"summary">, Type.TLiteral<"cover">]>;
        securityRevision: Type.TString;
        takenDownAt: Type.TOptional<Type.TString>;
        takedownId: Type.TOptional<Type.TString>;
    }>;
    readonly 'com.rezics.content.conversation-activity.projected.v1': Type.TObject<{
        postIds: Type.TArray<Type.TString>;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.board.watch.changed.v1': Type.TObject<{
        accountId: Type.TString;
        boardId: Type.TString;
        watching: Type.TBoolean;
        revision: Type.TInteger;
    }>;
    readonly 'com.rezics.content.watch.removed.v1': Type.TObject<{
        accountId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"publication">]>;
        watchId: Type.TString;
    }>;
    readonly 'com.rezics.content.thread.reading-position.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.thread.read-frontier.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.discussion-list.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.favorite.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.own-drafts.repaired.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.hosted-catalogue.locator-repaired.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.board.slow-mode.changed.v1': Type.TObject<{
        boardId: Type.TString;
        intervalSeconds: Type.TInteger;
    }>;
    readonly 'com.rezics.content.feed.indexed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.feed.delivered.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.feed.erased.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.feed.expired.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.edition.creator-indexed.v1': Type.TObject<{
        editionId: Type.TString;
        creatorAccountId: Type.TString;
    }>;
    readonly 'com.rezics.content.edition.created.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.edition.published.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.edition.unpublished.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.lifecycle.changed.v1': Type.TObject<{
        documentId: Type.TString;
        notebookId: Type.TString;
        generation: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"trash">, Type.TLiteral<"restore">]>;
    }>;
    readonly 'com.rezics.content.knowledge.publication.changed.v1': Type.TObject<{
        action: Type.TUnion<[Type.TLiteral<"selected">, Type.TLiteral<"withdrawn">]>;
        documentId: Type.TString;
        publicationId: Type.TString;
        revisionId: Type.TString;
        subjectId: Type.TString;
    }>;
    readonly 'com.rezics.content.conversation.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.benchmark.changed.v1': Type.TObject<{}>;
    readonly 'com.rezics.content.knowledge.notebook.created.v1': Type.TObject<{
        notebookId: Type.TString;
        subjectId: Type.TString;
        structureRevisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.notebook.renamed.v1': Type.TObject<{
        notebookId: Type.TString;
        metadataRevisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.collaborator.changed.v1': Type.TObject<{
        notebookId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.document.created.v1': Type.TObject<{
        notebookId: Type.TString;
        documentId: Type.TString;
        placementId: Type.TString;
        revisionId: Type.TString;
        structureRevisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.document.revised.v1': Type.TObject<{
        documentId: Type.TString;
        previousRevisionId: Type.TString;
        revisionId: Type.TString;
    }>;
    readonly 'com.rezics.content.knowledge.structure.changed.v1': Type.TObject<{
        notebookId: Type.TString;
        structureRevisionId: Type.TString;
        revisionNumber: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"notebook_created">, Type.TLiteral<"placement_added">, Type.TLiteral<"placement_moved">, Type.TLiteral<"placement_reordered">]>;
        placementId: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly 'com.rezics.content.thread.created.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.post.created.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.post.published.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.revision.created.v1': Type.TObject<{
        placeId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"discussion">, Type.TLiteral<"review">]>;
        subjectIds: Type.TArray<Type.TString>;
        activityAt: Type.TString;
        threadPublishedAt: Type.TOptional<Type.TString>;
        question: Type.TOptional<Type.TLiteral<true>>;
        threadId: Type.TString;
        itemId: Type.TString;
        revisionId: Type.TString;
        actorId: Type.TString;
        previousSubjectIds: Type.TOptional<Type.TArray<Type.TString>>;
    }>;
    readonly 'com.rezics.content.authored-field.created.v1': Type.TObject<{
        id: Type.TString;
        subject: Type.TString;
        candidate: Type.TString;
        authorId: Type.TString;
    }>;
    readonly 'com.rezics.content.authored-field.erased.v1': Type.TObject<{
        id: Type.TString;
        subject: Type.TString;
        authorId: Type.TString;
    }>;
    readonly 'com.rezics.content.post.restored.v1': Type.TObject<{
        postId: Type.TString;
        securityRevision: Type.TString;
    }>;
    readonly 'com.rezics.content.reaction.changed.v1': Type.TObject<{
        actorId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">]>;
        targetId: Type.TString;
        previousKind: Type.TUnion<[Type.TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, Type.TNull]>;
        kind: Type.TUnion<[Type.TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, Type.TNull]>;
    }>;
    readonly "com.rezics.content.community-poll.ballot-changed.v1": Type.TObject<{
        accountId: Type.TString;
        threadId: Type.TString;
    }>;
    readonly "com.rezics.content.community-poll.closed.v1": Type.TObject<{}>;
    readonly 'com.rezics.content.author-item.projected.v1': Type.TObject<{
        authorAccountId: Type.TString;
        itemKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        itemId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    readonly 'com.rezics.content.subject.review-summary.changed.v1': Type.TObject<{
        subjectId: Type.TString;
        actorId: Type.TString;
    }>;
    readonly 'com.rezics.content.subject-thread.projected.v1': Type.TObject<{
        subjectId: Type.TString;
        threadId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
};
export type ContentEventType = keyof ReturnType<typeof CONTENT_EVENTS>;
export type ContentEventData<T extends ContentEventType> = Static<ReturnType<typeof CONTENT_EVENTS>[T]>;
