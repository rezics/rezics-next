import { type StoredReviewCitations } from './review-citations.ts';
import { type RealmSubjectReadContext } from './realm-subject-disclosure-work.ts';
import type { Pool } from 'pg';
import type { AuthoritativeTime, CommandAttempt } from '../command/command.ts';
import type { AccessContext } from '../request/access.ts';
import type { ContentEditionSource } from './edition-model.ts';
import type { RevisionDisclosureReaderGate, RevisionDisclosureTarget } from './revision-disclosure-model.ts';
import type { ProtectedWorkSourceGuard } from './protected-work-release-source.ts';
import type { DurableOperationAnchor, InitiatorRestorer } from '../access/content-adapter.ts';
import { type Partition } from '../partition/partition.ts';
import type { Access, AccessClient, Actor, ReadDecisions, Resource as AccessResource } from '../request/access.ts';
import { type ContentPostBenefit } from '../access/authenticated-benefit.ts';
import { type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Anchored, AnchoredPosition, BoardId, BoardRecord as BoardView, ErasedPlaceholder, ItemView as StoredItemView, Page, PostId, ReadContext, RevisionId, RevisionView as StoredRevisionView, ThreadId, ThreadView as StoredThreadView, Visibility } from './model.ts';
import { REACTION_KINDS } from './events.ts';
import { type NativePostRevisionPage } from './history-page.ts';
import type { ReactionFamily } from './reaction-resource.ts';
import readBoardBatch from './read-board-batch.sql.d.ts';
declare const subjectReactionKinds: readonly ["upvote", "downvote", "like", "love", "laugh", "insightful", "sad"];
export type RealmDisclosureScope = {
    realmId?: string | null;
    realmResource?: AccessResource;
    realmEvidence?: unknown;
    realmEvidencePrepared?: boolean;
    associationCheck?: Promise<boolean>;
    accessCheck?: Promise<boolean>;
};
/** The prepared statements belong to the connection. Document references belong to one request. */
export declare function withReadingPagePlans<T>(pool: Pool, run: () => Promise<T>): Promise<T>;
/** Server-owned work between initial and final disclosure, without changing the published reader port. */
export declare function withThreadReadAdmission<T>(beforeFinal: () => Promise<void>, read: () => Promise<T>): Promise<T>;
/** Share one containing-Realm proof across the thread and post checks in a disclosure. */
export declare function currentRealmDisclosureScope(): RealmDisclosureScope | undefined;
/** One exact command replay. GET reads stay outside this scope, so owner roles
 * and the public floor still cannot authorize erased metadata. */
export declare function withReplayedRevision<T>(revisionId: string, read: () => Promise<T>): Promise<T>;
export type ViewerReactionKind = (typeof REACTION_KINDS)[number];
/** Erased slots retain identity without disclosing bytes or a digest of erased text. */
type AvailablePayload = Readonly<{
    translations?: import('./post-languages.ts').PostLanguages;
    translation?: import('./post-languages.ts').PostTranslation;
    availability: 'available';
    body: NonNullable<StoredItemView['body']>;
    sha256: string;
}>;
type ErasedPayload = Readonly<{
    availability: 'erased';
    removed: true;
    body: null;
    sha256: null;
    restorableUntil?: string;
}>;
type ContentPayload = AvailablePayload | ErasedPayload;
type WithheldPayload = Readonly<{
    availability: 'withheld';
    removed: true;
    body: null;
    sha256: null;
    decisionId?: string;
}>;
type ItemFields = Omit<StoredItemView, 'availability' | 'body' | 'sha256'>;
export type ItemView = ItemFields & ContentPayload;
export type WithheldPostEntry = ItemFields & WithheldPayload;
export type RevisionView = Omit<StoredRevisionView, 'availability' | 'body' | 'sha256'> & ContentPayload;
export type PostEntry = ItemView | (ErasedPlaceholder & {
    readonly restorableUntil?: string;
}) | WithheldPostEntry;
export type ThreadView = Omit<StoredThreadView, 'firstPost'> & Readonly<{
    firstPost: PostEntry;
}>;
/** Timing seam for composed tests. It runs after a read's initial Board and Access checks and before its final
 * disclosure; it never changes what the read returns. Production leaves it absent. */
export type DisclosureBarrier = (target: Readonly<{
    threadId: string;
    postId?: string;
}>) => Promise<void>;
/** Timing-only observation after page enrichment, with all source connections released. */
export type PageDisclosureBarrier = (target: Readonly<{
    boardId: string;
    threadId?: string;
}>) => Promise<void>;
export type ContentReadDependencies = Readonly<{
    pool: Pool;
    access: Access;
    tokens: KeyRing;
    clock: () => Date;
    disclosureBarrier?: DisclosureBarrier;
    pageDisclosureBarrier?: PageDisclosureBarrier;
    /** Real wall time for realm read deadlines; absent callers keep the composition clock. */
    deadlineNow?: () => number;
}>;
/** Retain the initial source and prepared native authority across foreign work.
 * The optional qualifier evaluates already-prepared native checks in the same
 * source snapshot; it must not prepare authority or open a foreign checkout.
 */
export type RetainContentRead<T> = (current: (qualify?: (client: AccessClient) => Promise<void>) => Promise<Anchored<T | null>>) => void;
/** A chapter consumes one exact body and closes the same Post observation
 * after checking its canonical bytes. The close never selects another body. */
type ExactBodyRead = Readonly<{
    expectedSha256: string;
    close: RetainContentRead<NativePostMetadata>;
}>;
export type NativeDraftMetadata = Readonly<{
    id: string;
    threadId: string;
    firstPostId: string;
    revisionId: string;
    authorId: string;
    kind: 'discussion' | 'review';
    documentKind: 'opening' | 'reply';
    title: string | null;
    savedAt: string;
    licence: string;
    subjectIds: readonly string[];
    mediaIds: readonly string[];
    board: {
        id: string;
        title: string | null;
        realmId: string | null;
    };
}>;
/** Exact Post identity under ordinary current disclosure, with no revision body selected.
 * The bounded opening-Post title shares this retained Thread observation; replies
 * never inherit the conversation title. This is internal metadata, not a Post DTO. */
export type NativePostMetadata = Readonly<{
    id: string;
    threadId: string;
    revisionId: string;
    authorId: string;
    createdAt: string;
    isReply: boolean;
    licence: string;
    sha256: string;
    visibility: Visibility;
    kind: 'discussion' | 'review';
    documentKind: 'opening' | 'reply';
    title: string | null;
    subjectIds: readonly string[];
}>;
export type NativeThreadSearchMetadata = Readonly<{
    title: string | null;
    kind: ThreadView['kind'];
    authorId: string;
    boardId: string;
    openingId: string;
    openingAuthorId: string;
    openingRevisionId: string | null;
}>;
export type { Actor };
type Kind = 'board' | 'thread' | 'post' | 'revision';
type Row = {
    kind: Kind;
    id: string;
    thread_id: string | null;
    board_id: string | null;
    parent_id: string | null;
    author_id: string | null;
    head_id: string | null;
    first_post_id: string | null;
    thread_kind: 'discussion' | 'review' | null;
    board_purpose: 'discussion' | 'reviews' | null;
    pin_revision?: (typeof readBoardBatch)['~reylo']['element']['pin_revision'];
    vote_citation: StoredReviewCitations;
    translations?: AvailablePayload['translations'] | null;
    translation_body?: Buffer | null;
    review_tag_ids?: string[];
    platform_review_tag_ids?: string[];
    title: string | null;
    visibility: Visibility;
    security_revision: string;
    availability: 'available' | 'erased';
    created_at: Date;
    revised_at: Date | null;
    licence: string;
    subject_ids: string[];
    media_ids: string[];
    body: Buffer | null;
    sha256: Buffer | null;
    realm_id: string | null;
    publication_place_id?: string | null;
    question?: boolean | null;
    published_at?: string | null;
    deleted_at: Date | null;
    restorable: boolean;
    decision_id: string | null;
    revision_restriction: 'public' | 'hard' | null;
    revision_restriction_decision_id: string | null;
    matches?: boolean | null;
};
type Key = {
    at: string;
    id: string;
};
export declare function ownReviewSelection(post: PostEntry): {
    author: string[];
    automatic: string[];
} | undefined;
export declare function publishedReviewTags(thread: ThreadView): ReadonlySet<string> | undefined;
type ThreadPostSelectionWitness = Readonly<{
    interval: string;
    fullOpening: boolean;
}>;
export declare function contentSourceWitness(value: PostEntry | ThreadView): string | undefined;
export declare function threadPostSelectionWitness(page: Page<PostEntry>): ThreadPostSelectionWitness | undefined;
export declare class InvalidThreadPostCursorError extends TypeError {
    constructor();
}
export declare class ContentNotFoundError extends Error {
    constructor();
}
/** All pool preparation happens outside this boundary. Uncertain native reads
 * discard their connection instead of queueing cleanup behind expired I/O. */
export declare function snapshot<T>(dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>, id: string, context: Pick<RealmSubjectReadContext, 'deadline' | 'work'>, work: (client: AccessClient) => Promise<T>): Promise<Anchored<T>>;
type BoardDisclosureFinal = Readonly<{
    boardAnchor: AnchoredPosition;
    parentAllowed: boolean;
}>;
type BoardDisclosureHint = Readonly<{
    boardId: BoardId;
    board: BoardView;
    decisions?: ReadDecisions;
    query?: string;
    expectedRevisions?: ReadonlyMap<string, string>;
    onFinal?: (final: BoardDisclosureFinal) => void;
}>;
export declare function withBoardDisclosure<T>(boardId: BoardId, board: BoardView, work: () => Promise<T>, decisions?: ReadDecisions, options?: Pick<BoardDisclosureHint, 'query' | 'expectedRevisions' | 'onFinal'>): Promise<T>;
/** Locate exact Posts by their native routes. A parent alone never discloses a Post. */
export declare function readPostThreadIds(dependencies: Pick<ContentReadDependencies, 'pool'>, ids: readonly string[], deadline: number): Promise<ReadonlyMap<string, string>>;
export declare function prepareBoardPageDecisions(dependencies: ContentReadDependencies, context: ReadContext, includeReportInspection?: boolean, time?: AuthoritativeTime): Promise<ReadDecisions>;
type ProtectedWorkOpening = Readonly<{
    kind: 'protected-work';
    actor: Extract<Actor, {
        kind: 'account';
    }>;
    source: ProtectedWorkSourceGuard;
}>;
type ScopedOpening = RevisionDisclosureReaderGate | ProtectedWorkOpening;
/** @internal Shared post-read resources: every domain operand uses the evaluator's principal. */
export declare function readResource(row: Row, evidence: object, tombstone?: boolean, placeholder?: boolean, withheldReference?: boolean, opening?: ScopedOpening, revisionPubliclyWithheld?: boolean, postBenefit?: ContentPostBenefit): AccessResource;
export declare function readBoard(dependencies: ContentReadDependencies, boardId: BoardId, context: ReadContext): Promise<Anchored<import('./model.ts').BoardView | null>>;
export declare function readBoardPageCandidateSnapshot<T>(dependencies: ContentReadDependencies, boardId: BoardId, context: ReadContext, decisions: ReadDecisions, candidatePage: (client: AccessClient, partition: Partition, pinRevision: string) => Promise<T>, snapshotClient?: AccessClient): Promise<Readonly<{
    board: BoardView;
    anchor: Anchored<BoardView>;
    candidate: T;
}> | null>;
type SelectionRound = Readonly<{
    survivors: readonly string[];
    revisions: ReadonlyMap<string, string>;
    anchors: readonly AnchoredPosition[];
}>;
export declare function selectBoardThreadCandidates(dependencies: ContentReadDependencies, boardId: BoardId, threadIds: readonly string[], context: ReadContext, decisions: ReadDecisions, query?: string, questionsOnly?: 'yes'): Promise<SelectionRound>;
export declare function discloseBoardPageThreads(dependencies: ContentReadDependencies, boardId: BoardId, inputBaseline: BoardView, inputThreadIds: readonly string[], inputExpectedRevisions: ReadonlyMap<string, string>, inputContext: ReadContext, decisions: ReadDecisions, query?: string, inputSubjectScope?: {
    subjectId: string;
    placeId: string;
}, snapshotClient?: AccessClient): Promise<Readonly<{
    items: readonly Anchored<ThreadView | null>[];
    boardAnchor: AnchoredPosition;
    parentAllowed: boolean;
}>>;
export declare function readReplyClosures(deps: Pick<ContentReadDependencies, 'pool'>, ids: readonly string[], deadline: number): Promise<{
    closed: Set<string>;
    anchors: {
        partition: Partition;
        epoch: number;
        position: bigint;
    }[];
}>;
export type BoardPageActionEvidence = Readonly<{
    createThread: boolean;
    threads: ReadonlyMap<string, Readonly<{
        reply: boolean;
        react: boolean;
        locked?: boolean;
    }>>;
    anchors: readonly AnchoredPosition[];
}>;
type BoardActionSelection = Readonly<{
    board: BoardView;
    threadIds: readonly string[];
}>;
/** The ordinary Board opening projects creation and action advice in one snapshot. */
export declare function readBoardPageActionEvidence(dependencies: ContentReadDependencies, boardId: BoardId, baseline: BoardView, threadIds: readonly string[], context: ReadContext): Promise<BoardPageActionEvidence>;
/** Realm Home's bounded twenty Boards and three disclosed threads per Board. */
export declare function readRealmRecentActionEvidence(dependencies: ContentReadDependencies, selections: readonly BoardActionSelection[], context: ReadContext): Promise<BoardPageActionEvidence['threads']>;
export type CurrentCitationQuestion = {
    id: string;
    label: string;
    revision: number;
    realmId?: string;
    scale: {
        min: number;
        max: number;
        displayStep: number;
    };
};
export declare function readCitationQuestions(post: PostEntry): CurrentCitationQuestion[];
/** The public context projector may distinguish a missing citation from one
 * removed by native question disclosure without exposing a private question. */
export declare function readCitationDisclosure(value: PostEntry | ThreadView): 'absent' | 'visible' | 'withheld';
/** One partition seek for the account viewer's slots. Anonymous responses omit the field. */
export declare function withViewerReactions<T extends {
    readonly id: string;
}>(dependencies: Pick<ContentReadDependencies, 'pool'>, actor: Actor, targets: readonly T[], family: ReactionFamily | ((target: T) => ReactionFamily), deadline: number): Promise<readonly (T & {
    viewerReaction?: ViewerReactionKind | null;
})[]>;
export type ReactionCountFreshness = Readonly<{
    epoch: number;
    position: string;
}>;
type ReactionCountMap = Partial<Record<ViewerReactionKind, number>>;
export type SubjectReactionKind = (typeof subjectReactionKinds)[number];
export type SubjectReactionCount = Readonly<{
    kind: SubjectReactionKind;
    count: number;
}>;
export type SubjectReactionCounts = readonly SubjectReactionCount[];
type Counted<T> = T extends ErasedPlaceholder & {
    readonly revisionId?: never;
} ? T : T & {
    readonly reactions: ReactionCountMap;
};
type ReactionCountProjection<T extends {
    readonly id: string;
}> = Readonly<{
    items: readonly Counted<T>[];
    reactionsAsOf: ReactionCountFreshness | null;
    /** Targets with at least one installed aggregate row and its oldest row watermark.
     * An absent target row does not prove a zero count and remains unavailable. */
    targetFreshness: readonly Readonly<{
        id: string;
        source: ReactionCountFreshness;
    }>[];
}>;
/** One page of keyed aggregate lookups. Zero kinds are omitted.
 * The freshness is the oldest source watermark among the count rows actually read. */
export declare function withReactionCounts<T extends {
    readonly id: string;
}>(dependencies: ContentReadDependencies, targets: readonly T[], deadline: number): Promise<{
    readonly items: readonly Counted<T>[];
    readonly reactionsAsOf: ReactionCountFreshness | null;
}>;
/** The native page projection exposes each target's aggregate watermark without
 * treating a missing aggregate row as an exact zero. Existing feed callers keep their established return shape. */
export declare function withReactionCountsAndCoverage<T extends {
    readonly id: string;
}>(dependencies: ContentReadDependencies, targets: readonly T[], deadline: number): Promise<ReactionCountProjection<T>>;
/** Keep the final disclosed source and the reaction fields read before that last check. */
export declare function retainCurrentReactions<T extends object, E extends object>(current: T, enriched: E): T & E;
/** Read at most five relayed subject totals per id with one statement for the page. */
export declare function readSubjectReactionCounts(dependencies: Pick<ContentReadDependencies, 'pool'>, subjectIds: readonly string[], deadline?: number): Promise<Map<string, SubjectReactionCounts>>;
export declare function readThread(dependencies: ContentReadDependencies, threadId: ThreadId, context: ReadContext & {
    authorRealmId?: string;
}, retain?: RetainContentRead<ThreadView>): Promise<Anchored<ThreadView | null>>;
/** Retain the same Thread, Board and opening disclosure for Search without projecting document bytes. */
export declare function readThreadSearchMetadata(dependencies: ContentReadDependencies, threadId: ThreadId, context: ReadContext & {
    authorRealmId?: string;
}, retain?: RetainContentRead<NativeThreadSearchMetadata>): Promise<Anchored<NativeThreadSearchMetadata | null>>;
/** Apply the exact Thread and opening checks without reading the document or resolving citations. */
export declare function readThreadOpeningMetadata(dependencies: ContentReadDependencies, threadId: ThreadId, context: ReadContext, retain?: RetainContentRead<NativePostMetadata>): Promise<NativePostMetadata | null>;
/** Retain the current published opening under ordinary viewer disclosure and its exact Realm. */
export declare function readPublishedThreadOpeningMetadata(dependencies: ContentReadDependencies, threadId: ThreadId, context: ReadContext & {
    authorRealmId: string;
}, retain: RetainContentRead<NativePostMetadata>): Promise<Anchored<NativePostMetadata | null>>;
/** Subject listings use the same final thread, post, board and Access checks as exact thread reads, then
 * confirm the current subject reference and board's current Global/Realm placement in that snapshot. */
export declare function readSubjectThread(dependencies: ContentReadDependencies, threadId: ThreadId, subjectId: string, placeId: string, context: ReadContext): Promise<Anchored<ThreadView | null>>;
/** The same current Subject/place constraints as a point read, with native Board,
 * opening-post and Access evaluation batched across the selected thread keys. */
export declare function readSubjectThreads(dependencies: ContentReadDependencies, threadIds: readonly ThreadId[], subjectId: string, placeId: string, context: ReadContext): Promise<readonly Anchored<ThreadView | null>[]>;
/** For a bounded total, read the candidate range and ordinary Content disclosure from a single physical cut. */
export declare function withSubjectThreadPopulation<T>(dependencies: ContentReadDependencies, context: ReadContext, subjectId: string, placeId: string, read: (client: AccessClient, disclose: (ids: readonly ThreadId[]) => Promise<readonly Anchored<ThreadView | null>[]>, time: AuthoritativeTime) => Promise<T>): Promise<T>;
/** Internal exact-opening evidence. This shares the ordinary native resources,
 * board observation, ancestry, account fences and Access evaluator. It loads no
 * document bytes and cannot enumerate candidates or establish census coverage.
 */
export declare function prepareRealmSubjectThreadDisclosure(dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>, candidate: Readonly<{
    threadId: string;
    openingPostId: string;
    subjectId: string;
}>, realmId: string, context: RealmSubjectReadContext): Promise<Readonly<{
    state: 'positive' | 'absent' | 'withheld';
    signature: string | null;
    anchors: readonly AnchoredPosition[];
    final(): Promise<Readonly<{
        signature: string;
        anchors: readonly AnchoredPosition[];
    }> | null>;
}>>;
/** Send-time disclosure uses the ordinary read resources and current account standing,
 * without constructing a bearer principal. Release every observation before Access checks. */
export declare function postReadableByAccount(dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>, accountId: string, threadId: string, postId: string, context: Pick<ReadContext, 'deadline'>): Promise<boolean>;
/** Native body disclosure for one internally selected Book occurrence. The
 * Book supplies its typed membership and Content rechecks issued consent,
 * source incarnation, container Access, Board and Realm on the exact read. */
export declare function readBookScopedPost(dependencies: ContentReadDependencies, catalogueId: string, target: RevisionDisclosureTarget, gate: RevisionDisclosureReaderGate, context: ReadContext): Promise<Anchored<PostEntry | null>>;
/** Metadata-only variant of the same Book-scoped source authority. */
export declare function readBookScopedPostMetadata(dependencies: ContentReadDependencies, catalogueId: string, target: RevisionDisclosureTarget, gate: RevisionDisclosureReaderGate, context: ReadContext, retain?: RetainContentRead<NativePostMetadata>): Promise<Anchored<NativePostMetadata | null>>;
/** Exact private opening, after the Work reader admits placement and buyer.
 * The source guard is checked in the same snapshot as the bytes. Board,
 * Realm and resource Access still run through the ordinary disclosure path. */
export declare function readProtectedWorkOpening(dependencies: ContentReadDependencies, source: ProtectedWorkSourceGuard, context: ReadContext & {
    actor: ProtectedWorkOpening['actor'];
}): Promise<PostEntry | null>;
export declare function readPost(dependencies: ContentReadDependencies, threadId: ThreadId, postId: PostId, context: ReadContext, revisionId?: RevisionId, retain?: RetainContentRead<PostEntry> | ExactBodyRead): Promise<Anchored<PostEntry | null>>;
/** Private inventory projection of ordinary source disclosure. This path never
 * requests revision bytes; account ownership does not replace container Access.
 */
export declare function readOwnDraftMetadata(dependencies: ContentReadDependencies, threadId: string, postId: string, context: ReadContext, retain?: RetainContentRead<NativeDraftMetadata>): Promise<Anchored<NativeDraftMetadata | null>>;
/** Exact Post metadata follows the same native chain and current Access checks as
 * ordinary reads, while keeping canonical revision bytes out of the selected row. */
export declare function readPostMetadata(dependencies: ContentReadDependencies, threadId: ThreadId, postId: PostId, context: ReadContext, revisionId?: RevisionId, retain?: RetainContentRead<NativePostMetadata>, subjectScope?: {
    subjectId: string;
    placeId: string;
}): Promise<Anchored<NativePostMetadata | null>>;
/** Current metadata under the same ancestry rules as the thread's reply list. */
export declare function readThreadReplyMetadata(dependencies: ContentReadDependencies, threadId: ThreadId, postId: PostId, context: ReadContext, retain?: RetainContentRead<NativePostMetadata>): Promise<Anchored<NativePostMetadata | null>>;
/** Retain the exact discussion and the candidate's complete read chain for one answer decision. */
export declare function prepareDiscussionAnswerChange(dependencies: Pick<ContentReadDependencies, 'pool' | 'access'>, actor: Extract<Actor, {
    kind: 'account';
}>, placeId: string, threadId: string, answer: Readonly<{
    postId: string;
    revisionId: string;
}> | null, deadline: number, attempt?: CommandAttempt): Promise<{
    readCurrent(client: AccessClient, time?: AuthoritativeTime): Promise<boolean>;
    mayChange(client: AccessClient, time?: AuthoritativeTime): Promise<boolean>;
    replyCheck: ((client: AccessClient, time?: AuthoritativeTime) => Promise<boolean>) | null;
}>;
export declare function encodeThreadPostsCursor(dependencies: Pick<ContentReadDependencies, 'tokens' | 'clock'>, binding: ListCursorBinding, epoch: number, key: Key): Promise<string>;
export declare function threadPostsCursorBinding(threadId: string, actor: Actor, sort?: 'new'): ListCursorBinding;
/**
 * The action reader holds its own snapshot and supplies only requested IDs and
 * revisions. Reopen every current path there. Off-page ancestors, changes and
 * incomplete sets retain the ordinary resource owner's independent traversal.
 */
export declare function discussionActionWindow(client: AccessClient, threadId: string, entries: readonly {
    id: string;
    sourceRevisionId?: string;
}[]): Promise<{
    id: string;
    publication_place_id: string;
    thread_id: string;
    thread_visibility: Visibility;
    state: null;
    subject_id: null;
    creator_id: null;
    posts: {
        id: string;
        public: boolean;
        selected: boolean;
    }[];
}[] | undefined>;
type PostPageEnrichment = (entries: readonly PostEntry[]) => Promise<void>;
/** The enclosing reading page and its exact raw interval can use one
 * authorized root. Only a closure bound to this actor, thread and cursor
 * can reopen the selected Posts and finish that root after enrichment. */
export declare function prepareThreadPostPage(dependencies: ContentReadDependencies, threadId: string, context: ReadContext, cursor: string | undefined, limit: number, sort?: 'new'): Promise<{
    value: ThreadView;
    anchor: Readonly<{
        partition: Partition;
        epoch: number;
        position: bigint;
    }>;
    posts: (beforeFinal?: PostPageEnrichment) => Promise<Readonly<{
        entries: readonly PostEntry[];
        nextCursor: string | null;
        anchor: AnchoredPosition;
    }>>;
}>;
/** `beforeFinal` receives the disclosed entries and runs once, before the thread's final disclosure. */
export declare function listThreadPosts(dependencies: ContentReadDependencies, threadId: ThreadId, context: ReadContext, cursor?: string, limit?: number, beforeFinal?: (entries: readonly PostEntry[]) => Promise<void>): Promise<Page<PostEntry>>;
export declare function listPostRevisions(dependencies: ContentReadDependencies, threadId: ThreadId, postId: PostId, context: ReadContext, cursor?: string, limit?: number, { limitBodyBytes }?: {
    limitBodyBytes?: boolean | undefined;
}): Promise<NativePostRevisionPage>;
export declare function discloseThreads(dependencies: ContentReadDependencies, threadIds: readonly ThreadId[], context: ReadContext): Promise<readonly Anchored<ThreadView | null>[]>;
/** Exact native rules reader. It shares the ordinary row, ancestry and Access
 * formula; the immutable requested revision never becomes the current head. */
export type ExactPublishedRulesAuthoringObservation = Readonly<{
    state: 'available';
    rules: import('./community-presentation-rules.ts').PresentedRules;
    title: string | null;
    authorId: string;
    threadId: string;
    boardId: string;
    boardTitle: string | null;
    mediaIds: readonly string[];
    currentRevision: boolean;
    revisionAction: 'allowed' | 'denied' | 'unavailable';
}> | Readonly<{
    state: 'erased' | 'concealed';
}>;
export declare function readExactPublishedRules(dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>, references: readonly (import('./community-presentation-rules.ts').RulesReference & {
    realmId: string;
})[], context: ReadContext): Promise<ReadonlyMap<string, import('./community-presentation-rules.ts').PresentedRules>>;
/** Authoring adds only current native header and body state to the existing exact reader.
 * Erasure is disclosed only when the same native post/thread read authority admits it. */
export declare function readExactPublishedRulesForAuthoring(dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>, references: readonly (import('./community-presentation-rules.ts').RulesReference & {
    realmId: string;
})[], context: ReadContext): Promise<ReadonlyMap<string, ExactPublishedRulesAuthoringObservation>>;
export type NoticePostReference = Readonly<{
    threadId: string;
    postId: string | null;
}>;
export type NoticePostContext = Readonly<{
    threadId: string;
    postId: string | null;
    boardId: string;
    threadTitle: string | null;
    boardTitle: string | null;
}>;
/** Current header-only disclosure for one bounded Inbox candidate page.
 * Target keys are processed by native partition. Bodies and revisions are not read. */
export declare function readNoticePostContexts(dependencies: ContentReadDependencies, references: readonly NoticePostReference[], context: ReadContext): Promise<ReadonlyMap<string, NoticePostContext>>;
/** A readable opening and a readable saved post are independent. A missing post
 * witness permits restart only when the opening itself survives both rounds. */
export declare function readThreadPositionTargets(dependencies: ContentReadDependencies, positions: readonly {
    threadId: string;
    postId: string;
}[], context: ReadContext): Promise<{
    item: {
        threadId: string;
        title: string | null;
        kind: "discussion" | "review";
        position: {
            state: 'saved';
            postId: string;
        } | {
            postId?: never;
            state: 'restart';
        };
    };
    anchor: {
        partition: Partition;
        epoch: number;
        position: bigint;
    };
}[]>;
export type NoticeBoardContext = Readonly<{
    boardId: string;
    boardTitle: string | null;
}>;
/** Current header-only disclosure for report outcomes that target a board. */
export declare function readNoticeBoardContexts(dependencies: ContentReadDependencies, boardIds: readonly string[], context: ReadContext): Promise<ReadonlyMap<string, NoticeBoardContext>>;
/** Exact native board records for a containing page that owns presentation.
 * This uses the ordinary batch disclosure round and retains its private source
 * rows, not equality of public JSON. No connection survives either round.
 */
export declare function observeBoardRecords(dependencies: ContentReadDependencies, inputBoardIds: readonly string[], inputContext: ReadContext): Promise<Readonly<{
    records: readonly Anchored<import('./model.ts').BoardRecord | null>[];
    current: () => Promise<boolean>;
}>>;
export declare function readBoards(dependencies: ContentReadDependencies, inputBoardIds: readonly string[], inputContext: ReadContext): Promise<readonly Anchored<import('./model.ts').BoardView | null>[]>;
/** Edition publication enrolls just the selected source post. Ancestors keep their
 * ordinary read formula; this port cannot authorize an ordinary post route. */
export declare function prepareEditionSource(dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>, source: ContentEditionSource, context: ReadContext, time: AuthoritativeTime, accessContext: AccessContext, ordinarySource: boolean): Promise<Readonly<{
    check(client: AccessClient): Promise<boolean>;
    final(): Promise<boolean>;
}> | null>;
/** Native publisher checks restore separately for every action and exact resource.
 * This never creates a workflow ReadContext or supplies a buyer identity. */
export declare function prepareEditionPublisherSource(dependencies: Pick<ContentReadDependencies, 'pool' | 'access' | 'clock'>, source: ContentEditionSource, operation: DurableOperationAnchor, restorer: InitiatorRestorer, time: AuthoritativeTime, accessContext: AccessContext): Promise<Readonly<{
    check(client: AccessClient): Promise<boolean>;
    final(): Promise<boolean>;
}> | null>;
