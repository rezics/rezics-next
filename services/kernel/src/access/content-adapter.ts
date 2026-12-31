import {
  accessCheck,
  accessExplicitCheck,
  accessCommandAuthorization,
  actorOf,
  prepareReadDecisions,
} from '../request/access.ts';
export type {
  accessCheck,
  accessExplicitCheck,
  accessCommandAuthorization,
  actorOf,
  prepareReadDecisions,
} from '../request/access.ts';
/** Native Access producer for Content's chosen operations. Composition installs it before use. */
import type { ContentAccessPort } from '../content/access-port.ts';
import { shareAccount, shareAdmittedAccount } from './account-share.ts';
export type { shareAccount, shareAdmittedAccount } from './account-share.ts';
import { accessRoot } from './derived-access.ts';
export type { accessRoot } from './derived-access.ts';
import { accessClock } from './access-clock.ts';
export type { accessClock } from './access-clock.ts';
import {
  lockAccountAuthority,
  readAccount,
  readAccountCommandState,
  readPublicIdentities,
  readPublicIdentityObservations,
} from './account-data.ts';
export type {
  lockAccountAuthority,
  readAccount,
  readAccountCommandState,
  readPublicIdentities,
  readPublicIdentityObservations,
} from './account-data.ts';
import { readPublicViews } from './public-views.ts';
export type { readPublicViews } from './public-views.ts';
import { readPublicAccountReportSource } from './public-identity.ts';
export type { readPublicAccountReportSource } from './public-identity.ts';
import { readAccountDiscoverySummaries } from './account-discovery-source.ts';
export type { readAccountDiscoverySummaries } from './account-discovery-source.ts';
import { accountStandingCheck } from './account-standing.ts';
import { PLATFORM_PRODUCT_GATES } from './action-declarations.ts';
import { GLOBAL_CONTEXT, readExplicitExposureGrant, requireExposurePartition } from './gates/catalogue.ts';
import { partitionOf } from '../route/route.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Pool } from 'pg';
export type { accountStandingCheck } from './account-standing.ts';
import { verifiedBearerExpiry } from './approved-identity.ts';
export type { verifiedBearerExpiry } from './approved-identity.ts';
import { deadlineClient, readNativeAccessTime, within } from './authenticate.ts';
export type { deadlineClient, readNativeAccessTime, within } from './authenticate.ts';
import { withDiscussionReadSnapshot } from './discussion-read.ts';
export type { withDiscussionReadSnapshot } from './discussion-read.ts';
import { withDiscussionReadPreparation } from './permission.ts';
export type { withDiscussionReadPreparation } from './permission.ts';
import { withDeadlineClientOrigin } from './deadline.ts';
export type { withDeadlineClientOrigin } from './deadline.ts';
import { accessCommandAttempt, commandAccessContext, requireCommandAdmission } from './command-admission.ts';
export type { accessCommandAttempt, commandAccessContext, requireCommandAdmission } from './command-admission.ts';
import { readAssignment } from './delegation-commands.ts';
export type { readAssignment } from './delegation-commands.ts';
import { captureDurableInitiator, durableInitiatorCommitment } from './durable-initiator-capture.ts';
export type { captureDurableInitiator, durableInitiatorCommitment } from './durable-initiator-capture.ts';
import { createInitiatorRestorer } from './durable-initiator.ts';
export type { createInitiatorRestorer } from './durable-initiator.ts';
import { createResourceAnonymousEligibility } from './eligibility.ts';
export type { createResourceAnonymousEligibility } from './eligibility.ts';
import {
  acknowledgeErasure,
  readErasureStatus,
  recordLateErasureItem,
  resolveLateErasureItem,
  resolveRetention,
} from './erasure.ts';
export type {
  acknowledgeErasure,
  readErasureStatus,
  recordLateErasureItem,
  resolveLateErasureItem,
  resolveRetention,
} from './erasure.ts';
import { admitAnonymousGroups, admitGroup, authorizeExposureGroup } from './gates/admission.ts';
export type { admitAnonymousGroups, admitGroup, authorizeExposureGroup } from './gates/admission.ts';
import { createAccess } from './index.ts';
export type { createAccess } from './index.ts';
import { creationDeclares, parentCreationAuthorization } from './parent-creation.ts';
export type { creationDeclares, parentCreationAuthorization } from './parent-creation.ts';
import { permissionEvidenceDeadline } from './permission.ts';
export type { permissionEvidenceDeadline } from './permission.ts';
import { readNativeAccountStates } from './account-authority.ts';
import { notificationAllowed, readAccountPreferences } from './preferences.ts';
export type { notificationAllowed } from './preferences.ts';
import { createResourcePublicEligibility } from './public-eligibility.ts';
export type { createResourcePublicEligibility } from './public-eligibility.ts';
import { resourceAuthorization, resourceAuthorizationPage } from './resource-authorization.ts';
export type { resourceAuthorization, resourceAuthorizationPage } from './resource-authorization.ts';
import { createResourceCreationManifest } from './creation-manifest.ts';
export type { createResourceCreationManifest } from './creation-manifest.ts';
import { initializeResourceGrants } from './resource-initialization.ts';
export type { initializeResourceGrants } from './resource-initialization.ts';
import {
  isActiveKnowledgeAccount,
  isKnowledgeNotebookUnshared,
  prepareKnowledgeCollaboratorRecipient,
  purgeKnowledgeCollaborationRoles,
  readKnowledgeCollaborationRolePage,
  replaceKnowledgeCollaborationRole,
} from './knowledge-collaboration-grants.ts';
import { requireLinkedContributionSource, resolveExternalContributionSource } from './external-identities.ts';
export type { requireLinkedContributionSource, resolveExternalContributionSource } from './external-identities.ts';
import { moveContributionOwner } from './contribution-owner.ts';
export type { moveContributionOwner } from './contribution-owner.ts';
import { readManuscriptByline } from './agent-claim-store.ts';
export type { readManuscriptByline } from './agent-claim-store.ts';
import { lockKnowledgeRevisionAccounts } from './knowledge-contribution-admission.ts';
export type { lockKnowledgeRevisionAccounts } from './knowledge-contribution-admission.ts';
import {
  isManuscriptEditorOwner,
  purgeManuscriptEditor,
  readManuscriptEditor,
  replaceManuscriptEditor,
  verifyManuscriptEditor,
} from './manuscript-editor-access.ts';
export type {
  isManuscriptEditorOwner,
  ManuscriptEditor,
  ManuscriptEditorRecipient,
  ManuscriptEditorScope,
  purgeManuscriptEditor,
  readManuscriptEditor,
  replaceManuscriptEditor,
  verifyManuscriptEditor,
} from './manuscript-editor-access.ts';
export type {
  isActiveKnowledgeAccount,
  isKnowledgeNotebookUnshared,
  prepareKnowledgeCollaboratorRecipient,
  purgeKnowledgeCollaborationRoles,
  readKnowledgeCollaborationRolePage,
  replaceKnowledgeCollaborationRole,
  KnowledgeCollaboratorRole,
  KnowledgeCollaboratorSubject,
} from './knowledge-collaboration-grants.ts';
import { ensureStandingParentGrant, installStandingParentGrant } from './standing-parent.ts';
export type { ensureStandingParentGrant, installStandingParentGrant } from './standing-parent.ts';
import { readViewerActions } from './viewer-actions.ts';
export type { readViewerActions } from './viewer-actions.ts';
import { viewerActionReadTime } from './read-bindings.ts';
export type { viewerActionReadTime } from './read-bindings.ts';
export type { PublicIdentity, PublicIdentityObservation } from './account-data.ts';
export type { DurableOperationAnchor, InitiatorRestorer } from './durable-initiator.ts';
export type { ResourceCreationEntry, ResourceCreationPort } from './index.ts';
export type { ViewerActionBindings } from './viewer-actions.ts';

/** A pending classification notice uses standing authority. Never manufacture a client credential. */
export async function classificationWatchAdmission(accountId: string, pool: Pool, at: Date, deadline: number) {
  return withBoundedReadConnection(pool, deadline, async (client) => {
    await requireExposurePartition(client, partitionOf(GLOBAL_CONTEXT.route));
    return readExplicitExposureGrant(client, 'realm_discussion_classification', accountId, at.toISOString());
  });
}

/** Pin the recipient's individual grant in the same snapshot as the Post ancestry. */
export async function interactivePostNoticeAdmission(
  client: Parameters<typeof readExplicitExposureGrant>[0],
  accountId: string,
  at: Date,
) {
  await requireExposurePartition(client, partitionOf(GLOBAL_CONTEXT.route));
  return readExplicitExposureGrant(client, 'interactive_post_read', accountId, at.toISOString());
}

/** Recipients have no request credential. Respect current Global denials as well as that direct key. */
export async function interactivePostNoticeStanding(
  access: Parameters<typeof accountStandingCheck>[0],
  pool: Pool,
  accountId: string,
  deadline: number,
) {
  const decisions = await accountStandingCheck(access, {
    accountId,
    action: PLATFORM_PRODUCT_GATES.interactive_post_read,
    target: GLOBAL_CONTEXT,
    context: { pool, deadline },
  });
  return decisions[GLOBAL_CONTEXT.id] === true;
}

/** Close a bounded disclosure window without copying private identity fields into Content. */
export async function activeContentActors(
  client: Parameters<typeof readNativeAccountStates>[0],
  ids: readonly string[],
) {
  const rows = await readNativeAccountStates(client, ids);
  return new Set(
    rows.filter((row) => row.kind === 'actor' && row.state === 'active' && !row.fenced).map((row) => row.id),
  );
}

/** Content only needs the reader's decision about automatically displayed media. */
export async function allowsAutomaticMedia(client: Parameters<typeof readAccountPreferences>[0], accountId: string) {
  return (await readAccountPreferences(client, accountId)).suitability === 'show';
}

export function createNativeContentAccess(): ContentAccessPort {
  return {
    accessCheck,
    accessRoot,
    accessClock,
    accessExplicitCheck,
    accessCommandAuthorization,
    actorOf,
    prepareReadDecisions,
    accessCommandAttempt,
    accountStandingCheck,
    classificationWatchAdmission,
    interactivePostNoticeAdmission,
    interactivePostNoticeStanding,
    viewerActionReadTime,
    acknowledgeErasure,
    admitAnonymousGroups,
    admitGroup,
    authorizeExposureGroup,
    captureDurableInitiator,
    commandAccessContext,
    createAccess,
    createInitiatorRestorer,
    createResourceAnonymousEligibility,
    createResourceCreationManifest,
    createResourcePublicEligibility,
    creationDeclares,
    deadlineClient,
    withDeadlineClientOrigin,
    withDiscussionReadSnapshot,
    withDiscussionReadPreparation,
    durableInitiatorCommitment,
    initializeResourceGrants,
    isActiveKnowledgeAccount,
    isKnowledgeNotebookUnshared,
    isManuscriptEditorOwner,
    lockAccountAuthority,
    lockKnowledgeRevisionAccounts,
    ensureStandingParentGrant,
    installStandingParentGrant,
    activeContentActors,
    allowsAutomaticMedia,
    notificationAllowed,
    parentCreationAuthorization,
    permissionEvidenceDeadline,
    prepareKnowledgeCollaboratorRecipient,
    purgeKnowledgeCollaborationRoles,
    purgeManuscriptEditor,
    readAccount,
    readAccountCommandState,
    readAccountDiscoverySummaries,
    readAssignment,
    readErasureStatus,
    readKnowledgeCollaborationRolePage,
    requireLinkedContributionSource,
    resolveExternalContributionSource,
    moveContributionOwner,
    readManuscriptByline,
    readManuscriptEditor,
    readNativeAccessTime,
    readPublicViews,
    readPublicAccountReportSource,
    readPublicIdentities,
    readPublicIdentityObservations,
    readViewerActions,
    recordLateErasureItem,
    replaceKnowledgeCollaborationRole,
    replaceManuscriptEditor,
    requireCommandAdmission,
    resolveLateErasureItem,
    resolveRetention,
    resourceAuthorization,
    resourceAuthorizationPage,
    shareAccount,
    shareAdmittedAccount,
    verifiedBearerExpiry,
    verifyManuscriptEditor,
    within,
  };
}
