export type {
  AccessAccountActor,
  AccessActor,
  AccessAnonymousActor,
  AccessClock,
  AccessDeadline,
  AccessDecision,
  AccessDecisionOutcome,
  AccessIdentityExpiry,
  AccessIdentityIntent,
  AccessIdentityJobRef,
  AccessIdentityReceipt,
  AccessIdentityReceiptKind,
  AccessPool,
  AccessQueryClient,
  AccessQueryResult,
  AccessResourceRef,
} from './vocabulary.ts';
export { accessActorIdentity, isAccessAccountActor } from './vocabulary.ts';
export type {
  AccessWork,
  AccessWorkAxis,
  AccessWorkDeclaration,
  AccessWorkDimensions,
  OriginalWorkAxis,
} from './bounds.ts';
export {
  ACCESS_ANONYMOUS_PRINCIPAL_ID,
  ACCESS_AVATAR_BATCH_LIMIT,
  ACCESS_HANDLE_CLAIM_MAX,
  ACCESS_HANDLE_CLAIM_MIN,
  ACCESS_IDENTITY_OBSERVATION_MS,
  ACCESS_KIND_AUDIENCE_NATIVE_POINTS,
  ACCESS_KIND_AUDIENCE_STATEMENT_COUNT,
  ACCESS_MEMBERSHIP_INVERSE_LIMIT,
  ACCESS_PARTITION_COUNT,
  ACCESS_RESOURCE_PAGE_LIMIT,
  ACCESS_WORK_AXES,
  ACCESS_WORKFLOW_KEY_MAX,
  ACCESS_WORKFLOW_KEY_MIN,
  EMPTY_ACCESS_WORK,
  EMPTY_ACCESS_WORK_DIMENSIONS,
  IDENTITY_ORIGINAL_DEADLINE_MS,
  ORIGINAL_WORK_AXES,
} from './bounds.ts';
export {
  HANDLE_CLAIM_PATTERN,
  HANDLE_LOOKUP_PATTERN,
  RESERVED_HANDLES,
  isClaimHandle,
  isReservedHandle,
} from './handle.ts';
export { RealmClaimDeniedError } from './realm-claim.ts';
export {
  HOSTED_MEDIA_EXPOSURE_GROUPS,
  INTERACTIVE_POST_SCOPES,
  isInteractivePostGate,
  type HostedMediaAuthorityAction,
  type InteractivePostGate,
  type MusicAuthorityAction,
  type VideoAuthorityAction,
} from './hosted-media.ts';
export type {
  AccessApplication,
  AccessApplicationPorts,
  AccessAccountAgentLink,
  AccountIdentityOriginal,
  AdmitOriginalWorkInput,
  ApproveRealmClaimApplicationInput,
  AvatarMediaPort,
  AvatarSummary,
  DecideAuthorizationInput,
  IdentityRecoveryStorePort,
  IdentityRetentionPort,
  IdentitySemanticPort,
  KindAudienceLibraryPort,
  KindAudienceLocator,
  KindAudiencePlan,
  LockedRealmClaim,
  OriginalWorkPort,
  ClaimAvatarInput,
  RealmAdministrationPort,
  RealmClaimApprovalResult,
  RealmCommandTransaction,
  RecoverIdentityInput,
  ResourceAuthorizationFacts,
  ResourceAuthorizationPort,
  RetainIdentityInput,
  SearchErasurePort,
} from './ports.ts';
export type { AccessFollowCountAccount, AccessFollowCountProducer } from './follow-counts.ts';
export type { AccessReadingIdentity, AccessReadingObservation, AccessReadingPorts } from './reading.ts';
export type {
  AccessAccountStatement,
  AccessAccountStatementDeclaration,
  AccessAccountStatementDescriptor,
} from './account-statements.ts';

export type { CopyAccountAdmission, CopyAccountWork, CopyAccountStatementWork } from './copy-account.ts';
export {
  COLLECTION_AUTHORIZATION_ACTOR_MEMBERS,
  COLLECTION_AUTHORIZATION_GRANT_ROLES,
  COLLECTION_AUTHORIZATION_MEMBERSHIPS,
  COLLECTION_PUBLIC_FLOOR_OPERAND,
  COLLECTION_READ_ACTION,
  COLLECTION_RESOURCE_TYPE,
  COLLECTION_UPDATE_ACTION,
} from './collection-policy.ts';
export type {
  CollectionListPolicyFacts,
  CollectionListPolicyMode,
  CollectionListPolicyOutcome,
  CollectionListPolicyRequest,
  CollectionListPolicySubjectFacts,
  CollectionListResourceOperand,
  CollectionPolicyPort,
} from './collection-policy.ts';

export { ContributionAttributionSchema } from './contribution-attribution.ts';
export type {
  ContributionAttribution,
  LiveContributionAttribution,
  DeletedContributionAttribution,
} from './contribution-attribution.ts';

export {
  ResourceAccessWriteDeniedError,
  GrantDeniedError,
  RealmLastOwnerError,
  ApprovalIdentityDeniedError,
  DurableInitiatorUnavailableError,
  PlatformClosedError,
  LifecycleDeniedError,
  AccessUnavailableError,
  CommandUnavailableError,
  LiveCopyPendingError,
} from './errors.ts';
export { AuthenticationError, exposureGrantPrincipalId } from './authentication.ts';
export { ERASURE_PARTICIPANTS } from './erasure.ts';
