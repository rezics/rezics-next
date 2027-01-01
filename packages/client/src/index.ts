export type {
  PublishingAction,
  PublishingAs,
  PublishingGrant,
  PublishingGrantInput,
  PublishingRecipient,
} from '@rezics/access';
export {
  bookGiveawayAccess,
  sendBookGiveaway,
  type BookGiveawayPage,
  type BookGiveaway,
  type BookGiveawayCommand,
  type BookGiveawayDownload,
} from './book-giveaways.ts';
export { createLibraryReader, LibraryRequestError } from './library-resources.ts';
export {
  libraryOffers,
  sellerSummary,
  scheduledShopPrice,
  wishRows,
  wishlistPrices,
  priceDrops,
  type WishPrice,
} from './asset-prices.ts';
export type {
  AssetWorkspacePage,
  AssetWorkspaceRecord,
  AssetWorkspaceCommand,
  AssetWorkspaceFilter,
  AssetWorkspaceRead,
  AssetWorkspaceUpload,
  AssetWorkspaceReceipt,
} from './asset-workspace.ts';
import { treaty } from '@elysia/eden';
import { SESSION_HEADER } from '@rezics/operations/protocol';
export { SESSION_HEADER };
export { readSubjectProposalStatus } from './proposal-status.ts';
export { decodeKernelFailure, parseRetryAfterDeadline, type KernelFailure, type KernelProblem } from './problem.ts';
export type { ProblemCode, ProblemDocument, FieldError, FieldErrorCode } from '@rezics/operations/problem';
import type { ClientKernel as KernelType } from './kernel/http/kernel.ts';
import type { ZoneDirectoryPage } from './models.ts';
export type * from './models.ts';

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
  listPrivateFilePage,
  listPrivateFiles,
  uploadPrivateFileChunk,
  type PrivateFileInput,
  type PrivateFileSnapshot,
  type PrivateFileList,
  type PrivateFilePage,
} from './private-files.ts';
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
type PublicDiscussionDirectory = Routes['realms'][':realmId'];
export type ManagedDiscussionSearchInput = PublicDiscussionDirectory['discussionSearch']['post']['body'];
export type SelectionSearchPage = PublicDiscussionDirectory['discussionSearch']['post']['response'][200];
export type PublicDiscussionClassificationsQuery =
  PublicDiscussionDirectory['publicDiscussionClassifications']['get']['query'];
export type PublicDiscussionClassificationsPage =
  PublicDiscussionDirectory['publicDiscussionClassifications']['get']['response'][200];
export type PublicDiscussionSubjectsQuery = PublicDiscussionDirectory['publicDiscussionSubjects']['get']['query'];
export type PublicDiscussionSubjectsPage =
  PublicDiscussionDirectory['publicDiscussionSubjects']['get']['response'][200];
export type PublicDiscussionLabelsPage =
  PublicDiscussionDirectory['publicDiscussionLabels'][':threadId']['get']['response'][200];
type DiscussionLinks = PublicDiscussionDirectory['discussionLinks'][':threadId'];
export type DiscussionLinksPage = DiscussionLinks['get']['response'][200];
export type DiscussionLinkInput = DiscussionLinks['put']['body'];
type DiscussionClassificationRoutes = Routes['realms'][':realmId']['discussionClassifications'];
export type DiscussionClassificationsQuery = DiscussionClassificationRoutes['get']['query'];
export type DiscussionClassificationsPage = DiscussionClassificationRoutes['get']['response'][200];
export type DiscussionFieldsInput = Routes['realms'][':realmId']['discussionFields']['put']['body'];
export type DiscussionAssignmentInput = DiscussionClassificationRoutes[':threadId']['put']['body'];
type RealmDiscussionSubjectsRead = Routes['realms'][':realmId']['discussionSubjects']['get'];
export type RealmDiscussionSubjectsQuery = RealmDiscussionSubjectsRead['query'];
export type RealmDiscussionSubjectsPage = RealmDiscussionSubjectsRead['response'][200];
export type { ClientKernel as Kernel } from './kernel/http/kernel.ts';
export { ENABLED_CONTENT_VOTES, isEnabledContentVote } from './kernel/content/contract/bounds.ts';
export { zoneCollections, zoneReadPage, zoneSubjects } from './zones.ts';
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
export {
  arrangeSources,
  defaultSidebar,
  isSidebarPath,
  placement,
  sidebarPinLimit,
  sourcePreset,
} from './feed-layout.ts';
export {
  decodePreferenceAdvice,
  decodePreferencePage,
  decodePreferenceShelfAdvice,
  decodePreferenceValues,
  PREFERENCE_READING_DEFAULTS,
  PREFERENCE_SHELF_BOOK_ACTIONS,
  PREFERENCE_SHELF_LIMITS,
  type PreferenceActionAdvice,
  type PreferencePageAdvice,
  type PreferencePageValues,
  type PreferenceReadingPage,
  type PreferenceShelfAdvice,
  type PreferenceSpoilerLevel,
  type PreferenceSuitability,
} from './preference-page.ts';
export {
  bookShelfSearch,
  feedEventsBySource,
  isSidebarSettings,
  type SidebarSettings,
} from './kernel/access/sidebar-settings.ts';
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
export type RealmPublicationPreparation =
  Routes['realms'][':realmId']['publications'][':subjectId']['preparation']['get']['response'][200]['preparation'];
export type PublicationCommand = RealmPublicationPreparation['commands']['publish'];
export {
  hostedOccurrenceId,
  hostedReleaseReadiness,
  manuscriptBlockChanges,
  validHostedActivation,
  validManuscriptOrder,
} from './hosted-book.ts';
export type HostedPublicationPreparationProgress =
  Routes['hostedCatalogues'][':id']['publicationPreparations'][':stageId']['$progress']['post']['response'][200];
/** Exact activation progress from Content's emitted schema; ready still requires the activate command. */
export type HostedPublicationActivationProgress =
  Routes['hostedCatalogues'][':id']['publicationPreparations'][':stageId']['$activate']['post']['response'][200];
type AnnotationCorrectionRoute = Routes['libraryEntryAnnotationCorrections'];
export type EntryAnnotationCorrectionInput = AnnotationCorrectionRoute['post']['body'];
export type EntryAnnotationCorrectionCancelResult =
  AnnotationCorrectionRoute[':reviewId']['cancel']['post']['response'][200];

type NativePostHistoryPage = Routes['posts'][':id']['revisions']['get']['response'][200]['page'];
type Routes = KernelType['~Routes']['v1'];
type PaymentMethods = Routes['paymentMethods'];
export type BuyerPaymentMethodList = PaymentMethods['get']['response'][200];
export type BuyerPaymentMethodSetup = PaymentMethods['setups']['post']['response'][200];
export type BuyerPaymentMethodRemoval = PaymentMethods[':id']['delete']['response'][200];
export type RealmClaimReviewOperation = Routes['realms'][':realmId']['claimRequests']['get'];
export type RealmClaimReviewQuery = RealmClaimReviewOperation['query'];
export type RatingQuestionDirectoryQuery = Routes['rating-questions']['get']['query'];
export type RatingQuestionDirectory = Routes['rating-questions']['get']['response'][200];
export type RatingQuestion = RatingQuestionDirectory['ratingQuestions'][number];
export type WorkQuestionDirectoryQuery = Routes['rating-questions']['work']['get']['query'];
export type WorkQuestionDirectory = Routes['rating-questions']['work']['get']['response'][200];
export type RealmLabels = Routes['realms']['$labels']['post']['response'][200];
type AccountProfileRoute = Routes['accounts'][':accountId']['profile']['get'];
export type AccountProfileResponse = AccountProfileRoute['response'][200];
export type AccountProfile = AccountProfileResponse['profile'];
export type AccountAvatar = NonNullable<AccountProfile['avatar']>;
/** Preserve the public projection separately from the account's private management records. */
export type AgentClaimPage = Routes['accounts'][':accountId']['agent-claims']['get']['response'][200];
export type AgentClaim = AgentClaimPage['claims'][number];
export type PublicAgentClaimPage = Routes['public-agent-claims']['get']['response'][200];
export type PublicAgentClaim = PublicAgentClaimPage['claims'][number];
type ExternalIdentities = Routes['accounts'][':accountId']['external-identities'];
export type ExternalIdentityStatus = ExternalIdentities['get']['response'][200];
export type ExternalContributionPage = ExternalIdentities[':linkId']['contributions']['get']['response'][200];
export type ExternalContribution = ExternalContributionPage['items'][number];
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

type SubjectRoutes = Routes['subjects'];
type ProfileContributionSearchCall = Routes['accounts'][':accountId']['$searchContributions']['post'];
export type ProfileContributionSearchPage = ProfileContributionSearchCall['response'][200];
export type ProfileContributionSearchHit = ProfileContributionSearchPage['hits'][number];
export type ImportedPreview = Routes['definitions']['imports']['post']['response'][200];

export type KernelClient = ReturnType<typeof treaty<KernelType>>['v1'];
type ReadingPageCall = ReturnType<ReturnType<KernelClient['threads']>['reading-page']['get']>;
/** Response declared by the mounted thread reading route. */
export type ReadingPageResponse = NonNullable<Awaited<ReadingPageCall>['data']>;

type PublicationThreadsCall = ReturnType<ReturnType<KernelClient['publication-places']>['threads']['get']>;
export type PublicationThreadsResponse = NonNullable<Awaited<PublicationThreadsCall>['data']>;

type LibraryExportRoute = Routes['libraryExports'][':id'];
export type LibraryExportStatus = LibraryExportRoute['get']['response'][200];
export type LibraryExportState = LibraryExportStatus['state'];
export type LibraryExportPage = LibraryExportRoute['pages']['get']['response'][200];

type SubjectsClient = KernelClient['subjects'];
type SubjectPath = ReturnType<SubjectsClient>;
type Classifications = SubjectRoutes[':id']['source-classifications'];
export type SourceClassificationBatchInput = Classifications['$read']['post']['body'];
export type SourceClassificationBatch = Classifications['$read']['post']['response'][200];
export type SourceClassificationPutInput = Classifications['$put']['post']['body'];
export type SourceClassificationPutResult = Classifications['$put']['post']['response'][200];
export type SourceClassificationClearInput = Classifications['$clear']['post']['body'];
export type SourceClassificationClearResult = Classifications['$clear']['post']['response'][200];

type StaffAuditGet = Routes['platform']['staff']['audit']['get'];
export type StaffAuditPage = StaffAuditGet['response'][200];
export type StaffAuditQuery = StaffAuditGet['query'];
export { COPY_CONDITION_VALUES } from './copy-contracts.ts';
export type {
  CopyPlatformFields,
  CopyPurchase,
  CopyConditionChoice,
  CopyConditionEditing,
  CopyConditionPresentation,
  CopyInventoryOptions,
} from './copy-contracts.ts';

/** Loan contracts read the generated copy-loans route, so Web and package consumers share one union. */
type CopyLoansRoute = KernelClient['copy-loans'];
export type LoanPage = NonNullable<Awaited<ReturnType<CopyLoansRoute['get']>>['data']>;
export type Loan = LoanPage['items'][number]['loan'];
export type LoanFilter = NonNullable<NonNullable<NonNullable<Parameters<CopyLoansRoute['get']>[0]>['query']>['filter']>;
export type LoanWrite = Parameters<CopyLoansRoute['post']>[0];
export type LoanMutation = NonNullable<Awaited<ReturnType<CopyLoansRoute['post']>>['data']>;
export type ContributedPostEntry = Routes['posts'][':id']['get']['response'][200]['post'];
export type PostHistoryPage = NativePostHistoryPage;
export type ModerationDecisionPage = Routes['moderation-decisions'][':id']['get']['response'][200];
export type DecisionPageAppeal = NonNullable<ModerationDecisionPage['appeal']>;
export type DecisionPageAppealAdvice = ModerationDecisionPage['viewer']['appeal'];
export type DecisionPageTargetContext = ModerationDecisionPage['targetContext'];
type NoticeInboxClient = ReturnType<KernelClient['accounts']>['notifications'];
type NoticeInboxRead = Awaited<ReturnType<NoticeInboxClient['get']>>;
type UnreadNoticeRead = Awaited<ReturnType<NoticeInboxClient['count']['get']>>;
export type NoticeInboxPage = NonNullable<NoticeInboxRead['data']>;
export type NoticeInboxItem = NoticeInboxPage['items'][number];
export type UnreadNoticeSummary = NonNullable<UnreadNoticeRead['data']>;
export type KernelSubjectsClient = Omit<SubjectsClient, keyof Function> &
  ((...args: Parameters<SubjectsClient>) => SubjectPath);
type MountedSubjectRead = SubjectRoutes[':id']['get']['response'][200];
export type SubjectReadQuery = SubjectRoutes[':id']['get']['query'];
export type SubjectRead = MountedSubjectRead;
export type SubjectRevisionDetail = SubjectRoutes[':id']['revisions'][':revision']['get']['response'][200];
export { exactSubjectRevision, subjectRevisionSummary } from './subject-revisions.ts';
export type SubjectFacetRequest = SubjectRoutes['$facets']['post']['body'];
export type SubjectFacetPage = SubjectRoutes['$facets']['post']['response'][200];
export { isSubjectFacetPage } from './subject-facets.ts';
export type SubjectMembersQuery = SubjectRoutes[':id']['members']['get']['query'];
export type SubjectMembersResponse = SubjectRoutes[':id']['members']['get']['response'][200];
export type SubjectMember = SubjectMembersResponse['members'][number];
type PagesReadCall = ReturnType<KernelClient['pages']['$read']['post']>;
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

export type FeedPage = Routes['feedItems']['get']['response'][200];
export type FeedItem = FeedPage['feedItems'][number];
export type FeedContentItem = Extract<FeedItem, { source: 'following'; key: { owner: 'content' } }>;

type RealmRoutes = Routes['realms'][':realmId'];
type RealmAdmissions = RealmRoutes['admissions'];
export type RealmPreview = RealmRoutes['preview']['get']['response'][200];
export type RealmOwnAdmission = RealmAdmissions['me']['get']['response'][200];
export type RealmAdmissionPage = RealmAdmissions['get']['response'][200];
export type RealmAdmissionCommand = RealmAdmissions['me']['post']['body'] | RealmAdmissions['post']['body'];
export type RealmAdmissionReceipt = RealmAdmissions['post']['response'][200];

type RealmHomeCall = ReturnType<ReturnType<KernelClient['realms']>['home']['get']>;
export type RealmHomePage = NonNullable<Awaited<RealmHomeCall>['data']>;
export type RealmHomeViewer = RealmHomePage['viewer'];
export type RealmHomeActions = RealmHomePage['actions'];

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
  return new Proxy(treaty<KernelType>(origin, config).v1, {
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
export type ZoneSubjectListRoutes = { ':id': Pick<Routes['zones'][':id'], 'subjects'> };

type PersonalQuestions = Routes['me']['rating-questions'];
export type PersonalQuestionPage = PersonalQuestions['get']['response'][200];
export type PersonalDirectoryInput = PersonalQuestions['$directory']['post']['body'];
export type PersonalDirectoryPage = PersonalQuestions['$directory']['post']['response'][200];
export type PersonalDefinition = PersonalDirectoryPage['questions'][number];
export type PersonalAnswersInput = PersonalQuestions['$answers']['post']['body'];
export type PersonalAnswersPage = PersonalQuestions['$answers']['post']['response'][200];
export type PersonalAnswer = PersonalAnswersPage['answers'][number];
export type OwnVotesPage = Routes['me']['rating-votes']['get']['response'][200];
export type OwnVoteEntry = OwnVotesPage['votes'][number];
export type OwnVoteActions = OwnVoteEntry['actions'];
export type VoteRead = Routes['subjects'][':id']['ratings'][':questionId']['vote']['get']['response'][200];
export type PublicFigureRead = Routes['subjects'][':id']['figure']['get']['response'][200]['figure'];
type RatingQuestionReadCall = ReturnType<ReturnType<KernelClient['rating-questions']>['get']>;
export type RatingQuestionRead = NonNullable<Awaited<RatingQuestionReadCall>['data']>;

export { paths, PathError } from './paths.ts';
export * from '@rezics/operations/paths';
