/** Content-owned Access operations, installed by server, worker and test composition.
 * Native function signatures are imported only as types, preserving their generic and opaque evidence contracts.
 * No Access implementation is loaded when Content imports these forwarding functions. */
import type * as NativeAccess from '../access/content-adapter.ts';
export type { ManuscriptEditor, ManuscriptEditorRecipient, ManuscriptEditorScope } from '../access/content-adapter.ts';

export interface ContentAccessPort {
  readonly accessRoot: typeof NativeAccess.accessRoot;
  readonly accessClock: typeof NativeAccess.accessClock;
  readonly accessCheck: typeof NativeAccess.accessCheck;
  readonly accessExplicitCheck: typeof NativeAccess.accessExplicitCheck;
  readonly accessCommandAuthorization: typeof NativeAccess.accessCommandAuthorization;
  readonly actorOf: typeof NativeAccess.actorOf;
  readonly prepareReadDecisions: typeof NativeAccess.prepareReadDecisions;
  readonly accessCommandAttempt: typeof NativeAccess.accessCommandAttempt;
  readonly accountStandingCheck: typeof NativeAccess.accountStandingCheck;
  readonly classificationWatchAdmission: typeof NativeAccess.classificationWatchAdmission;
  readonly interactivePostNoticeAdmission: typeof NativeAccess.interactivePostNoticeAdmission;
  readonly interactivePostNoticeStanding: typeof NativeAccess.interactivePostNoticeStanding;
  readonly viewerActionReadTime: typeof NativeAccess.viewerActionReadTime;
  readonly acknowledgeErasure: typeof NativeAccess.acknowledgeErasure;
  readonly admitAnonymousGroups: typeof NativeAccess.admitAnonymousGroups;
  readonly admitGroup: typeof NativeAccess.admitGroup;
  readonly authorizeExposureGroup: typeof NativeAccess.authorizeExposureGroup;
  readonly captureDurableInitiator: typeof NativeAccess.captureDurableInitiator;
  readonly commandAccessContext: typeof NativeAccess.commandAccessContext;
  readonly createAccess: typeof NativeAccess.createAccess;
  readonly createInitiatorRestorer: typeof NativeAccess.createInitiatorRestorer;
  readonly createResourceAnonymousEligibility: typeof NativeAccess.createResourceAnonymousEligibility;
  readonly createResourceCreationManifest: typeof NativeAccess.createResourceCreationManifest;
  readonly createResourcePublicEligibility: typeof NativeAccess.createResourcePublicEligibility;
  readonly creationDeclares: typeof NativeAccess.creationDeclares;
  readonly deadlineClient: typeof NativeAccess.deadlineClient;
  readonly withDeadlineClientOrigin: typeof NativeAccess.withDeadlineClientOrigin;
  readonly withDiscussionReadSnapshot: typeof NativeAccess.withDiscussionReadSnapshot;
  readonly withDiscussionReadPreparation: typeof NativeAccess.withDiscussionReadPreparation;
  readonly durableInitiatorCommitment: typeof NativeAccess.durableInitiatorCommitment;
  readonly initializeResourceGrants: typeof NativeAccess.initializeResourceGrants;
  readonly isActiveKnowledgeAccount: typeof NativeAccess.isActiveKnowledgeAccount;
  readonly isKnowledgeNotebookUnshared: typeof NativeAccess.isKnowledgeNotebookUnshared;
  readonly isManuscriptEditorOwner: typeof NativeAccess.isManuscriptEditorOwner;
  readonly lockAccountAuthority: typeof NativeAccess.lockAccountAuthority;
  readonly lockKnowledgeRevisionAccounts: typeof NativeAccess.lockKnowledgeRevisionAccounts;
  readonly ensureStandingParentGrant: typeof NativeAccess.ensureStandingParentGrant;
  readonly installStandingParentGrant: typeof NativeAccess.installStandingParentGrant;
  readonly activeContentActors: typeof NativeAccess.activeContentActors;
  readonly allowsAutomaticMedia: typeof NativeAccess.allowsAutomaticMedia;
  readonly notificationAllowed: typeof NativeAccess.notificationAllowed;
  readonly parentCreationAuthorization: typeof NativeAccess.parentCreationAuthorization;
  readonly permissionEvidenceDeadline: typeof NativeAccess.permissionEvidenceDeadline;
  readonly prepareKnowledgeCollaboratorRecipient: typeof NativeAccess.prepareKnowledgeCollaboratorRecipient;
  readonly purgeKnowledgeCollaborationRoles: typeof NativeAccess.purgeKnowledgeCollaborationRoles;
  readonly purgeManuscriptEditor: typeof NativeAccess.purgeManuscriptEditor;
  readonly readAccount: typeof NativeAccess.readAccount;
  readonly readAccountCommandState: typeof NativeAccess.readAccountCommandState;
  readonly readAccountDiscoverySummaries: typeof NativeAccess.readAccountDiscoverySummaries;
  readonly readAssignment: typeof NativeAccess.readAssignment;
  readonly readErasureStatus: typeof NativeAccess.readErasureStatus;
  readonly readKnowledgeCollaborationRolePage: typeof NativeAccess.readKnowledgeCollaborationRolePage;
  readonly requireLinkedContributionSource: typeof NativeAccess.requireLinkedContributionSource;
  readonly resolveExternalContributionSource: typeof NativeAccess.resolveExternalContributionSource;
  readonly moveContributionOwner: typeof NativeAccess.moveContributionOwner;
  readonly readManuscriptByline: typeof NativeAccess.readManuscriptByline;
  readonly readManuscriptEditor: typeof NativeAccess.readManuscriptEditor;
  readonly readNativeAccessTime: typeof NativeAccess.readNativeAccessTime;
  readonly readPublicViews: typeof NativeAccess.readPublicViews;
  readonly readPublicAccountReportSource: typeof NativeAccess.readPublicAccountReportSource;
  readonly readPublicIdentities: typeof NativeAccess.readPublicIdentities;
  readonly readPublicIdentityObservations: typeof NativeAccess.readPublicIdentityObservations;
  readonly readViewerActions: typeof NativeAccess.readViewerActions;
  readonly recordLateErasureItem: typeof NativeAccess.recordLateErasureItem;
  readonly replaceKnowledgeCollaborationRole: typeof NativeAccess.replaceKnowledgeCollaborationRole;
  readonly replaceManuscriptEditor: typeof NativeAccess.replaceManuscriptEditor;
  readonly requireCommandAdmission: typeof NativeAccess.requireCommandAdmission;
  readonly resolveLateErasureItem: typeof NativeAccess.resolveLateErasureItem;
  readonly resolveRetention: typeof NativeAccess.resolveRetention;
  readonly resourceAuthorization: typeof NativeAccess.resourceAuthorization;
  readonly resourceAuthorizationPage: typeof NativeAccess.resourceAuthorizationPage;
  readonly shareAdmittedAccount: typeof NativeAccess.shareAdmittedAccount;
  readonly shareAccount: typeof NativeAccess.shareAccount;
  readonly verifiedBearerExpiry: typeof NativeAccess.verifiedBearerExpiry;
  readonly verifyManuscriptEditor: typeof NativeAccess.verifyManuscriptEditor;
  readonly within: typeof NativeAccess.within;
}

let bound: ContentAccessPort;

export function bindContentAccess(port: ContentAccessPort): ContentAccessPort {
  bound = port;
  return port;
}

export function contentAccess(): ContentAccessPort {
  return bound;
}

/** Forward at invocation so re-composition never leaves a captured native pool, clock or evaluator. */
function forward<K extends keyof ContentAccessPort>(key: K): ContentAccessPort[K] {
  return ((...args: Parameters<ContentAccessPort[K]>) =>
    Reflect.apply(contentAccess()[key], undefined, args)) as ContentAccessPort[K];
}

export const accessRoot = forward('accessRoot');
export const accessClock = forward('accessClock');
export const accessCheck = forward('accessCheck');
export const accessExplicitCheck = forward('accessExplicitCheck');
export const accessCommandAuthorization = forward('accessCommandAuthorization');
export const actorOf = forward('actorOf');
export const prepareReadDecisions = forward('prepareReadDecisions');
export const accessCommandAttempt = forward('accessCommandAttempt');
export const accountStandingCheck = forward('accountStandingCheck');
export const classificationWatchAdmission = forward('classificationWatchAdmission');
export const interactivePostNoticeAdmission = forward('interactivePostNoticeAdmission');
export const interactivePostNoticeStanding = forward('interactivePostNoticeStanding');
export const viewerActionReadTime = forward('viewerActionReadTime');
export const acknowledgeErasure = forward('acknowledgeErasure');
export const admitAnonymousGroups = forward('admitAnonymousGroups');
export const admitGroup = forward('admitGroup');
export const authorizeExposureGroup = forward('authorizeExposureGroup');
export const captureDurableInitiator = forward('captureDurableInitiator');
export const commandAccessContext = forward('commandAccessContext');
export const createAccess = forward('createAccess');
export const createInitiatorRestorer = forward('createInitiatorRestorer');
export const createResourceAnonymousEligibility = forward('createResourceAnonymousEligibility');
export const createResourceCreationManifest = forward('createResourceCreationManifest');
export const createResourcePublicEligibility = forward('createResourcePublicEligibility');
export const creationDeclares = forward('creationDeclares');
export const deadlineClient = forward('deadlineClient');
export const withDeadlineClientOrigin = forward('withDeadlineClientOrigin');
export const withDiscussionReadSnapshot = forward('withDiscussionReadSnapshot');
export const withDiscussionReadPreparation = forward('withDiscussionReadPreparation');
export const durableInitiatorCommitment = forward('durableInitiatorCommitment');
export const initializeResourceGrants = forward('initializeResourceGrants');
export const isActiveKnowledgeAccount = forward('isActiveKnowledgeAccount');
export const isKnowledgeNotebookUnshared = forward('isKnowledgeNotebookUnshared');
export const isManuscriptEditorOwner = forward('isManuscriptEditorOwner');
export const lockAccountAuthority = forward('lockAccountAuthority');
export const lockKnowledgeRevisionAccounts = forward('lockKnowledgeRevisionAccounts');
export const ensureStandingParentGrant = forward('ensureStandingParentGrant');
export const installStandingParentGrant = forward('installStandingParentGrant');
export const activeContentActors = forward('activeContentActors');
export const allowsAutomaticMedia = forward('allowsAutomaticMedia');
export const notificationAllowed = forward('notificationAllowed');
export const parentCreationAuthorization = forward('parentCreationAuthorization');
export const permissionEvidenceDeadline = forward('permissionEvidenceDeadline');
export const prepareKnowledgeCollaboratorRecipient = forward('prepareKnowledgeCollaboratorRecipient');
export const purgeKnowledgeCollaborationRoles = forward('purgeKnowledgeCollaborationRoles');
export const purgeManuscriptEditor = forward('purgeManuscriptEditor');
export const readAccount = forward('readAccount');
export const readAccountCommandState = forward('readAccountCommandState');
export const readAccountDiscoverySummaries = forward('readAccountDiscoverySummaries');
export const readAssignment = forward('readAssignment');
export const readErasureStatus = forward('readErasureStatus');
export const readKnowledgeCollaborationRolePage = forward('readKnowledgeCollaborationRolePage');
export const requireLinkedContributionSource = forward('requireLinkedContributionSource');
export const resolveExternalContributionSource = forward('resolveExternalContributionSource');
export const moveContributionOwner = forward('moveContributionOwner');
export const readManuscriptByline = forward('readManuscriptByline');
export const readManuscriptEditor = forward('readManuscriptEditor');
export const readNativeAccessTime = forward('readNativeAccessTime');
export const readPublicViews = forward('readPublicViews');
export const readPublicAccountReportSource = forward('readPublicAccountReportSource');
export const readPublicIdentities = forward('readPublicIdentities');
export const readPublicIdentityObservations = forward('readPublicIdentityObservations');
export const readViewerActions = forward('readViewerActions');
export const recordLateErasureItem = forward('recordLateErasureItem');
export const replaceKnowledgeCollaborationRole = forward('replaceKnowledgeCollaborationRole');
export const replaceManuscriptEditor = forward('replaceManuscriptEditor');
export const requireCommandAdmission = forward('requireCommandAdmission');
export const resolveLateErasureItem = forward('resolveLateErasureItem');
export const resolveRetention = forward('resolveRetention');
export const resourceAuthorization = forward('resourceAuthorization');
export const resourceAuthorizationPage = forward('resourceAuthorizationPage');
export const shareAdmittedAccount = forward('shareAdmittedAccount');
export const shareAccount = forward('shareAccount');
export const verifiedBearerExpiry = forward('verifiedBearerExpiry');
export const verifyManuscriptEditor = forward('verifyManuscriptEditor');
export const within = forward('within');
