import type { Release } from '@rezics/definitions';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import type { AvatarSummary, ReviewDiscoverySource } from '../content/index.ts';
import type { FollowDiscovery } from '../library/contract/presentation.ts';
import type {
  PublicCollectionDiscoverySummary as CollectionDiscoveryCard,
  ViewerFactsPage,
} from '../library/contract/index.ts';
import type { PublicFigureView } from '../rating/index.ts';
import type { SummaryReaderDependencies, SubjectSummary } from '../semantic/index.ts';
import type { RealmDiscoveryDependencyReadiness, RealmEntryPage, RealmEntryPresentation } from '../community/index.ts';
import type { Fact } from './hits.ts';
import type { MatchEvidence, MatchEvidenceQuery } from './match-evidence.ts';
import type { SearchRequest } from './service-contract.ts';
import type { BookOwnerAdmission } from './book-owner-readiness.ts';
import type { SearchFreshness } from './search-context.ts';
import type { PublicFilterConsumerCaptureInput } from './public-filter-consumer-contract.ts';
import type { BookPageDisclosureCheck } from './public-filter-coverage-page.ts';
import type { IndexedSubject, RelationFacetMatch, SubjectSource } from './source.ts';
import type { TextNode } from './text.ts';
import type { StockBookRankOpening } from './stock-book-rank-window.ts';

export type DiscoveryKey =
  | { owner: 'semantic'; kind: string; route: number; id: string }
  | { owner: 'accounts'; kind: 'account'; route: number; id: string };
export type DiscoveryOwnerKey =
  | { owner: 'commerce'; kind: 'collection'; route: number; id: string }
  | { owner: 'content'; kind: 'review' | 'realm' | 'template'; route: number; id: string };
export type DiscoveryUnionKey = DiscoveryKey | DiscoveryOwnerKey;
export type DiscoveryOwnerKind = DiscoveryOwnerKey['kind'];
export type CollectionDirectorySelection = Readonly<{
  presentationKind?: string;
  curator?: string;
  subject?: string;
  order: 'recent' | 'popular';
}>;
/** Public owner labels are stable DTO values; execution keys retain the native producer owner. */
export type DiscoveryPublicOwnerKey =
  | { owner: 'library'; kind: 'collection'; route: number; id: string }
  | { owner: 'content'; kind: 'review'; route: number; id: string }
  | { owner: 'community'; kind: 'realm'; route: number; id: string }
  | { owner: 'templates'; kind: 'template'; route: number; id: string };

export type IndexedAccount = {
  id: string;
  accountKind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  revision: bigint;
};
export type AccountSnapshot = { partition: number; position: bigint; accounts: IndexedAccount[] };
export type AccountPageKey = { route: number; id: string };
export type AccountFrontier = AccountPageKey;
export type AccountPage = AccountSnapshot & { next: AccountPageKey | null };

/** Accounts' native partition source. Its count is generation evidence, never query or kind-count evidence. */
export interface AccountDiscoverySource {
  read(partition: number, ids: readonly string[]): Promise<AccountSnapshot>;
  readHomes?(
    homes: readonly Readonly<{ partition: number; ids: readonly string[] }>[],
  ): Promise<readonly AccountSnapshot[]>;
  count(partition: number): Promise<{ partition: number; position: bigint; count: number }>;
  countPartitions?(
    partitions: readonly number[],
    options?: { includeRawAbsence?: boolean },
  ): Promise<ReadonlyMap<number, { position: bigint; count: number; rawEmpty?: boolean }>>;
  readEmptyFirstPages?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
  page(
    partition: number,
    after: AccountPageKey | null,
    limit: number,
  ): Promise<AccountSnapshot & { next: AccountPageKey | null }>;
}

export type AccountDiscoverySummary = {
  context?: import('./account-context.ts').AccountContext;
  id: string;
  accountKind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  automated: boolean;
  operatorId: string | null;
  avatar: AvatarSummary | null;
  verifiedAgent: { id: string; label: string; type: string } | null;
};
export type DiscoverySummary =
  | { kind: 'subject'; value: SubjectSummary }
  | { kind: 'account'; value: AccountDiscoverySummary };
export type DiscoveryContextSubject = {
  id: string;
  labels: Record<string, string>;
  aliases?: Record<string, string[]>;
};
export type DiscoveryContextList = { items: DiscoveryContextSubject[]; next: boolean };
export type CharacterPersonDiscoveryContexts = {
  credits: DiscoveryContextList;
  appearances: DiscoveryContextList;
};
export type DiscoveryHit = {
  workContext?: import('./work-context.ts').WorkContext;
  key: DiscoveryKey;
  summary: DiscoverySummary;
  labels?: Record<string, string>;
  aliases?: Record<string, string[]>;
  descriptions?: Record<string, string>;
  facts?: Record<string, Fact[]>;
  figure?: PublicFigureView;
  listPresentation?: { imageAspect: 'portrait' | 'landscape' | 'square'; keyFacts: string[] };
  contexts?: CharacterPersonDiscoveryContexts;
  matchEvidence?: MatchEvidence;
  /** Factual credited-name evidence on a credited-text hit; present only for the matched statement. */
  creditMatch?: CreditMatchView;
};
export type PublicCollectionDiscoverySummary = Readonly<{
  id: string;
  title: string;
  description: string | null;
  card: CollectionDiscoveryCard;
}>;
export type PublicReviewDiscoverySummary = Readonly<{
  id: string;
  kind: 'review';
  title: string | null;
  author?: Readonly<{ displayName: string | null; handle: string | null }>;
  excerpt?: string;
  subject?: Readonly<{ id: string; title: string | null }> | null;
  source?: import('./review-context.ts').ReviewContextSource;
  searchContext?: import('./review-context.ts').SearchReviewContext;
}>;
export type PublicRealmDiscoverySummary = Readonly<{
  id: string;
  title: string;
  address: string | null;
  summary?: string;
  presentation?: RealmEntryPresentation;
}>;
export type PublicTemplateDiscoverySummary = Readonly<{
  id: string;
  title: string;
  description: string;
  templateKind: 'board' | 'document';
  language: string;
  tags: string[];
}>;
export type DiscoveryOwnerSummary =
  | { kind: 'template'; value: PublicTemplateDiscoverySummary }
  | { kind: 'collection'; value: PublicCollectionDiscoverySummary }
  | { kind: 'review'; value: PublicReviewDiscoverySummary }
  | { kind: 'realm'; value: PublicRealmDiscoverySummary };
type DiscoveryOwnerHitOf<K extends DiscoveryOwnerKind> = {
  key: Extract<DiscoveryPublicOwnerKey, { kind: K }>;
  summary: Extract<DiscoveryOwnerSummary, { kind: K }>;
  matchEvidence?: MatchEvidence;
};
export type DiscoveryOwnerHit =
  | DiscoveryOwnerHitOf<'template'>
  | DiscoveryOwnerHitOf<'collection'>
  | DiscoveryOwnerHitOf<'review'>
  | DiscoveryOwnerHitOf<'realm'>;
export type DiscoveryUnionSummary = DiscoverySummary | DiscoveryOwnerSummary;
type DiscoveryHitOf<K extends DiscoverySummary['kind']> = Omit<DiscoveryHit, 'summary'> & {
  summary: Extract<DiscoverySummary, { kind: K }>;
};
export type DiscoveryUnionHit = DiscoveryHitOf<'subject'> | DiscoveryHitOf<'account'> | DiscoveryOwnerHit;

export type KindCountEvidence =
  | { kind: string; value: number; exact: true }
  | { kind: string; value: number; exact: false }
  | { kind: string; unavailable: true };
export type DiscoveryApplicability = 'all' | 'partial' | 'none' | 'unknown';
export type DiscoveryFilterApplicability = Readonly<{
  type: DiscoveryApplicability;
  statement: DiscoveryApplicability;
}>;
export type DiscoveryOmittedKind = Readonly<{
  id: string;
  labels: Record<string, string>;
  state: 'preparing' | 'unavailable';
}>;
export type DiscoveryKindMetadata = {
  id: string;
  labels: Record<string, string>;
  icon: string;
  count?: KindCountEvidence;
};
export type DiscoveryKindDirectoryPage = {
  kinds: { values: Omit<DiscoveryKindMetadata, 'count'>[]; next: string | null; omitted?: DiscoveryOmittedKind[] };
  as_of: string;
};
export type DiscoveryPage = {
  accountFollows?: FollowDiscovery;
  collectionFollows?: FollowDiscovery;
  realmEntries?: RealmEntryPage;
  hits: DiscoveryUnionHit[];
  kinds: { values: DiscoveryKindMetadata[]; next: string | null; omitted?: DiscoveryOmittedKind[] };
  applicability?: DiscoveryFilterApplicability;
  next: string | null;
  as_of: string;
  freshness?: SearchFreshness;
  /** Current private envelope; it is never cached publicly. */
  viewerFacts?:
    | Exclude<ViewerFactsPage, { state: 'current' }>
    | (Omit<Extract<ViewerFactsPage, { state: 'current' }>, 'rows'> & {
        rows: readonly (Extract<ViewerFactsPage, { state: 'current' }>['rows'][number] & {
          resolvedSubjectId?: string;
        })[];
      })
    | null;
};
export type DiscoveryRequest = SearchRequest & {
  representation: 'discovery-v1';
  kindCursor?: string;
  realmId?: string;
  collectionDirectory?: CollectionDirectorySelection;
};
export type MixedDiscoveryRequest = DiscoveryRequest & {
  kindPage?: { limit: number; cursor?: string };
  kindCountLeaf?: number;
};
type FeedOpening = Readonly<{
  after?: string;
  onFirst?: (address: string) => void;
}>;

export type DiscoveryReadContext = Pick<SummaryReaderDependencies, 'access' | 'actor' | 'deadline'> & {
  /** Local evidence for the optional empty first-page suggestions, never part of a cursor. */
  recoveryCut?: (cut: import('./recovery-cut.ts').RecoveryCut | null) => void;
  /** Content authorizes the exact anonymous default Home lane. */
  publishedHomeOrder?: true;
  /** Current About search on the same bounded candidate traversal as Home. */
  aboutSearch?: Readonly<{
    scope: 'subjects' | 'all-subjects';
    opening?: never;
    terms: readonly string[];
    includeNames: boolean;
    alternativeFilter?: unknown;
    select(
      current: readonly DiscoveryUnionHit[],
      alternatives: ReadonlySet<string>,
      stage: 'candidates' | 'publish',
    ): Promise<ReadonlySet<string>>;
  }>;
  /** Content owns this Home-only reader check. A query hint never authorizes a placement. */
  feedIntroductions?: Readonly<{
    scope: 'subjects' | 'mixed';
    /** Reopen the guest's first page without changing its native Search continuations. */
    opening?: FeedOpening;
    select(ids: readonly string[]): Promise<ReadonlySet<string>>;
  }>;
  /** Only the owner of an authenticated Feed position supplies a live keyset. */
  feedWindow?: FeedOpening &
    Readonly<{
      onPositions?: (addresses: readonly string[]) => void;
      candidateLimit?: number;
      recentObjects?: ReadonlySet<string>;
      outsideFocus?: true;
    }>;
  /** Mounted anonymous Book requests recheck their result gates at native FINAL. */
  bookDisclosure?: Readonly<{
    session?: import('./public-book-session.ts').BookSessionCapture;
    check: BookPageDisclosureCheck;
    checkGroup?: BookPageDisclosureCheck;
    confirmed(): void;
    continued?(cursor: string): void;
  }>;
  /** Mounted Book requests can share an opening owner observation and yield while waiting. */
  bookOwnerAdmission?: BookOwnerAdmission;
  bookStockRank?: StockBookRankOpening;
  languages?: readonly string[];
  collectionQuery?: import('../library/collection-discovery-source.ts').CollectionDiscoveryQuery;
  descriptions?: boolean;
  /** The installed text matcher only consumes public names, aliases and descriptions. */
  currentTextProjection?: 'terms';
  currentTextMatches?: (subject: IndexedSubject, query: TextNode) => Promise<RelationFacetMatch>;
  textQuery?: TextNode;
  /** Credited-creator text verifies each candidate's engine evidence against the producer, not its names. */
  textField?: 'credited_creator';
  spoilerThreshold?: 0 | 1 | 2;
  observeRelationRelease?: () => Promise<{
    digest: string;
    head: number;
    release: import('@rezics/filter').FilterRelease;
    definitions?: Release;
  } | null>;
  matchEvidencePlan?: MatchEvidenceQuery;
};
/** Closed mixed admission on the same native consumer, never a Subject AST cast. */
export type DiscoveryConsumerCaptureInput = Omit<PublicFilterConsumerCaptureInput, 'filterDocument'> &
  Readonly<{
    representation: 'discovery-v1';
    filterDocument: DiscoveryFilterDocument | undefined;
    comparator: 'mixed-public-v1';
    /** Indexed About candidates. Catalogue alternatives use ordinary Discovery. */
    feedIntroductions?: 'subjects' | 'mixed';
    /** Internal Feed order on the same identifier index. */
    descendingId?: true;
    /** Worker enrollment also covers intrinsic name order, Home placement and released Book genres. */
    populationCoverage?: 'intrinsic-v2';
    /** Credited-creator text matches Persons credited on works; `text` is then the creator-name operand. */
    textField?: 'credited_creator';
    creditQualifiers?: readonly { property: string; value: string }[];
  }>;

/** The served shape of a verified credited-name match; `targetId` is the credited Person's Subject id. */
export type CreditMatchView = Readonly<{
  statementId: string;
  property: string;
  targetId: string;
  name: Readonly<{ language: string; value: string }>;
  qualifiers: readonly Readonly<{ property: string; value: string }>[];
}>;

export type DiscoveryOwnerMetadataSummary<K extends DiscoveryOwnerKind = DiscoveryOwnerKind> = K extends 'collection'
  ? Readonly<{
      id: string;
      title: string;
      summary: string | null;
      revision: string;
      sourcePosition: string;
      queryObservation: string;
      card: CollectionDiscoveryCard;
      operands: import('../library/collection-discovery-summaries.ts').PublicCollectionDiscoveryOperand;
    }>
  : K extends 'review'
    ? Readonly<{
        id: string;
        title: string | null;
        summary: string | null;
        sourceVersion: string;
        sourcePosition: string;
        authorId: string;
        subjectId: string;
        source?: import('./review-context.ts').ReviewContextSource;
      }>
    : K extends 'template'
      ? PublicTemplateDiscoverySummary & Readonly<{ revision: string; sourcePosition: string }>
      : Readonly<{
          id: string;
          title: string;
          summary: string | null;
          revision: string;
          sourcePosition: string;
          address: string | null;
        }>;
export type DiscoveryOwnerAdapter<K extends DiscoveryOwnerKind, O extends 'commerce' | 'content'> = Readonly<{
  owner: O;
  kind: K;
  metadata: Readonly<Omit<DiscoveryKindMetadata, 'count'>>;
  readCurrent: (
    ids: readonly string[],
    context: DiscoveryReadContext,
  ) => Promise<ReadonlyMap<string, DiscoveryOwnerMetadataSummary<K>>>;
}>;
export type DiscoveryAdapterSlot<T> =
  | Readonly<{ readiness: 'unavailable' }>
  | Readonly<{ readiness: 'ready'; adapter: T }>;
export type DiscoveryOwnerAdapterSlots = Readonly<{
  collection: DiscoveryAdapterSlot<DiscoveryOwnerAdapter<'collection', 'commerce'>>;
  review: DiscoveryAdapterSlot<DiscoveryOwnerAdapter<'review', 'content'>>;
  realm: DiscoveryAdapterSlot<DiscoveryOwnerAdapter<'realm', 'content'>>;
  template: DiscoveryAdapterSlot<DiscoveryOwnerAdapter<'template', 'content'>>;
}>;
export type DiscoveryOwnerRegistration =
  | (DiscoveryOwnerAdapter<'template', 'content'> & { domains: readonly ['text', 'kind'] })
  | (DiscoveryOwnerAdapter<'collection', 'commerce'> & {
      domains: readonly ('text' | 'kind' | 'collectionDirectory')[];
    })
  | (DiscoveryOwnerAdapter<'review', 'content'> & { domains: readonly ['text', 'kind'] })
  | (DiscoveryOwnerAdapter<'realm', 'content'> & { domains: readonly ['text', 'kind'] });

export type DiscoveryMetadataKind = DiscoveryOwnerKind;
export type DiscoveryMetadataRecord = Readonly<{
  key: DiscoveryOwnerKey;
  revision: bigint;
  sourceVersion: string | null;
  names: readonly string[];
  descriptions: readonly string[];
  nameSort: string | null;
}>;
export type DiscoveryMetadataProducer = Readonly<{
  kind: DiscoveryMetadataKind;
  owner: 'commerce' | 'content';
  /** Native status-only readiness contributes no page capability witness. Turn admission and the actual native cut still apply. */
  pageCapabilityWitness?: 'none';
  /** True defers selection only. A scheduled page still has to prove its native cut. */
  populationInvalidationPending?(): Promise<boolean>;
  readiness(purpose?: 'population'): Promise<'ready' | 'preparing' | 'unavailable' | RealmDiscoveryDependencyReadiness>;
  page(
    partition: number,
    after: Readonly<{ route: number; id: string }> | null,
    continuation: string | null,
    limit: number,
  ): Promise<
    Readonly<{
      position: bigint;
      epoch?: number;
      next: Readonly<{ route: number; id: string }> | null;
      continuation: string | null;
      keys: readonly DiscoveryOwnerKey[];
      records: readonly DiscoveryMetadataRecord[];
    }>
  >;
  read(
    partition: number,
    ids: readonly string[],
  ): Promise<
    Readonly<{
      position: bigint;
      epoch?: number;
      keys: readonly DiscoveryOwnerKey[];
      records: readonly DiscoveryMetadataRecord[];
    }>
  >;
  position(partition: number): Promise<bigint>;
  /** Exact position observations for requests without identities. An omitted home has no stable cut. */
  readEmptyPositions?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
  readEmptyStamps?(partitions: readonly number[]): Promise<ReadonlyMap<number, { epoch: number; position: bigint }>>;
  /** Native first pages with no raw candidates. Omitted homes require the normal page reader. */
  readEmptyFirstPages?(
    partitions: readonly number[],
  ): Promise<ReadonlyMap<number, { epoch?: number; position: bigint }>>;
}>;
export type DiscoveryMetadataProducers = Readonly<Partial<Record<DiscoveryMetadataKind, DiscoveryMetadataProducer>>>;

/** One composed set is consumed by the live query registry and the default population worker. */
export type DiscoveryProducerEntry = Readonly<{
  subjects: SubjectSource;
  accounts: AccountDiscoverySource;
  reviewSource?: ReviewDiscoverySource;
  ownerAdapters: DiscoveryOwnerAdapterSlots;
  metadataProducers: DiscoveryMetadataProducers;
}>;

/** Public operation used by Content Home; the service owns admission and current disclosure. */
export type DiscoverySearch = (
  principal: 'anonymous' | `account:${string}`,
  request: MixedDiscoveryRequest,
  context: DiscoveryReadContext,
) => Promise<DiscoveryPage>;

/** The native Home composition publishes the same retained execution after its owner reads. */
export type DiscoveryFeedRead = Readonly<{
  page: DiscoveryPage;
  current(keys: readonly DiscoveryUnionHit['key'][]): Promise<readonly (DiscoveryUnionHit | undefined)[]>;
  finish(): Promise<void>;
  close(): Promise<void>;
}>;
export type DiscoveryFeedSearch = (...args: Parameters<DiscoverySearch>) => Promise<DiscoveryFeedRead>;

/** Subject-scoped current public Knowledge, separate from the mixed catalogue representation. */
export type { KnowledgeDiscoveryRequest, KnowledgeDiscoveryPage } from './knowledge-discovery.ts';
