import { Type } from 'typebox';
/** Content's event catalogue as a declared value. Locator events belong on the same surface as
 * thread, media and moderation events; the composition root evaluates this once at start. */
export declare function contentDeclaredEvents(): Readonly<{
    "com.rezics.content.review-discovery.opened.v1": Type.TObject<{
        route: Type.TInteger;
        id: Type.TString;
    }>;
    "com.rezics.content.review-discovery.progress.v1": Type.TObject<{
        route: Type.TInteger;
        id: Type.TString;
        version: Type.TString;
        complete: Type.TBoolean;
    }>;
    "com.rezics.content.review-discovery.changed.v1": Type.TObject<{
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
    "com.rezics.content.realm-discovery.changed.v1": Type.TObject<{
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
    "com.rezics.content.realm-discovery.prepared.v1": Type.TObject<{
        route: Type.TInteger;
        intent: Type.TString;
        generation: Type.TString;
    }>;
    "com.rezics.content.realm-discovery.outcome.v1": Type.TObject<{
        route: Type.TInteger;
        intent: Type.TString;
        generation: Type.TString;
    }>;
    'com.rezics.content.board-thread.projected.v1': Type.TObject<{
        boardId: Type.TString;
        threadId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    'com.rezics.content.board-thread.pin.changed.v1': Type.TObject<{
        boardId: Type.TString;
        threadId: Type.TString;
        actorId: Type.TString;
        pinned: Type.TBoolean;
        pinPosition: Type.TUnion<[Type.TInteger, Type.TNull]>;
    }>;
    'com.rezics.content.media.reserved.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        actorId: Type.TString;
    }>;
    'com.rezics.content.media.uploaded.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        actorId: Type.TString;
    }>;
    'com.rezics.content.media.available.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    'com.rezics.content.media.rejected.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
        decisionId: Type.TString;
    }>;
    'com.rezics.content.media.erased.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    'com.rezics.content.media.collection-pending.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    'com.rezics.content.media.collected.v1': Type.TObject<{
        mediaId: Type.TString;
        containerId: Type.TString;
    }>;
    'com.rezics.content.media.import-requested.v1': Type.TObject<{
        mediaId: Type.TString;
    }>;
    'com.rezics.content.media.taken-down.v1': Type.TObject<{
        mediaId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.manuscript.restricted.v1': Type.TObject<{
        targetKind: Type.TLiteral<"manuscript">;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.manuscript.restored.v1': Type.TObject<{
        targetKind: Type.TLiteral<"manuscript">;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.manuscript.erasure-requested.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
    }>;
    'com.rezics.content.manuscript.erased.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
    }>;
    'com.rezics.content.moderation.appeal-created.v1': Type.TObject<{
        appealId: Type.TString;
        partyRoute: Type.TInteger;
    }>;
    'com.rezics.content.moderation.appeal-resolved.v1': Type.TObject<{
        appealId: Type.TString;
        partyRoute: Type.TInteger;
    }>;
    'com.rezics.content.moderation.publication-signal-reviewed.v1': Type.TObject<{
        boardId: Type.TString;
        signalId: Type.TString;
    }>;
    'com.rezics.content.moderation.takedown.v1': Type.TObject<{
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.moderation.restored.v1': Type.TObject<{
        targetKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        targetId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.moderation.revision-restricted.v1': Type.TObject<{
        targetKind: Type.TLiteral<"post">;
        targetId: Type.TString;
        revisionId: Type.TString;
        mode: Type.TUnion<[Type.TLiteral<"public">, Type.TLiteral<"hard">]>;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.moderation.revision-restored.v1': Type.TObject<{
        targetKind: Type.TLiteral<"post">;
        targetId: Type.TString;
        revisionId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.post.erased.v1': Type.TObject<{
        postId: Type.TString;
        securityRevision: Type.TString;
        accountErasure: Type.TOptional<Type.TLiteral<true>>;
    }>;
    'com.rezics.content.moderation.erasure.v1': Type.TObject<{
        threadId: Type.TString;
        postIds: Type.TArray<Type.TString>;
        mediaIds: Type.TArray<Type.TString>;
    }>;
    'com.rezics.content.author-erasure.requested.v1': Type.TObject<{
        operationId: Type.TString;
        threadId: Type.TString;
        authorId: Type.TString;
    }>;
    'com.rezics.content.report-locator.installed.v1': Type.TObject<{
        partition: Type.TInteger;
        epoch: Type.TInteger;
        position: Type.TString;
        expected: Type.TString;
        applied: Type.TString;
        complete: Type.TBoolean;
    }>;
    'com.rezics.content.report-locator.coverage.v1': Type.TObject<{
        partition: Type.TInteger;
    }>;
    'com.rezics.content.catalogue-report.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.report.triaged.v1': Type.TObject<{
        reportId: Type.TString;
        revision: Type.TInteger;
    }>;
    'com.rezics.content.report-assignment.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.report.resolved.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.report.withdrawn.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.report.created.v1': Type.TObject<{
        reportId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">, Type.TLiteral<"realm">, Type.TLiteral<"account">, Type.TLiteral<"manuscript">]>;
        targetId: Type.TString;
        revisionId: Type.TOptional<Type.TString>;
    }>;
    'com.rezics.content.report-target.projected.v1': Type.TObject<{
        reportId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"board">, Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">, Type.TLiteral<"realm">, Type.TLiteral<"account">, Type.TLiteral<"manuscript">]>;
        targetId: Type.TString;
    }>;
    'com.rezics.content.source_fence.taken_down.v1': Type.TObject<{
        route: Type.TInteger;
        source: Type.TString;
        external_id: Type.TString;
        field_group: Type.TUnion<[Type.TLiteral<"facts">, Type.TLiteral<"summary">, Type.TLiteral<"cover">]>;
        securityRevision: Type.TString;
        takenDownAt: Type.TOptional<Type.TString>;
        takedownId: Type.TOptional<Type.TString>;
    }>;
    'com.rezics.content.conversation-activity.projected.v1': Type.TObject<{
        postIds: Type.TArray<Type.TString>;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    'com.rezics.content.board.watch.changed.v1': Type.TObject<{
        accountId: Type.TString;
        boardId: Type.TString;
        watching: Type.TBoolean;
        revision: Type.TInteger;
    }>;
    'com.rezics.content.watch.removed.v1': Type.TObject<{
        accountId: Type.TString;
        kind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"publication">]>;
        watchId: Type.TString;
    }>;
    'com.rezics.content.thread.reading-position.changed.v1': Type.TObject<{}>;
    'com.rezics.content.thread.read-frontier.changed.v1': Type.TObject<{}>;
    'com.rezics.content.discussion-list.changed.v1': Type.TObject<{}>;
    'com.rezics.content.favorite.changed.v1': Type.TObject<{}>;
    'com.rezics.content.own-drafts.repaired.v1': Type.TObject<{}>;
    'com.rezics.content.hosted-catalogue.locator-repaired.v1': Type.TObject<{}>;
    'com.rezics.content.board.slow-mode.changed.v1': Type.TObject<{
        boardId: Type.TString;
        intervalSeconds: Type.TInteger;
    }>;
    'com.rezics.content.feed.indexed.v1': Type.TObject<{}>;
    'com.rezics.content.feed.delivered.v1': Type.TObject<{}>;
    'com.rezics.content.feed.erased.v1': Type.TObject<{}>;
    'com.rezics.content.feed.expired.v1': Type.TObject<{}>;
    'com.rezics.content.edition.creator-indexed.v1': Type.TObject<{
        editionId: Type.TString;
        creatorAccountId: Type.TString;
    }>;
    'com.rezics.content.edition.created.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    'com.rezics.content.edition.published.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    'com.rezics.content.edition.unpublished.v1': Type.TObject<{
        editionId: Type.TString;
        editionRevision: Type.TString;
    }>;
    'com.rezics.content.knowledge.lifecycle.changed.v1': Type.TObject<{
        documentId: Type.TString;
        notebookId: Type.TString;
        generation: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"trash">, Type.TLiteral<"restore">]>;
    }>;
    'com.rezics.content.knowledge.publication.changed.v1': Type.TObject<{
        action: Type.TUnion<[Type.TLiteral<"selected">, Type.TLiteral<"withdrawn">]>;
        documentId: Type.TString;
        publicationId: Type.TString;
        revisionId: Type.TString;
        subjectId: Type.TString;
    }>;
    'com.rezics.content.conversation.changed.v1': Type.TObject<{}>;
    'com.rezics.content.benchmark.changed.v1': Type.TObject<{}>;
    'com.rezics.content.knowledge.notebook.created.v1': Type.TObject<{
        notebookId: Type.TString;
        subjectId: Type.TString;
        structureRevisionId: Type.TString;
    }>;
    'com.rezics.content.knowledge.notebook.renamed.v1': Type.TObject<{
        notebookId: Type.TString;
        metadataRevisionId: Type.TString;
    }>;
    'com.rezics.content.knowledge.collaborator.changed.v1': Type.TObject<{
        notebookId: Type.TString;
    }>;
    'com.rezics.content.knowledge.document.created.v1': Type.TObject<{
        notebookId: Type.TString;
        documentId: Type.TString;
        placementId: Type.TString;
        revisionId: Type.TString;
        structureRevisionId: Type.TString;
    }>;
    'com.rezics.content.knowledge.document.revised.v1': Type.TObject<{
        documentId: Type.TString;
        previousRevisionId: Type.TString;
        revisionId: Type.TString;
    }>;
    'com.rezics.content.knowledge.structure.changed.v1': Type.TObject<{
        notebookId: Type.TString;
        structureRevisionId: Type.TString;
        revisionNumber: Type.TString;
        action: Type.TUnion<[Type.TLiteral<"notebook_created">, Type.TLiteral<"placement_added">, Type.TLiteral<"placement_moved">, Type.TLiteral<"placement_reordered">]>;
        placementId: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    'com.rezics.content.thread.created.v1': Type.TObject<{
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
    'com.rezics.content.post.created.v1': Type.TObject<{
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
    'com.rezics.content.post.published.v1': Type.TObject<{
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
    'com.rezics.content.revision.created.v1': Type.TObject<{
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
    'com.rezics.content.authored-field.created.v1': Type.TObject<{
        id: Type.TString;
        subject: Type.TString;
        candidate: Type.TString;
        authorId: Type.TString;
    }>;
    'com.rezics.content.authored-field.erased.v1': Type.TObject<{
        id: Type.TString;
        subject: Type.TString;
        authorId: Type.TString;
    }>;
    'com.rezics.content.post.restored.v1': Type.TObject<{
        postId: Type.TString;
        securityRevision: Type.TString;
    }>;
    'com.rezics.content.reaction.changed.v1': Type.TObject<{
        actorId: Type.TString;
        targetKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">, Type.TLiteral<"subject">]>;
        targetId: Type.TString;
        previousKind: Type.TUnion<[Type.TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, Type.TNull]>;
        kind: Type.TUnion<[Type.TEnum<["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"]>, Type.TNull]>;
    }>;
    "com.rezics.content.community-poll.ballot-changed.v1": Type.TObject<{
        accountId: Type.TString;
        threadId: Type.TString;
    }>;
    "com.rezics.content.community-poll.closed.v1": Type.TObject<{}>;
    'com.rezics.content.author-item.projected.v1': Type.TObject<{
        authorAccountId: Type.TString;
        itemKind: Type.TUnion<[Type.TLiteral<"thread">, Type.TLiteral<"post">]>;
        itemId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    'com.rezics.content.subject.review-summary.changed.v1': Type.TObject<{
        subjectId: Type.TString;
        actorId: Type.TString;
    }>;
    'com.rezics.content.subject-thread.projected.v1': Type.TObject<{
        subjectId: Type.TString;
        threadId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    'com.rezics.content.manuscript.changed.v1': Type.TObject<{
        catalogueId: Type.TString;
        documentId: Type.TString;
        revisionId: Type.TString;
    }>;
    'com.rezics.content.manuscript.visibility.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
        visibility: Type.TUnion<[Type.TLiteral<"draft">, Type.TLiteral<"published">]>;
    }>;
    'com.rezics.content.hosted-catalogue-subject.projected.v1': Type.TObject<{
        subjectId: Type.TString;
        catalogueId: Type.TString;
        sourceEpoch: Type.TInteger;
        sourcePosition: Type.TString;
    }>;
    'com.rezics.content.hosted-catalogue.create.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
    }>;
    'com.rezics.content.hosted-catalogue.revise.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
    }>;
    'com.rezics.content.hosted-catalogue.publish.v1': Type.TObject<{
        catalogueId: Type.TString;
        revisionId: Type.TString;
    }>;
    'com.rezics.content.hosted-catalogue.preparation.changed.v1': Type.TObject<{
        catalogueId: Type.TString;
        stageId: Type.TString;
    }>;
    'com.rezics.content.hosted-catalogue.activation.changed.v1': Type.TObject<{
        catalogueId: Type.TString;
        stageId: Type.TString;
    }>;
    'com.rezics.content.hosted-catalogue.publication.activated.v1': Type.TObject<{
        catalogueId: Type.TString;
        stageId: Type.TString;
    }>;
    'com.rezics.content.report-reporter.projected.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.report-reporter.erased.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.report.evidence-erased.v1': Type.TObject<{
        reportId: Type.TString;
    }>;
    'com.rezics.content.revision-disclosure.issued.v1': Type.TObject<{
        disclosureId: Type.TString;
        catalogueId: Type.TString;
    }>;
    'com.rezics.content.revision-disclosure.revoked.v1': Type.TObject<{
        disclosureId: Type.TString;
        catalogueId: Type.TString;
    }>;
    'com.rezics.content.thread.reply-lock.changed.v1': Type.TObject<{}>;
    'com.rezics.content.thread.accepted-answer.changed.v1': Type.TObject<{}>;
}>;
