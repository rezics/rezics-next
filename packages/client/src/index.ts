import type { ChapterKindRoutes } from './chapter-kinds.ts';
import type { ChapterDiscoveryRoutes } from './chapter-discovery.ts';
import type { ConversationAccounts, ConversationRoutes } from './conversations.ts';
export { libraryOffers, wishRows, wishlistPrices, priceDrops, type WishPrice } from './asset-prices.ts';
import type { LauncherRegistryRoutes } from './launcher-registry.ts';
export type {
  AssetWorkspacePage,
  AssetWorkspaceRecord,
  AssetWorkspaceCommand,
  AssetWorkspaceFilter,
  AssetWorkspaceRead,
  AssetWorkspaceUpload,
  AssetWorkspaceReceipt,
} from './asset-workspace.ts';
import { treaty, type Treaty } from '@elysia/eden';
import type { Static } from 'typebox';
import type { CommunityPollDirectoryRoutes } from './community-poll-directory.ts';
import type { RealmThreadTagRoutes } from './realm-thread-tags.ts';
import type {
  ActivationReconciliation,
  EditorialHead,
  ExtensionComparison,
  PublicationDiagnostic,
  PublicationDocumentKind,
  PublicationIdentity,
  PublicationOperations,
  Release,
  ReleaseComparison,
} from '@rezics/definitions';
import type { Extension } from '@rezics/definitions/extension';
import type { PublicationPreparationSchema } from './kernel/community/publication-preparation.ts';
import type { DecisionPageSchema } from './kernel/content/decision-page.ts';
import type { hostedPublicationActivationRoutes } from './kernel/content/hosted-publication-preparation-routes.ts';
import type { HostedPublicationActivationProgressSchema } from './kernel/content/hosted-publication-preparation-schemas.ts';
import type { DefaultMetadata, DefaultSingleton, Elysia } from 'elysia';
import type { BuyerPaymentMethodRoutes } from './buyer-payment-methods.ts';
import type { SESSION_HEADER as KernelSessionHeader } from './kernel/http/request.ts';
import type { ClientKernel as KernelType } from './kernel/http/kernel.ts';
import type { KnowledgeCollaborationRoutes, KnowledgeCollaboratorRoutes } from './knowledge-collaboration.ts';
import type { KnowledgePortabilityAccounts, KnowledgePortabilityRoutes } from './knowledge-portability.ts';
import type { subjectRoutes } from './kernel/semantic/http/subjects.ts';
import type { ZoneSubjectListRoutes } from './kernel/zones/subjects.ts';
import type { ZoneDirectoryPage } from './kernel/zones/contract.ts';
import type {
  PublicCollectionDiscoverySummary as LibraryCollectionDiscoveryCard,
  ViewerPersonalActionsPage,
} from './kernel/library/contract/index.ts';

export {
  verifiedShopFile,
  reviewedLines,
  decodeShopChunk,
  SHOP_FILE_BYTES,
  SHOP_CHUNK_BYTES,
  type ShopPage,
  type ShopQuote,
  type ShopChunk,
  type ShopSubmissionPage,
  type ShopSubmission,
  type ShopSubmissionCommand,
  type ShopProposal,
} from './asset-shop.ts';

export {
  PRIVATE_FILE_CHUNK_BYTES,
  PrivateFileError,
  beginPrivateFile,
  completePrivateFile,
  deletePrivateFile,
  downloadPrivateFileChunk,
  listPrivateFiles,
  uploadPrivateFileChunk,
  type PrivateFileInput,
  type PrivateFileSnapshot,
  type PrivateFileList,
} from './private-files.ts';
export type {
  ContributionAttribution,
  DeletedContributionAttribution,
  LiveContributionAttribution,
} from './kernel/access/contribution-attribution';
export {
  isPlatformClosedError,
  isPlatformClosedProblem,
  PlatformClosedError,
  withPlatformClosedRecognition,
} from './platform-closed.ts';

export {
  geoBatchGet,
  geoQuery,
  geoPlaceGet,
  geoPlaceSearch,
  geoPlaceReverse,
  geoPlaceCandidate,
  geoPlaceBoundaryCandidate,
  geoPlaceProposeBoundary,
  geoPlaceAdopt,
  geoPlacePropose,
  geoPlaceRetire,
  geoSearchClusters,
  geoZoneClusters,
  type GeoScopedClusterResult,
  type GeoScopedSearchBody,
  type GeoScopedZoneBody,
  type GeoScopedZoneOptions,
  type GeoCommandOptions,
  type GeoReadOptions,
} from './geo.ts';
export {
  contentFavorites,
  type FavoriteEntry,
  type FavoritePage,
  type FavoriteSort,
  type FavoriteStates,
} from './content-favorites.ts';
export type { RealmThreadTagPage, RealmThreadTagQuery } from './realm-thread-tags.ts';
export type { ClientKernel as Kernel } from './kernel/http/kernel.ts';
export { ENABLED_CONTENT_VOTES, isEnabledContentVote } from './kernel/content/contract/bounds.ts';
export { zoneCollections, zoneReadPage, zoneSubjects } from './zones.ts';
export type { ZoneDirectoryPage } from './kernel/zones/contract.ts';
export type ZoneDirectoryEntry = ZoneDirectoryPage['zones'][number];
export type {
  ZoneCollectionsCall,
  ZoneCollectionsClient,
  ZoneCollectionsPage,
  ZoneCollectionsQuery,
  ZoneReadPageBody,
  ZoneReadPageCall,
  ZoneReadPageClient,
  ZoneReadPageResult,
  ZoneSubjectListItem,
  ZoneSubjectListPage,
  ZoneSubjectListProgress,
  ZoneSubjectsCall,
  ZoneSubjectsClient,
  ZoneSubjectsQuery,
} from './zones.ts';
export type { ZoneCollectionPublicView } from './kernel/zones/index.ts';
export {
  decodePreferenceAdvice,
  decodePreferencePage,
  decodePreferenceShelfAdvice,
  decodePreferenceValues,
  PREFERENCE_READING_DEFAULTS,
  PREFERENCE_SHELF_LIMITS,
  type PreferenceActionAdvice,
  type PreferencePageAdvice,
  type PreferencePageValues,
  type PreferenceReadingPage,
  type PreferenceShelfAdvice,
  type PreferenceSpoilerLevel,
  type PreferenceSuitability,
} from './preference-page.ts';
export { feedEventsBySource, isSidebarSettings, type SidebarSettings } from './kernel/access/sidebar-settings.ts';
export {
  applicationDataLimits,
  isApplicationDataKey,
  isApplicationDataValue,
  isLauncherPreferences,
  type ApplicationDataKey,
  type ApplicationDataKind,
  type ApplicationDataPage,
  type ApplicationDataRecord,
  type ApplicationDataValues,
  type LauncherPreferences,
} from './kernel/application-data/contract.ts';
export {
  gameSaveLimits,
  isGameSaveKey,
  isGameSaveValue,
  type GameSaveReceipt,
  type GameSaveRecord,
  type GameSaveValue,
} from './kernel/application-data/game-saves.ts';
export {
  ApplicationDataError,
  clearApplicationData,
  exportApplicationData,
  listApplicationData,
  readApplicationData,
  readGameSave,
  writeApplicationData,
  writeGameSave,
} from './application-data.ts';
export type {
  PersonalEntry,
  PersonalEntryAnnotationWrite,
  PersonalEntryFieldChange,
  PersonalEntryGuard,
  PersonalEntryObservation,
  PersonalEntryPrivacy,
  PersonalEntryPrivacyValue,
  PersonalEntrySourceAdmission,
  PersonalEntrySourceCorrection,
  PersonalEntryTimestampValue,
  PersonalEntryTimestamp,
  PersonalEntryTimestampInput,
} from './kernel/library/entry-personal-model';
export type { DiaryOccurrence, DiaryPage, DiaryQuery, DiarySubject } from './kernel/library/diary-model';
export type {
  EntryAnnotationCorrectionItem,
  EntryAnnotationOperation as EntryAnnotationCorrectionOperation,
  EntryAnnotationCorrectionPage,
  EntryAnnotationCorrectionSelection,
} from './kernel/library/entry-annotation-correction';
export type {
  WatchManagementAdvice,
  WatchManagementActions,
  WatchManagementCommand,
  WatchManagementItem,
  WatchManagementKind,
  WatchManagementPage,
  WatchManagementViewer,
} from './kernel/content/schemas';
export type { PreferencePage, PreferencePageAction, PreferencePageKind } from './kernel/access/preferences';
export type {
  RealmClaimApprovalAdvice as RealmClaimReviewApprovalAdvice,
  RealmClaimantPresentation as RealmClaimReviewClaimant,
  RealmClaimReviewInspection,
  RealmClaimReviewItem,
  RealmClaimReviewPage,
  RealmClaimReviewPresentation,
} from './kernel/community/realm-claim-review';
export type RealmPublicationPreparation = Static<typeof PublicationPreparationSchema>;
export type PublicationCommand = RealmPublicationPreparation['commands']['publish'];
/** Exact activation progress from Content's emitted schema; ready still requires the activate command. */
export type HostedPublicationActivationProgress = Static<ReturnType<typeof HostedPublicationActivationProgressSchema>>;
type AnnotationCorrectionRoute = Routes['libraryEntryAnnotationCorrections'];
export type EntryAnnotationCorrectionInput = AnnotationCorrectionRoute['post']['body'];
export type EntryAnnotationCorrectionCancelResult =
  AnnotationCorrectionRoute[':reviewId']['cancel']['post']['response'][200];
export type {
  BangumiChoice,
  BangumiOutcome,
  BangumiReview,
  BangumiScoreChoice,
  BangumiScoreCurrentVote,
  BangumiScoreOutcome,
  BangumiScoreReview,
  BangumiScoreSelection,
} from './kernel/library/list-import-bangumi-model.ts';
export type { BangumiTag, BangumiTagPage } from './kernel/library/list-import-bangumi-label-model.ts';
export type {
  MalLabelOutcome,
  MalLabelReview,
  MalLabelSelection,
  MalTagEvidence,
} from './kernel/library/list-import-mal-tags.ts';

type NativePostHistoryPage = Routes['posts'][':id']['revisions']['get']['response'][200]['page'];
type Routes = KernelType['~Routes']['v1'];
type InstalledBuyerPaymentMethodRoutes = Routes extends { paymentMethods: infer Methods }
  ? Methods
  : BuyerPaymentMethodRoutes;
export type BuyerPaymentMethodList = InstalledBuyerPaymentMethodRoutes['get']['response'][200];
export type BuyerPaymentMethodSetup = InstalledBuyerPaymentMethodRoutes['setups']['post']['response'][200];
export type BuyerPaymentMethodRemoval = InstalledBuyerPaymentMethodRoutes[':id']['delete']['response'][200];
export type RealmClaimReviewOperation = Routes['realms'][':realmId']['claimRequests']['get'];
export type RealmClaimReviewQuery = RealmClaimReviewOperation['query'];
export type RatingQuestionDirectoryQuery = Routes['rating-questions']['get']['query'];
export type RatingQuestionDirectory = Routes['rating-questions']['get']['response'][200];
export type RatingQuestion = RatingQuestionDirectory['ratingQuestions'][number];
type AccountProfileRoute = Routes['accounts'][':accountId']['profile']['get'];
export type AccountProfileResponse = AccountProfileRoute['response'][200];
export type AccountProfile = AccountProfileResponse['profile'];
export type AccountAvatar = NonNullable<AccountProfile['avatar']>;
type ManagedAccountsRoute = Routes['me']['managedAccounts']['get'];
export type ManagedAccountsPage = ManagedAccountsRoute['response'][200];
export type ManagedAccountOrganization = ManagedAccountsPage['organizations']['items'][number];
export type ManagedAccountResponsibility = ManagedAccountsPage['responsibilities']['items'][number];
type QuestionLabelHistoryResponse = Routes['rating-questions'][':questionId']['labels']['get']['response'][200];

export type QuestionLabel = QuestionLabelHistoryResponse['labels'][number];
export type QuestionLabelHistory = QuestionLabelHistoryResponse;
type BanReviewRoute = Routes['realms'][':realmId']['bans']['get'];
export type BanReviewPageQuery = BanReviewRoute['query'];
export type BanReviewPage = BanReviewRoute['response'][200];
export type BanReviewPageItem = BanReviewPage['items'][number];
export type BanReviewIdentity = BanReviewPageItem['account'];
type QuestionManagementRoute = Routes['realms'][':realmId']['rating-questions']['management']['get'];
export type QuestionManagementQuery = QuestionManagementRoute['query'];
export type QuestionManagementPage = QuestionManagementRoute['response'][200];
export type QuestionCreateResult = Routes['realms'][':realmId']['rating-questions']['post']['response'][201];
export type QuestionLifecycleResult = Routes['rating-questions'][':questionId']['$retire']['post']['response'][200];

/** Reuse each shared method's original declaration; retain every other mounted path and method. */
type SharedRoutes<Mounted, Original> = Original extends { body: unknown; response: unknown }
  ? Original
  : {
      [Path in keyof Mounted]: Path extends keyof Original
        ? SharedRoutes<Mounted[Path], Original[Path]>
        : Mounted[Path];
    };

// Many modules inherit subjectRoutes. Intersecting their repeated anonymous 422 unions grows exponentially.
type SubjectRoutes = SharedRoutes<
  Routes['subjects'] & ChapterDiscoveryRoutes & ChapterKindRoutes,
  ReturnType<typeof subjectRoutes>['~Routes']['v1']['subjects']
>;
type InstalledRealmRoutes = SharedRoutes<
  Routes['realms'] & CommunityPollDirectoryRoutes & RealmThreadTagRoutes,
  Routes['realms']
>;
type InstalledZoneRoutes = SharedRoutes<Routes['zones'] & ZoneSubjectListRoutes, Routes['zones']>;
// Fill only missing hosted methods from the emitted owner factory; mounted declarations always take precedence.
type HostedActivationRoutes = ReturnType<typeof hostedPublicationActivationRoutes>['~Routes']['v1']['hostedCatalogues'];
type InstalledHostedCatalogueRoutes = SharedRoutes<
  Routes['hostedCatalogues'] & HostedActivationRoutes,
  Routes['hostedCatalogues']
>;
type ProfileContributionSearchBinding = {
  ':accountId': {
    $searchContributions: {
      post: {
        body: {
          handle: string;
          view: 'posts' | 'comments' | 'discussion';
          text?: string;
          realmId?: string;
          limit?: number;
          cursor?: string;
        };
        params: { accountId: string };
        query: unknown;
        headers: unknown;
        response: {
          200: {
            hits: {
              id: string;
              threadId: string;
              postId: string;
              revisionId: string;
              kind: 'post' | 'comment' | 'discussion';
              title: string | null;
              createdAt: string;
              placeId: string;
            }[];
            next: string | null;
          };
          400: unknown;
          401: unknown;
          403: unknown;
          404: unknown;
          409: unknown;
          503: unknown;
        };
        error: never;
      };
    };
  };
};
// Prefer the native declaration after the Kernel client producer publishes this operation.
type InstalledAccountRoutes = '$searchContributions' extends keyof KnowledgeCollaboratorRoutes[':accountId']
  ? KnowledgeCollaboratorRoutes
  : KnowledgeCollaboratorRoutes & ProfileContributionSearchBinding;
// Use the shipped Kernel schema on the installed account methods until their next declaration emission.
type SidebarField = { sidebar: import('./kernel/access/sidebar-settings.ts').SidebarSettings | null };
type SidebarResponse = { response: { 200: SidebarField } };
type InstalledPreferenceRoutes =
  'sidebar' extends keyof InstalledAccountRoutes[':accountId']['preferences']['patch']['body']
    ? InstalledAccountRoutes
    : InstalledAccountRoutes & {
        ':accountId': {
          preferences: { get: SidebarResponse; patch: SidebarResponse & { body: Partial<SidebarField> } };
        };
      };
type ProfileContributionSearchCall = InstalledAccountRoutes[':accountId']['$searchContributions']['post'];
export type ProfileContributionSearchPage = ProfileContributionSearchCall['response'][200];
export type ProfileContributionSearchHit = ProfileContributionSearchPage['hits'][number];
/** Producer `ImportedPreview` from kernel definition-import; SharedRoutes yields to generated emission. */
export type ImportedPreview = {
  kind: PublicationDocumentKind;
  identity: PublicationIdentity | null;
  diagnostics: PublicationDiagnostic[];
  comparison: ReleaseComparison | ExtensionComparison | null;
  types: { id: string }[];
  current: EditorialHead | null;
  reconciliation: ActivationReconciliation | null;
  operations: PublicationOperations;
  document: Release | Extension | null;
};
type DefinitionImportRequest = {
  document: unknown;
  context?: string;
  expected_head?: number | null;
};
type DefinitionImportRoutes = {
  imports: {
    post: {
      body: DefinitionImportRequest;
      params: {};
      query: unknown;
      headers: unknown;
      response: {
        200: ImportedPreview;
        400: unknown;
        401: unknown;
        403: unknown;
        404: unknown;
        503: unknown;
      };
      error: never;
    };
  };
};
type InstalledDefinitionRoutes = SharedRoutes<Routes['definitions'] & DefinitionImportRoutes, Routes['definitions']>;

/** The two Follow reads share their FULL edge schema. Account filters use the live attribution kind. */
type FollowList = Routes['follows']['get'];
type FollowEdge = Routes['follows'][':targetId']['get']['response'][200]['follow'];
type FollowAccountKind = Extract<FollowEdge['target'], { kind: string }>['kind'];
type FollowRoutes = Omit<Routes['follows'], 'get'> & {
  get: Omit<FollowList, 'query' | 'response'> & {
    query: FollowList['query'] & { accountKind?: FollowAccountKind };
    response: Omit<FollowList['response'], 200> & {
      200: Omit<FollowList['response'][200], 'follows'> & { follows: FollowEdge[] };
    };
  };
};

// Eden derives the wire client from `~Routes`; the remaining Elysia generics
// describe server composition and are not part of the client's type surface.
type ClientApp = Elysia<
  KernelType['~Prefix'],
  'local',
  DefaultSingleton,
  { typebox: {}; error: [] },
  DefaultMetadata,
  {
    [Prefix in keyof KernelType['~Routes']]: Prefix extends 'v1'
      ? Omit<
          Routes,
          | 'copies'
          | 'follows'
          | 'conversations'
          | 'launcher'
          | 'subjects'
          | 'zones'
          | 'definitions'
          | 'feedItems'
          | 'hostedCatalogues'
          | 'knowledge'
          | 'accounts'
          | 'paymentMethods'
          | 'realms'
        > & {
          copies: import('./copy-contracts.ts').CopyRoutes<Routes['copies']>;
          follows: FollowRoutes;
          launcher: LauncherRegistryRoutes<Routes['launcher']>;
          subjects: SubjectRoutes;
          conversations: ConversationRoutes;
          realms: InstalledRealmRoutes;
          zones: InstalledZoneRoutes;
          definitions: InstalledDefinitionRoutes;
          feedItems: InstalledFeedRoutes;
          hostedCatalogues: InstalledHostedCatalogueRoutes;
          knowledge: KnowledgePortabilityRoutes<KnowledgeCollaborationRoutes>;
          accounts: ConversationAccounts<KnowledgePortabilityAccounts<InstalledPreferenceRoutes>>;
          paymentMethods: InstalledBuyerPaymentMethodRoutes;
        }
      : KernelType['~Routes'][Prefix];
  }
>;

/** Each group is derived from the complete mounted kernel, including routes contributed by other modules. */
type GeneratedKernelClient = ReturnType<typeof treaty<ClientApp>>['v1'];
type ReadingPageCall = ReturnType<ReturnType<GeneratedKernelClient['threads']>['reading-page']['get']>;
/** Response declared by the mounted thread reading route. */
export type ReadingPageResponse = NonNullable<Awaited<ReadingPageCall>['data']>;

type PublicationThreadsCall = ReturnType<ReturnType<GeneratedKernelClient['publication-places']>['threads']['get']>;
export type PublicationThreadsResponse = NonNullable<Awaited<PublicationThreadsCall>['data']>;

export type {
  OwnCountedVoteAccountObservation,
  OwnCountedVoteIdentity,
  OwnCountedVoteMeasurement,
  OwnCountedVoteObservation,
  OwnCountedVotePrepareResult,
  OwnCountedVotePreparedTarget,
  OwnCountedVotePreparation,
  OwnCountedVoteQuestionObservation,
  OwnCountedVoteReader,
  OwnCountedVoteReaderDependencies,
  OwnCountedVoteReadResult,
  OwnCountedVoteRequest,
  OwnCountedVoteResult,
  OwnCountedVoteRow,
  StandardRatingMeasurement,
} from './kernel/rating/own-votes-counted';
type LibraryExportRoute = Routes['libraryExports'][':id'];
export type LibraryExportStatus = LibraryExportRoute['get']['response'][200];
export type LibraryExportState = LibraryExportStatus['state'];
export type LibraryExportPage = LibraryExportRoute['pages']['get']['response'][200];

type SubjectsClient = Treaty.Sign<{ subjects: SubjectRoutes }>['subjects'];
type SubjectPath = ReturnType<SubjectsClient>;
// These aliases become usable only when the mounted declaration publisher installs the actual methods.
// No hand-maintained transport supplies a missing mounted route.
type ClassificationMethod<Verb extends string> = SubjectRoutes extends {
  ':id': { 'source-classifications': infer Methods };
}
  ? Methods extends Record<Verb, { post: infer Method }>
    ? Method
    : never
  : never;
type MethodBody<Method> = Method extends { body: infer Body } ? Body : never;
type MethodResult<Method> = Method extends { response: { 200: infer Result } } ? Result : never;
export type SourceClassificationBatchInput = MethodBody<ClassificationMethod<'$read'>>;
export type SourceClassificationBatch = MethodResult<ClassificationMethod<'$read'>>;
export type SourceClassificationPutInput = MethodBody<ClassificationMethod<'$put'>>;
export type SourceClassificationPutResult = MethodResult<ClassificationMethod<'$put'>>;
export type SourceClassificationClearInput = MethodBody<ClassificationMethod<'$clear'>>;
export type SourceClassificationClearResult = MethodResult<ClassificationMethod<'$clear'>>;

export type KernelClient = GeneratedKernelClient;
type StaffAuditGet = ClientApp['~Routes']['v1']['platform']['staff']['audit']['get'];
export type StaffAuditPage = StaffAuditGet['response'][200];
export type StaffAuditQuery = StaffAuditGet['query'];
export { COPY_CONDITION_VALUES } from './copy-contracts.ts';
export type {
  CopyPlatformFields,
  CopyConditionChoice,
  CopyConditionDisplay,
  CopyConditionEditing,
  CopyConditionPatch,
  CopyConditionPresentation,
  CopyConditionValue,
  CopyInventoryOptions,
} from './copy-contracts.ts';

/** Loan contracts read the generated copy-loans route, so Web and package consumers share one union. */
type CopyLoansRoute = GeneratedKernelClient['copy-loans'];
export type LoanPage = NonNullable<Awaited<ReturnType<CopyLoansRoute['get']>>['data']>;
export type Loan = LoanPage['items'][number]['loan'];
export type LoanFilter = NonNullable<NonNullable<NonNullable<Parameters<CopyLoansRoute['get']>[0]>['query']>['filter']>;
export type LoanWrite = Parameters<CopyLoansRoute['post']>[0];
export type LoanMutation = NonNullable<Awaited<ReturnType<CopyLoansRoute['post']>>['data']>;
export type ContributedPostEntry = Routes['posts'][':id']['get']['response'][200]['post'];
export type PostHistoryPage = NativePostHistoryPage;
export type ModerationDecisionPage = Static<ReturnType<typeof DecisionPageSchema>>;
export type DecisionPageAppeal = NonNullable<ModerationDecisionPage['appeal']>;
export type DecisionPageAppealAdvice = ModerationDecisionPage['viewer']['appeal'];
export type DecisionPageTargetContext = ModerationDecisionPage['targetContext'];
type NoticeInboxClient = ReturnType<KernelClient['accounts']>['notifications'];
type NoticeInboxRead = Awaited<ReturnType<NoticeInboxClient['get']>>;
type UnreadNoticeRead = Awaited<ReturnType<NoticeInboxClient['count']['get']>>;
export type NoticeInboxPage = NonNullable<NoticeInboxRead['data']>;
export type NoticeInboxItem = NoticeInboxPage['items'][number];
export type UnreadNoticeSummary = NonNullable<UnreadNoticeRead['data']>;
export type { InboxSelection as InboxNoticeSelection } from './kernel/content/notice-inbox.ts';
export type KernelSubjectsClient = Omit<SubjectsClient, keyof Function> &
  ((...args: Parameters<SubjectsClient>) => SubjectPath);
type MountedSubjectRead = SubjectRoutes[':id']['get']['response'][200];
export type SubjectReadQuery = SubjectRoutes[':id']['get']['query'];
export type SubjectRead = MountedSubjectRead;
type PagesReadCall = ReturnType<GeneratedKernelClient['pages']['$read']['post']>;
export type SubjectPageResponse = NonNullable<Awaited<PagesReadCall>['data']>;
type MountedSubjectLinksResponse = SubjectRoutes[':id']['links']['get']['response'][200];
export type SubjectLinksQuery = SubjectRoutes[':id']['links']['get']['query'];
export type SubjectLinksResponse = MountedSubjectLinksResponse;
export type WorkReleaseCards = NonNullable<SubjectLinksResponse['workReleaseCards']>;
export type WorkReleaseCard = Extract<WorkReleaseCards, { state: 'available' }>['cards'][number];
export type WorkReleaseCardProperty = keyof WorkReleaseCard['fields'];
export type WorkReleaseCardField = WorkReleaseCard['fields'][WorkReleaseCardProperty];

type SubjectSourceStatisticsRoute = Routes['subjects'][':id']['source-statistics'];
export type SourceStatisticListResponse = SubjectSourceStatisticsRoute['get']['response'][200];
export type SourceStatistic = SourceStatisticListResponse[number];
export type SourceStatisticWriteInput = SubjectSourceStatisticsRoute[':source']['put']['body'];
export type SourceStatisticWriteResult = SubjectSourceStatisticsRoute[':source']['put']['response'][200];
export type SourceStatisticClearInput = SubjectSourceStatisticsRoute[':source']['$clear']['post']['body'];
export type SourceStatisticClearResult = SubjectSourceStatisticsRoute[':source']['$clear']['post']['response'][204];
export type SourceStatisticFigures = NonNullable<SourceStatistic['figures']>;

type MountedFeedPage = Routes['feedItems']['get']['response'][200];
// Content's portable feed contract can leave owner-composed fields unknown. Reuse their public owner
// contracts only while the mounted response is unknown; concrete mounted declarations take precedence.
type FeedOwnerSummary<Row> = Row extends { summary: infer Summary extends { card: unknown } }
  ? Omit<Row, 'summary'> & {
      summary: Omit<Summary, 'card'> & {
        card: unknown extends Summary['card'] ? LibraryCollectionDiscoveryCard : Summary['card'];
      };
    }
  : Row;
/** Home and Following share mounted feed rows and their owner-composed serializable facts. */
export type FeedPage = Omit<MountedFeedPage, 'feedItems' | 'viewerPersonalActions'> &
  Readonly<{
    feedItems: readonly FeedOwnerSummary<MountedFeedPage['feedItems'][number]>[];
    viewerPersonalActions?: unknown extends MountedFeedPage['viewerPersonalActions']
      ? ViewerPersonalActionsPage
      : MountedFeedPage['viewerPersonalActions'];
  }>;
type MountedFeedRead = Routes['feedItems']['get'];
type InstalledFeedRoutes = Omit<Routes['feedItems'], 'get'> & {
  get: Omit<MountedFeedRead, 'response'> & {
    response: Omit<MountedFeedRead['response'], 200> & { 200: FeedPage };
  };
};
/** Home and Following share the installed feedItems response declaration. */
export type FeedItem = FeedPage['feedItems'][number];
export type FeedContentItem = Extract<FeedItem, { source: 'following'; key: { owner: 'content' } }>;

type RealmHomeCall = ReturnType<ReturnType<GeneratedKernelClient['realms']>['home']['get']>;
export type RealmHomePage = NonNullable<Awaited<RealmHomeCall>['data']>;
export type RealmHomeViewer = RealmHomePage['viewer'];
export type RealmHomeActions = RealmHomePage['actions'];

export const SESSION_HEADER: typeof KernelSessionHeader = 'rezics-session-token';

export type KernelClientOptions = {
  /** Fetch implementation used for requests. */
  fetch?: typeof fetch;
  /** Additional headers sent with each request. */
  headers?: Record<string, string>;
  /** Session token to send with the first request. */
  session?: string;
  /** Called when the kernel returns a different session token. */
  onSession?: (token: string) => void;
};

/** Creates one viewer's client and keeps its session token so the viewer's reads see its own writes. */
export function createKernelClient(origin: string, options: KernelClientOptions = {}): KernelClient {
  let session = options.session;
  const fetcher = options.fetch ?? globalThis.fetch;
  const rawBody = Symbol('native-raw-body');
  const config = {
    // Eden calls this hook before and after serialization. Keep a top-level Blob request-local:
    // its JSON serializer would otherwise replace the original file bytes with {}.
    onRequest(_path: string, request: RequestInit & { [rawBody]?: Blob }) {
      const body = request[rawBody] ?? (request.body instanceof Blob ? request.body : undefined);
      if (body === undefined) return;
      return {
        [rawBody]: body,
        body,
        headers: { 'content-type': body.type || 'application/octet-stream' },
      };
    },
    fetcher: ((input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const path = url.pathname.replace(/\/\$([a-z][A-Za-z0-9]*)$/, ':$1');
      if (path === url.pathname) return fetcher(input, init);
      url.pathname = path;
      return fetcher(input instanceof Request ? new Request(url, input) : url.href, init);
    }) as typeof fetch,
    parseDate: false,
    headers: () => ({
      ...options.headers,
      ...(session === undefined ? {} : { [SESSION_HEADER]: session }),
    }),
    onResponse(response: Response) {
      const token = response.headers.get(SESSION_HEADER);
      if (token !== null && token !== session) {
        session = token;
        options.onSession?.(token);
      }
    },
  };
  // Eden fabricates a callable route for any property, including Promise resolution's
  // "then". Returning this client from an async reader must settle without a request.
  return new Proxy(treaty<ClientApp>(origin, config).v1, {
    get(target, property, receiver) {
      return property === 'then' ? undefined : Reflect.get(target, property, receiver);
    },
  });
}

export type QuestionLabelInput = Routes['rating-questions'][':questionId']['label']['put']['body'];
export type QuestionLabelResult = Routes['rating-questions'][':questionId']['label']['put']['response'][200];
export type QuestionLabelHistoryQuery = Routes['rating-questions'][':questionId']['labels']['get']['query'];
type ClassificationBallotOwnPageRoute = Routes['me']['classification-assessments']['get'];
export type ClassificationBallotOwnPageQuery = ClassificationBallotOwnPageRoute['query'];
export type ClassificationBallotOwnPage = ClassificationBallotOwnPageRoute['response'][200];
export type ClassificationBallotOwnPageItem = ClassificationBallotOwnPage['items'][number];

export {
  reviewedPersonRequests,
  reviewedPersonMergeInput,
  isReviewedPersonSource,
  isReviewedPersonEndpoint,
  identityOperationLocation,
  identityOperationId,
} from './reviewed-person-identity.ts';
export type {
  ReviewedPersonEndpoint,
  ReviewedPersonSource,
  ReviewedPersonRead,
  ReviewedPersonMerge,
  ReviewedPersonAdmission,
  ReviewedPersonOperation,
} from './reviewed-person-identity.ts';
export type SubjectIdentityOperationRoutes = Routes['subjectIdentityOperations'];
export type SubjectIdentityOperationRead = SubjectIdentityOperationRoutes[':id']['get']['response'][200];
export type SubjectIdentityOperation = SubjectIdentityOperationRead['operation'];
export type SubjectIdentityOperationAdmission = SubjectRoutes['$merge']['post']['response'][202];
export type { ZoneSubjectListRoutes } from './kernel/zones/subjects.ts';

export type OwnVotesPage = Routes['me']['rating-votes']['get']['response'][200];
export type OwnVoteEntry = OwnVotesPage['votes'][number];
export type OwnVoteActions = OwnVoteEntry['actions'];
export type VoteRead = Routes['subjects'][':id']['ratings'][':questionId']['vote']['get']['response'][200];
export type PublicFigureRead = Routes['subjects'][':id']['figure']['get']['response'][200]['figure'];
type RatingQuestionReadCall = ReturnType<ReturnType<KernelClient['rating-questions']>['get']>;
export type RatingQuestionRead = NonNullable<Awaited<RatingQuestionReadCall>['data']>;

export { paths, PathError } from './paths.ts';
export * from '@rezics/operations/paths';
