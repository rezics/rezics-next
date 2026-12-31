import type { DocumentImagePresentation } from './document-media.ts';
import type { SubjectSummary } from '../../semantic/contract/index.ts';
import type {
  CollectionCurator,
  CollectionPresentation,
  ContinuePage,
  ContinueSubject,
  PublicCollectionDiscoverySummary as LibraryCollectionCard,
  ViewerPersonalActionsPage,
} from '../../library/contract/index.ts';

/** Mixed Home feed vocabulary and consumer-owned continuation, summary and presentation ports. */

export const FEED_PAGE_LIMIT = 20;
/** The browser measures lines. Bound only the text sent before exact revision disclosure. */
export const FEED_PROSE_LIMIT = 2048;
export const FEED_SUBJECT_MENTION_LIMIT = 8;
export const FEED_CANDIDATE_LIMIT = 160;
export const FEED_RECENT_PRIVATE_LIMIT = 64;
export const FEED_CONTINUE_WIDTH = 6;
export const FEED_CONTINUE_CANDIDATES = 39;
export const FEED_DISCOVERY_CANDIDATES_PER_RESULT = 6;
export const FEED_DISCOVERY_FIXED_CANDIDATES = 3;
export const FEED_ACCOUNT_BATCH_LIMIT = 100;
export const FEED_AUTHOR_KEYS_PER_CANDIDATE = 3;
export const FEED_REALM_FIXED_KEYS = 4;
export const FEED_REALM_BOARD_KEYS_PER_CANDIDATE = 1;
export const FEED_CURSOR_BYTES = 32_768;
export const FEED_KIND_MAX = 256;

export const FEED_LANES = ['continue', 'following', 'discovery'] as const;
export type FeedLane = (typeof FEED_LANES)[number];
export type FeedStream = 'home' | 'following';
export type FeedSourceState = 'ready' | 'preparing' | 'unavailable' | 'not_requested';

export type FeedAccountActor = Readonly<{
  kind: 'account';
  accountId: string;
  scopes: readonly string[];
}>;
export type FeedAnonymousActor = Readonly<{ kind: 'anonymous' }>;
export type FeedActor = FeedAccountActor | FeedAnonymousActor;

export type FeedSelection = Readonly<{
  realmId?: string;
  ratingQuestionId?: string;
  mix?: 'explore';
  focus?: string;
  global?: true;
}>;
export type FeedReadQuery = Readonly<{
  stream?: FeedStream;
  limit?: number;
  cursor?: string;
  kind?: string;
  realmId?: string;
  ratingQuestionId?: string;
  mix?: 'explore';
  focus?: string;
}>;

export type FeedPosition = Readonly<{
  boundary: string;
  turn: number;
  discovery: string | null | false;
  following: string | null | false;
  /** Only the delivered source event whose reasons can straddle this inbox boundary. */
  followingEvent?: string;
  continue: string | null | false;
  resume: Readonly<{ fingerprint: string; after: string }> | null;
  /** Recent private objects can suppress rediscovery, never grant disclosure. */
  recentPrivate?: readonly string[];
  /** Native Rating question revision admitted by this cursor, when selected. */
  ratingQuestionRevision?: number;
  /** Last examined review per unresolved Subject. These keys never authorize a card. */
  ratingQuestionAfter?: Readonly<Record<string, string>>;
}>;

export type FeedKey<Owner extends string = string, Kind extends string = string> = Readonly<{
  owner: Owner;
  kind: Kind;
  route: number;
  id: string;
}>;

export type FeedSubjectReactionKind = FeedReactionKind;
export type FeedSubjectReactions = {
  target: { targetKind: 'subject'; targetId: string };
  counts:
    | {
        state: 'available';
        values: Partial<Record<FeedSubjectReactionKind, number>>;
        asOf: FeedReactionFreshness | null;
      }
    | { state: 'unavailable' };
  viewer?: { state: 'available'; kind: FeedSubjectReactionKind | null } | { state: 'unavailable' };
  action: 'sign_in' | 'allowed' | 'denied' | 'unavailable';
};

export type FeedPostRevision = Readonly<{ postId: string; revisionId: string }>;
/** Exact visible text occurrence. The offset is in UTF-16 code units, matching a browser text range. */
export type FeedSubjectMention = Readonly<{ subjectId: string; offset: number; label: string }>;
/** Even a complete one-line introduction keeps the editorial selection and its exact credit destination. */
export type FeedSubjectIntroduction = Readonly<{
  language: string;
  text?: string;
  revision: FeedPostRevision;
  truncated?: true;
  subjectMentions?: readonly FeedSubjectMention[];
  photos?: readonly FeedPostPhoto[];
}>;
export type FeedWorkAuthor = Readonly<{ id: string; label: { value: string; language: string } }>;
export type FeedBookTag = Readonly<{ id: string; label: { value: string; language: string } }>;
export type FeedPublicSummary = SubjectSummary & {
  subjectReactions?: FeedSubjectReactions;
  authors?: FeedWorkAuthor[];
  bookTags?: FeedBookTag[];
  about?: FeedSubjectIntroduction;
};
export type FeedContinuationSubject = ContinueSubject<FeedPublicSummary>;
export type FeedContinuationPage = ContinuePage<FeedPublicSummary>;

export type FeedContinuationQuery = Readonly<{
  limit: number;
  view: 'FULL';
  cursor?: string;
  realmId?: string;
  kind?: string;
}>;

export type FeedAvatar = Readonly<{
  media: string;
  width: number;
  height: number;
  placeholder: Readonly<{ thumbhash: string; color: string }>;
  variants: readonly Readonly<{ format: 'avif' | 'webp'; width: number }>[];
  focalPoint: Readonly<{ x: number; y: number }> | null;
  credit: null;
}>;

export type FeedAuthor = Readonly<{
  displayName: string | null;
  handle: string | null;
  avatar: FeedAvatar | null;
}>;

export type FeedReactionKind = 'upvote' | 'downvote' | 'like' | 'love' | 'laugh' | 'insightful' | 'sad';
export type FeedReactionTarget = Readonly<{ targetKind: 'thread' | 'post'; targetId: string }>;
export type FeedReactionCounts = Readonly<Partial<Record<FeedReactionKind, number>>>;
export type FeedReactionAdvice =
  | Readonly<{ target: FeedReactionTarget; state: 'current'; allowed: readonly FeedReactionKind[] }>
  | Readonly<{ target: FeedReactionTarget; state: 'sign_in' | 'unavailable' }>;
export type FeedReactionFreshness = Readonly<{ epoch: number; position: string }>;

export type FeedConversationActivity =
  | Readonly<{
      state: 'current';
      cohort: 'public';
      count: Readonly<{ kind: 'exact' | 'lower-bound'; value: number }>;
      lastActivityAt: string | null;
    }>
  | Readonly<{ state: 'withheld' }>;

export type FeedReviewContext = Readonly<{
  target:
    | Readonly<{
        state: 'available';
        subject: Readonly<{
          id: string;
          kind: string;
          label: Readonly<{ value: string; language: string }> | null;
        }>;
      }>
    | Readonly<{ state: 'absent' | 'withheld' }>;
  citation:
    | Readonly<{
        state: 'available';
        question: Readonly<{
          id: string;
          revision: number;
          label: string;
          grain: 'work' | 'release' | 'episode' | 'character';
          scale: Readonly<{ min: number; max: number; displayStep: number }>;
        }>;
        units: number;
        voteRevision: number;
      }>
    | Readonly<{ state: 'absent' | 'withheld' }>;
}>;

export type FeedParentContext =
  | Readonly<{ kind: 'opening' }>
  | Readonly<{
      kind: 'reply';
      parent:
        | Readonly<{
            state: 'available';
            id: string;
            revisionId: string;
            createdAt: string;
            publishedByDelegate?: true;
            author: Readonly<{ id: string; displayName: string | null; handle: string | null }> | null;
            excerpt: string | null;
            language: string | null;
            spoiler: boolean;
          }>
        | Readonly<{ state: 'removed'; id: string }>
        | Readonly<{ state: 'withheld' }>;
    }>;

export type FeedPostPhoto = Readonly<{ image: DocumentImagePresentation; alt: string }>;
export type FeedContentSummary = {
  photos?: readonly FeedPostPhoto[];
  author?: FeedAuthor;
  publishedByDelegate?: true;
  excerpt?: string;
  revision?: FeedPostRevision;
  subjectMentions?: readonly FeedSubjectMention[];
  /** Additional prose or inline spoilers require the authorized revision. */
  truncated?: true;
  reviewContext?: FeedReviewContext;
  conversationActivity?: FeedConversationActivity;
  reactionTarget?: FeedReactionTarget;
  reactions?: FeedReactionCounts;
  viewerReaction?: FeedReactionKind | null;
  reactionAdvice?: FeedReactionAdvice;
};

export type FeedDiscoveryReviewSummary = Omit<FeedContentSummary, 'author' | 'publishedByDelegate'> & {
  id: string;
  kind: 'review';
  title: string | null;
  author?: { displayName: string | null; handle: string | null };
  subject?: { id: string; title: string | null } | null;
};

/** Search's public result envelope with Library's exact serializable card. */
export type FeedCollectionDiscoverySummary = Readonly<{
  id: string;
  title: string;
  description: string | null;
  card: LibraryCollectionCard;
}>;

export type FeedFollowingCollectionSummary = Readonly<
  Omit<CollectionPresentation, 'coverMediaId'> & {
    id: string;
    title: string;
    description: string | null;
    curator: CollectionCurator;
  }
>;

export type FeedSubjectDestination = { kind: 'subject'; id: string; title: string | null };
export type FeedAccountDestination = { kind: 'account'; id: string; title: string | null };
export type FeedThreadDestination = { kind: 'thread'; id: string; title: string | null };
export type FeedCollectionDestination = { kind: 'collection'; id: string; title: string | null };
export type FeedPostDestination = { kind: 'post'; id: string; title: string | null; threadId: string; postId: string };
export type FeedRealmDestination = { kind: 'realm'; id: string; title: string | null; address: string | null };
export type FeedDestination =
  | FeedSubjectDestination
  | FeedAccountDestination
  | FeedThreadDestination
  | FeedCollectionDestination
  | FeedPostDestination
  | FeedRealmDestination;

type FeedRow<
  Source extends string,
  Key extends FeedKey,
  Summary,
  Destination extends FeedDestination,
  Extra = object,
> = Extra & {
  id: string;
  source: Source;
  key: Key;
  occurredAt: string | null;
  summary: Summary;
  destination: Destination;
};

type FeedItemWithDiscovery<Subject extends FeedPublicSummary> =
  | FeedRow<'discovery', FeedKey<'semantic', string>, Subject, FeedSubjectDestination>
  | FeedRow<
      'discovery',
      FeedKey<'accounts', 'account'>,
      {
        id: string;
        accountKind: 'actor' | 'organization';
        handle: string | null;
        displayName: string | null;
        automated: boolean;
        operatorId: string | null;
        avatar: FeedAvatar | null;
        verifiedAgent: { id: string; label: string; type: string } | null;
      },
      FeedAccountDestination
    >
  | FeedRow<'discovery', FeedKey<'commerce', 'collection'>, FeedCollectionDiscoverySummary, FeedCollectionDestination>
  | FeedRow<'discovery', FeedKey<'content', 'review'>, FeedDiscoveryReviewSummary, FeedThreadDestination>
  | FeedRow<
      'discovery',
      FeedKey<'community', 'realm'>,
      {
        id: string;
        title: string;
        address: string | null;
        summary?: string;
      },
      FeedRealmDestination
    >
  | FeedRow<
      'continue',
      FeedKey<'semantic', string>,
      FeedPublicSummary,
      FeedSubjectDestination,
      { continue: FeedContinuationSubject }
    >
  | FeedRow<'following', FeedKey<'semantic', string>, FeedPublicSummary, FeedSubjectDestination>
  | FeedRow<
      'following',
      FeedKey<'content', 'thread'>,
      FeedContentSummary & {
        id: string;
        kind: 'discussion' | 'review';
        question?: true;
        title: string | null;
        createdAt: string;
      },
      FeedThreadDestination
    >
  | FeedRow<
      'following',
      FeedKey<'content', 'post'>,
      FeedContentSummary & {
        id: string;
        threadId: string;
        createdAt: string;
        title: string | null;
        parentContext?: FeedParentContext;
      },
      FeedPostDestination
    >
  | FeedRow<'following', FeedKey<'library', 'collection'>, FeedFollowingCollectionSummary, FeedCollectionDestination>;

/** Search and enrichment can hold provisional Subjects. Only the published row crosses the API boundary. */
export type FeedItem = FeedItemWithDiscovery<FeedPublicSummary>;
export type PublishedFeedItem = FeedItemWithDiscovery<FeedPublicSummary & { about: FeedSubjectIntroduction }>;

export type FeedLaneCandidate = Readonly<{
  item: FeedItem | null;
  /** The inbox preserves a raw event position even for an ineligible reason. */
  followingEvent?: string;
  after?: string;
  /** Current Content witness carried by the source candidate; never serialized on FeedItem. */
  questionWitness?: Readonly<
    { subjectId: string; threadId: string; voteRevision?: number; voteQuestionId?: string } & (
      | { kind: 'thread'; postId?: never }
      | { kind: 'post'; postId: string }
    )
  >;
  /** Search can identify a selected review whose exact readable witness is unavailable. */
  questionWitnessState?: 'absent' | 'refused';
}>;

export type FeedQuestionAdmission = 'current' | 'absent' | 'refused' | Readonly<{ after: string }>;
export type FeedQuestionSession = Readonly<{
  id: string;
  revision: number;
  qualify(
    candidates: readonly FeedLaneCandidate[],
    after?: FeedPosition['ratingQuestionAfter'],
  ): Promise<readonly FeedQuestionAdmission[]>;
  finish(): Promise<void>;
}>;

export type FeedViewerFollows =
  | Readonly<{ state: 'unavailable' }>
  | Readonly<{
      state: 'current';
      rows: readonly Readonly<{
        targetId: string;
        targetType: 'collection' | 'realm';
        following: boolean;
        actions: Readonly<{ follow: boolean; unfollow: boolean }>;
      }>[];
    }>;

export type FeedPage = Readonly<{
  feedItems: readonly PublishedFeedItem[];
  viewerPersonalActions?: ViewerPersonalActionsPage;
  viewerFollows?: FeedViewerFollows;
  next: string | null;
  replay?: string;
  asOf: string;
  reactionsAsOf?: FeedReactionFreshness | null;
  sources: Readonly<{ discovery: FeedSourceState; following: FeedSourceState; continue: FeedSourceState }>;
}>;

export type FeedReads = Readonly<{
  list(actor: FeedActor, query: FeedReadQuery, deadline: number, languages: readonly string[]): Promise<FeedPage>;
}>;

export type FeedRefusalCode =
  | 'invalid_request'
  | 'invalid_cursor'
  | 'stale_cursor'
  | 'forbidden'
  | 'authentication_required'
  | 'not_found'
  | 'unsupported_query'
  | 'dependency_unavailable'
  | 'deadline_exceeded';

export class FeedRefusedError extends Error {
  readonly code: FeedRefusalCode;
  constructor(code: FeedRefusalCode) {
    super(code);
    this.name = 'FeedRefusedError';
    this.code = code;
  }
}

export class FeedBoundExceededError extends RangeError {
  constructor() {
    super('Feed native candidate bound exceeded');
    this.name = 'FeedBoundExceededError';
  }
}

export type FeedLaneLoad = Readonly<{
  candidates: readonly FeedLaneCandidate[];
  next: string | null | false;
  replay?: string;
  asOf?: string;
  fingerprint?: string;
  retainedDiscovery?: Readonly<{
    current(ids: readonly string[]): Promise<readonly FeedLaneCandidate[]>;
    finish(): Promise<void>;
    close(): Promise<void>;
  }>;
}>;

export type FeedRealmSession = Readonly<{
  realmId: string;
  finish(): Promise<void>;
}>;

export type FeedContinuationPort = Readonly<{
  page(
    actor: FeedActor,
    query: FeedContinuationQuery,
    deadline: number,
    languages: readonly string[],
  ): Promise<FeedContinuationPage>;
}>;

export type FeedPublicSummaryPort = Readonly<{
  read(
    actor: FeedActor,
    ids: readonly string[],
    languages: readonly string[],
    deadline: number,
  ): Promise<ReadonlyMap<string, FeedPublicSummary>>;
}>;

export type FeedPresentationPort = Readonly<{
  present(row: FeedContinuationSubject): FeedContinuationSubject;
}>;

export type FeedDiscoveryPort = Readonly<{
  page(input: {
    actor: FeedActor;
    limit: number;
    languages: readonly string[];
    kind?: string;
    realmId?: string;
    cursor?: string;
    deadline: number;
    publishedHomeOrder?: true;
    /** Maximum raw keys in this native window, including every refill. */
    candidateLimit: number;
    recentPrivate?: readonly string[];
    /** The complement of the same positive focus, inside the admitted population. */
    outsideFocus?: string;
    global?: true;
    focus?: string;
  }): Promise<FeedLaneLoad>;
}>;

export type FeedFollowingPort = Readonly<{
  page(input: {
    actor: FeedAccountActor;
    limit: number;
    selectedActivityIds?: readonly string[];
    languages: readonly string[];
    kind?: string;
    boundary: string;
    cursor?: string;
    deadline: number;
    realm?: FeedRealmSession;
  }): Promise<FeedLaneLoad>;
}>;

export type FeedAdmissionPort = Readonly<{
  following(actor: FeedAccountActor, deadline: number): Promise<void>;
  personalLibrary(actor: FeedAccountActor, deadline: number): Promise<void>;
  readingProgress(actor: FeedAccountActor, deadline: number): Promise<void>;
  discovery(actor: FeedActor, kind: string | undefined, deadline: number, explore?: boolean): Promise<'global' | void>;
}>;

export type FeedCursorPort = Readonly<{
  fingerprint(value: unknown): string;
  encode(
    actor: FeedActor,
    query: FeedReadQuery & { global?: true },
    languages: readonly string[],
    position: FeedPosition,
    now: Date,
  ): Promise<string>;
  decode(
    actor: FeedActor,
    query: FeedReadQuery & { global?: true },
    languages: readonly string[],
    cursor: string,
    now: Date,
  ): Promise<FeedPosition>;
}>;

export type FeedRealmPort = Readonly<{
  open(actor: FeedActor, realmId: string, deadline: number): Promise<FeedRealmSession>;
  openPopulation(actor: FeedActor, realm: FeedRealmSession, deadline: number): Promise<FeedRealmSession | undefined>;
}>;

export type FeedQuestionPort = Readonly<{
  open(actor: FeedActor, ratingQuestionId: string, deadline: number): Promise<FeedQuestionSession>;
}>;

export type FeedFinishResult = {
  items: FeedItem[];
  rewind?: ReadonlySet<FeedLane>;
  error?: unknown;
  reactionsAsOf?: FeedReactionFreshness | null;
};

export type FeedPersonalActionsPublication = (admitted: readonly FeedItem[]) => Promise<ViewerPersonalActionsPage>;

export type FeedFollowingCuratorPort = Readonly<{
  /** Native owner observation belongs to source currentness, not the serialized item. */
  witness(item: FeedItem): string | null | undefined;
  prepare(
    items: readonly FeedItem[],
    languages: readonly string[],
    deadline: number,
  ): Promise<((admitted: readonly FeedItem[]) => FeedItem[]) | undefined>;
}>;

export type FeedFinishPort = Readonly<{
  beginConversation(items: FeedItem[], deadline: number): Promise<Pick<FeedFinishResult, 'rewind' | 'error'>>;
  confirmConversation(items: FeedItem[], deadline: number): Promise<FeedFinishResult>;
  contentContext(
    items: FeedItem[],
    actor: FeedActor,
    languages: readonly string[],
    deadline: number,
  ): Promise<FeedFinishResult>;
  reactions(items: FeedItem[], actor: FeedActor, deadline: number): Promise<FeedFinishResult>;
  reactionAdvice(
    items: FeedItem[],
    actor: FeedActor,
    deadline: number,
    stream: FeedStream,
  ): Promise<{ items: FeedItem[]; finish?(items: FeedItem[]): Promise<FeedItem[]>; hasTargets?: boolean }>;
  subjectReactions(items: FeedItem[], actor: FeedActor, deadline: number): Promise<FeedFinishResult>;
  prepareRecommendations(
    items: readonly FeedItem[],
    actor: FeedActor,
    languages: readonly string[],
    deadline: number,
  ): Promise<((admitted: FeedItem[]) => Promise<FeedFinishResult>) | undefined>;
  followSupport(items: FeedItem[], actor: FeedActor, deadline: number): Promise<FeedFinishResult>;
  viewerFollows?(
    items: readonly FeedItem[],
    actor: FeedAccountActor,
    deadline: number,
  ): Promise<FeedViewerFollows | undefined>;
  preparePersonalActions(
    items: readonly FeedItem[],
    actor: FeedAccountActor,
    languages: readonly string[],
    deadline: number,
  ): Promise<FeedPersonalActionsPublication | undefined>;
  reopenSelected(
    items: FeedItem[],
    actor: FeedActor,
    query: FeedReadQuery & { global?: true },
    languages: readonly string[],
    deadline: number,
  ): Promise<FeedItem[]>;
}>;

export type FeedApplicationPorts = Readonly<{
  continuation?: FeedContinuationPort;
  publicSummary?: FeedPublicSummaryPort;
  presentation?: FeedPresentationPort;
  discovery?: FeedDiscoveryPort;
  following?: FeedFollowingPort;
  followingCurators?: FeedFollowingCuratorPort;
  question: FeedQuestionPort;
  admission: FeedAdmissionPort;
  cursor: FeedCursorPort;
  realm: FeedRealmPort;
  finish: FeedFinishPort;
  classifyFailure(error: unknown): FeedSourceState;
  refuse(code: FeedRefusalCode): never;
  now(): Date;
}>;
