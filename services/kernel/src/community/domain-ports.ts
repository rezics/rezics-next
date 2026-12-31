import type { Access, Resource } from '../request/access.ts';
import type { RealmHomeDiscussionDependencies, RealmHomeDiscussionReader } from '../content/realm-community.ts';
import type { CommandTransaction } from '../command/command.ts';

/** Community's cross-domain capabilities. Composition supplies the existing native values.
 * Type queries retain overloads, branded evidence and constructor identities without loading providers. */
export type CommunityDomainPorts = Readonly<{
  readNativeAccountStates: typeof import('../access/account-authority.ts').readNativeAccountStates;
  readPublicIdentities: typeof import('../access/account-data.ts').readPublicIdentities;
  readAccount: typeof import('../access/account-data.ts').readAccount;
  deadlineClient: typeof import('../access/authenticate.ts').deadlineClient;
  canShareDiscussionReadSnapshot: typeof import('../access/permission.ts').canShareDiscussionReadSnapshot;
  within: typeof import('../access/authenticate.ts').within;
  PLATFORM_RESOURCE: typeof import('../access/bootstrap-governance.ts').PLATFORM_RESOURCE;
  deriveAccess: (base: Access, overrides: Partial<Access>) => Access;
  declareRealmSubjectHistory: (
    tx: CommandTransaction,
    kind: string,
    subject: { accountId: string; accountRoute: number },
  ) => Promise<void>;
  accessCommandAttempt: typeof import('../access/command-admission.ts').accessCommandAttempt;
  admitGroup: typeof import('../access/gates/admission.ts').admitGroup;
  commandAccessContext: typeof import('../access/command-admission.ts').commandAccessContext;
  captureDurableInitiator: typeof import('../access/durable-initiator-capture.ts').captureDurableInitiator;
  durableInitiatorCommitment: typeof import('../access/durable-initiator-capture.ts').durableInitiatorCommitment;
  DurableInitiatorUnavailableError: typeof import('../access/durable-initiator.ts').DurableInitiatorUnavailableError;
  openLocatorWork: typeof import('../access/erasure.ts').openLocatorWork;
  completeLocatorWork: typeof import('../access/erasure.ts').completeLocatorWork;
  readErasureStatus: typeof import('../access/erasure.ts').readErasureStatus;
  acknowledgeErasure: typeof import('../access/erasure.ts').acknowledgeErasure;
  resolveRetention: typeof import('../access/erasure.ts').resolveRetention;
  recordLateErasureItem: typeof import('../access/erasure.ts').recordLateErasureItem;
  resolveLateErasureItem: typeof import('../access/erasure.ts').resolveLateErasureItem;
  resourceAuthorization: typeof import('../access/index.ts').resourceAuthorization;
  createResourcePublicEligibility: typeof import('../access/index.ts').createResourcePublicEligibility;
  createResourceCreationManifest: typeof import('../access/index.ts').createResourceCreationManifest;
  initializeResourceGrants: typeof import('../access/index.ts').initializeResourceGrants;
  parentCreationAuthorization: typeof import('../access/index.ts').parentCreationAuthorization;
  approveRealmClaim: typeof import('../access/index.ts').approveRealmClaim;
  normalizeHandle: typeof import('../access/lifecycle.ts').normalizeHandle;
  MEMBERSHIP_LIMIT: typeof import('../access/membership-inverse.ts').MEMBERSHIP_LIMIT;
  MembershipInverseIncompleteError: typeof import('../access/membership-inverse.ts').MembershipInverseIncompleteError;
  requireMembershipInverseReady: typeof import('../access/membership-inverse.ts').requireMembershipInverseReady;
  enqueueMembership: typeof import('../access/membership-work.ts').enqueueMembership;
  permissionEvidenceDeadline: typeof import('../access/permission.ts').permissionEvidenceDeadline;
  first: typeof import('../access/realm-membership-transition.ts').first;
  isRealmTransitionOpen: typeof import('../access/realm-membership-transition.ts').isRealmTransitionOpen;
  transitionParameters: typeof import('../access/realm-membership-transition.ts').transitionParameters;
  createRealmOwnershipCommands: typeof import('../access/realm-ownership.ts').createRealmOwnershipCommands;
  assertRealmOwnerMayLeave: typeof import('../access/realm-ownership.ts').assertRealmOwnerMayLeave;
  lockRealmOwnership: typeof import('../access/realm-ownership.ts').lockRealmOwnership;
  REALM_OWNER_ROLE: typeof import('../access/realm-ownership.ts').REALM_OWNER_ROLE;
  readRealmOwnerLeaveObservation: typeof import('../access/realm-ownership.ts').readRealmOwnerLeaveObservation;
  readRealmOwnershipRoles: typeof import('../access/realm-ownership.ts').readRealmOwnershipRoles;
  readAppliedRealmErasureSuccession: typeof import('../access/realm-ownership.ts').readAppliedRealmErasureSuccession;
  authorizeResource: typeof import('../access/resource-authorization.ts').resourceAuthorization;
  endResourceDenial: typeof import('../access/resource-denials.ts').endResourceDenial;
  recordResourceDenial: typeof import('../access/resource-denials.ts').recordResourceDenial;
  requireResourceCommand: typeof import('../access/resource-denials.ts').requireResourceCommand;
  ResourceAccessWriteDeniedError: typeof import('../access/resource-denials.ts').ResourceAccessWriteDeniedError;
  grantGroupRole: typeof import('../access/resource-group-grant.ts').grantGroupRole;
  readViewerActions: typeof import('../access/viewer-actions.ts').readViewerActions;
  platformRootAnchor: typeof import('../commerce/catalogue.ts').platformRootAnchor;
  createRealmPublicationPolicies: (tx: CommandTransaction, realm: Resource, title: string) => Promise<void>;
  prepareRealmRulesSelection: typeof import('../content/community-presentation-rules.ts').prepareRealmRulesSelection;
  rulesKey: typeof import('../content/community-presentation-rules.ts').rulesKey;
  readCommunityPresentations: typeof import('../content/community-presentation.ts').readCommunityPresentations;
  readDiscoveryOperation: typeof import('../content/discovery-mutation.ts').readDiscoveryOperation;
  readDiscoveryOutcome: typeof import('../content/discovery-mutation.ts').readDiscoveryOutcome;
  readDiscoverySource: typeof import('../content/discovery.ts').readDiscoverySource;
  prepareDiscoverySourceApply: typeof import('../content/discovery.ts').prepareDiscoverySourceApply;
  MediaUnavailableError: typeof import('../content/media.ts').MediaUnavailableError;
  eraseAccountNoticesPage: typeof import('../content/notices.ts').eraseAccountNoticesPage;
  ContentNotFoundError: typeof import('../content/reads.ts').ContentNotFoundError;
  readExactPublishedRulesForAuthoring: typeof import('../content/reads.ts').readExactPublishedRulesForAuthoring;
  readBoardPageActionEvidence: typeof import('../content/reads.ts').readBoardPageActionEvidence;
  readExactPublishedRules: typeof import('../content/reads.ts').readExactPublishedRules;
  createRealmHomeDiscussionObservationReader: (deps: RealmHomeDiscussionDependencies) => RealmHomeDiscussionReader;
  exactRealmPresentationImage: typeof import('../content/realm-media.ts').exactRealmPresentationImage;
  readRealmPresentationImages: typeof import('../content/realm-media.ts').readRealmPresentationImages;
  claimRealmPresentationMedia: typeof import('../content/realm-media.ts').claimRealmPresentationMedia;
  RealmMediaImageSchema: typeof import('../content/realm-media.ts').RealmPresentationImageSchema;
  ContentIdSchema: typeof import('../content/schemas.ts').ContentIdSchema;
  ContentRealmImageSchema: typeof import('../content/schemas.ts').RealmPresentationImageSchema;
  sitemapPageSchema: typeof import('../content/schemas.ts').sitemapPageSchema;
  idempotencyKeyOf: typeof import('../http/request.ts').idempotencyKeyOf;
  createFollowCommands: typeof import('../library/follows.ts').createFollowCommands;
  accessCheck: typeof import('../request/access.ts').accessCheck;
  accessCommandAuthorization: typeof import('../request/access.ts').accessCommandAuthorization;
  AuthenticationError: typeof import('../request/access.ts').AuthenticationError;
  prepareReadDecisions: typeof import('../request/access.ts').prepareReadDecisions;
  globalContextAnchor: typeof import('../semantic/context.ts').globalContextAnchor;
  subjectReadEligibility: typeof import('../semantic/eligibility.ts').subjectReadEligibility;
  SubjectRedirectError: typeof import('../semantic/merges.ts').SubjectRedirectError;
  withReadTransaction: typeof import('../semantic/read.ts').withReadTransaction;
  readSubjectReference: typeof import('../semantic/references.ts').readSubjectReference;
  readItemTypes: typeof import('../semantic/subject.ts').readItemTypes;
  loadRelatedIdentities: typeof import('../semantic/related-subject-read.ts').loadRelatedIdentities;
  readSubjectSummaryObservation: typeof import('../semantic/summaries.ts').readSubjectSummaryObservation;
}>;

export let readNativeAccountStates: CommunityDomainPorts['readNativeAccountStates'];
export let readPublicIdentities: CommunityDomainPorts['readPublicIdentities'];
export let readAccount: CommunityDomainPorts['readAccount'];
export let deadlineClient: CommunityDomainPorts['deadlineClient'];
export let canShareDiscussionReadSnapshot: CommunityDomainPorts['canShareDiscussionReadSnapshot'];
export let within: CommunityDomainPorts['within'];
export let PLATFORM_RESOURCE: CommunityDomainPorts['PLATFORM_RESOURCE'];
export let deriveAccess: CommunityDomainPorts['deriveAccess'];
export let declareRealmSubjectHistory: CommunityDomainPorts['declareRealmSubjectHistory'];
export let accessCommandAttempt: CommunityDomainPorts['accessCommandAttempt'];
export let admitGroup: CommunityDomainPorts['admitGroup'];
export let commandAccessContext: CommunityDomainPorts['commandAccessContext'];
export let captureDurableInitiator: CommunityDomainPorts['captureDurableInitiator'];
export let durableInitiatorCommitment: CommunityDomainPorts['durableInitiatorCommitment'];
export let DurableInitiatorUnavailableError: CommunityDomainPorts['DurableInitiatorUnavailableError'];
export let openLocatorWork: CommunityDomainPorts['openLocatorWork'];
export let completeLocatorWork: CommunityDomainPorts['completeLocatorWork'];
export let readErasureStatus: CommunityDomainPorts['readErasureStatus'];
export let acknowledgeErasure: CommunityDomainPorts['acknowledgeErasure'];
export let resolveRetention: CommunityDomainPorts['resolveRetention'];
export let recordLateErasureItem: CommunityDomainPorts['recordLateErasureItem'];
export let resolveLateErasureItem: CommunityDomainPorts['resolveLateErasureItem'];
export let resourceAuthorization: CommunityDomainPorts['resourceAuthorization'];
export let createResourcePublicEligibility: CommunityDomainPorts['createResourcePublicEligibility'];
export let createResourceCreationManifest: CommunityDomainPorts['createResourceCreationManifest'];
export let initializeResourceGrants: CommunityDomainPorts['initializeResourceGrants'];
export let parentCreationAuthorization: CommunityDomainPorts['parentCreationAuthorization'];
export let approveRealmClaim: CommunityDomainPorts['approveRealmClaim'];
export let normalizeHandle: CommunityDomainPorts['normalizeHandle'];
export let MEMBERSHIP_LIMIT: CommunityDomainPorts['MEMBERSHIP_LIMIT'];
export let MembershipInverseIncompleteError: CommunityDomainPorts['MembershipInverseIncompleteError'];
export let requireMembershipInverseReady: CommunityDomainPorts['requireMembershipInverseReady'];
export let enqueueMembership: CommunityDomainPorts['enqueueMembership'];
export let permissionEvidenceDeadline: CommunityDomainPorts['permissionEvidenceDeadline'];
export let first: CommunityDomainPorts['first'];
export let isRealmTransitionOpen: CommunityDomainPorts['isRealmTransitionOpen'];
export let transitionParameters: CommunityDomainPorts['transitionParameters'];
export let createRealmOwnershipCommands: CommunityDomainPorts['createRealmOwnershipCommands'];
export let assertRealmOwnerMayLeave: CommunityDomainPorts['assertRealmOwnerMayLeave'];
export let lockRealmOwnership: CommunityDomainPorts['lockRealmOwnership'];
export let REALM_OWNER_ROLE: CommunityDomainPorts['REALM_OWNER_ROLE'];
export let readRealmOwnerLeaveObservation: CommunityDomainPorts['readRealmOwnerLeaveObservation'];
export let readRealmOwnershipRoles: CommunityDomainPorts['readRealmOwnershipRoles'];
export let readAppliedRealmErasureSuccession: CommunityDomainPorts['readAppliedRealmErasureSuccession'];
export let authorizeResource: CommunityDomainPorts['authorizeResource'];
export let endResourceDenial: CommunityDomainPorts['endResourceDenial'];
export let recordResourceDenial: CommunityDomainPorts['recordResourceDenial'];
export let requireResourceCommand: CommunityDomainPorts['requireResourceCommand'];
export let ResourceAccessWriteDeniedError: CommunityDomainPorts['ResourceAccessWriteDeniedError'];
export let grantGroupRole: CommunityDomainPorts['grantGroupRole'];
export let readViewerActions: CommunityDomainPorts['readViewerActions'];
export let platformRootAnchor: CommunityDomainPorts['platformRootAnchor'];
export let createRealmPublicationPolicies: CommunityDomainPorts['createRealmPublicationPolicies'];
export let prepareRealmRulesSelection: CommunityDomainPorts['prepareRealmRulesSelection'];
export let rulesKey: CommunityDomainPorts['rulesKey'];
export let readCommunityPresentations: CommunityDomainPorts['readCommunityPresentations'];
export let readDiscoveryOperation: CommunityDomainPorts['readDiscoveryOperation'];
export let readDiscoveryOutcome: CommunityDomainPorts['readDiscoveryOutcome'];
export let readDiscoverySource: CommunityDomainPorts['readDiscoverySource'];
export let prepareDiscoverySourceApply: CommunityDomainPorts['prepareDiscoverySourceApply'];
export let MediaUnavailableError: CommunityDomainPorts['MediaUnavailableError'];
export let eraseAccountNoticesPage: CommunityDomainPorts['eraseAccountNoticesPage'];
export let ContentNotFoundError: CommunityDomainPorts['ContentNotFoundError'];
export let readExactPublishedRulesForAuthoring: CommunityDomainPorts['readExactPublishedRulesForAuthoring'];
export let readBoardPageActionEvidence: CommunityDomainPorts['readBoardPageActionEvidence'];
export let readExactPublishedRules: CommunityDomainPorts['readExactPublishedRules'];
export let createRealmHomeDiscussionObservationReader: CommunityDomainPorts['createRealmHomeDiscussionObservationReader'];
export let exactRealmPresentationImage: CommunityDomainPorts['exactRealmPresentationImage'];
export let readRealmPresentationImages: CommunityDomainPorts['readRealmPresentationImages'];
export let claimRealmPresentationMedia: CommunityDomainPorts['claimRealmPresentationMedia'];
export let RealmMediaImageSchema: CommunityDomainPorts['RealmMediaImageSchema'];
export let ContentIdSchema: CommunityDomainPorts['ContentIdSchema'];
export let ContentRealmImageSchema: CommunityDomainPorts['ContentRealmImageSchema'];
export let sitemapPageSchema: CommunityDomainPorts['sitemapPageSchema'];
export let idempotencyKeyOf: CommunityDomainPorts['idempotencyKeyOf'];
export let createFollowCommands: CommunityDomainPorts['createFollowCommands'];
export let accessCheck: CommunityDomainPorts['accessCheck'];
export let accessCommandAuthorization: CommunityDomainPorts['accessCommandAuthorization'];
export let AuthenticationError: CommunityDomainPorts['AuthenticationError'];
export let prepareReadDecisions: CommunityDomainPorts['prepareReadDecisions'];
export let globalContextAnchor: CommunityDomainPorts['globalContextAnchor'];
export let subjectReadEligibility: CommunityDomainPorts['subjectReadEligibility'];
export let SubjectRedirectError: CommunityDomainPorts['SubjectRedirectError'];
export let withReadTransaction: CommunityDomainPorts['withReadTransaction'];
export let readSubjectReference: CommunityDomainPorts['readSubjectReference'];
export let readItemTypes: CommunityDomainPorts['readItemTypes'];
export let loadRelatedIdentities: CommunityDomainPorts['loadRelatedIdentities'];
export let readSubjectSummaryObservation: CommunityDomainPorts['readSubjectSummaryObservation'];

/** Installed before HTTP handlers or workflows run; each binding is the owner's original value. */
export function bindCommunityDomainPorts(ports: CommunityDomainPorts): void {
  ({
    readNativeAccountStates,
    readPublicIdentities,
    readAccount,
    deadlineClient,
    canShareDiscussionReadSnapshot,
    within,
    PLATFORM_RESOURCE,
    deriveAccess,
    declareRealmSubjectHistory,
    accessCommandAttempt,
    admitGroup,
    commandAccessContext,
    captureDurableInitiator,
    durableInitiatorCommitment,
    DurableInitiatorUnavailableError,
    openLocatorWork,
    completeLocatorWork,
    readErasureStatus,
    acknowledgeErasure,
    resolveRetention,
    recordLateErasureItem,
    resolveLateErasureItem,
    resourceAuthorization,
    createResourcePublicEligibility,
    createResourceCreationManifest,
    initializeResourceGrants,
    parentCreationAuthorization,
    approveRealmClaim,
    normalizeHandle,
    MEMBERSHIP_LIMIT,
    MembershipInverseIncompleteError,
    requireMembershipInverseReady,
    enqueueMembership,
    permissionEvidenceDeadline,
    first,
    isRealmTransitionOpen,
    transitionParameters,
    createRealmOwnershipCommands,
    assertRealmOwnerMayLeave,
    lockRealmOwnership,
    REALM_OWNER_ROLE,
    readRealmOwnerLeaveObservation,
    readRealmOwnershipRoles,
    readAppliedRealmErasureSuccession,
    authorizeResource,
    endResourceDenial,
    recordResourceDenial,
    requireResourceCommand,
    ResourceAccessWriteDeniedError,
    grantGroupRole,
    readViewerActions,
    platformRootAnchor,
    createRealmPublicationPolicies,
    prepareRealmRulesSelection,
    rulesKey,
    readCommunityPresentations,
    readDiscoveryOperation,
    readDiscoveryOutcome,
    readDiscoverySource,
    prepareDiscoverySourceApply,
    MediaUnavailableError,
    eraseAccountNoticesPage,
    ContentNotFoundError,
    readExactPublishedRulesForAuthoring,
    readBoardPageActionEvidence,
    readExactPublishedRules,
    createRealmHomeDiscussionObservationReader,
    exactRealmPresentationImage,
    readRealmPresentationImages,
    claimRealmPresentationMedia,
    RealmMediaImageSchema,
    ContentIdSchema,
    ContentRealmImageSchema,
    sitemapPageSchema,
    idempotencyKeyOf,
    createFollowCommands,
    accessCheck,
    accessCommandAuthorization,
    AuthenticationError,
    prepareReadDecisions,
    globalContextAnchor,
    subjectReadEligibility,
    SubjectRedirectError,
    withReadTransaction,
    readSubjectReference,
    readItemTypes,
    loadRelatedIdentities,
    readSubjectSummaryObservation,
  } = ports);
}
