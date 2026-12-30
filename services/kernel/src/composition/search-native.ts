import {
  accountDiscoverySource,
  readAccountDiscoveryBindings,
  readAccountDiscoveryRepairObservation,
  readAccountDiscoverySummaries,
  readAccountDiscoveryWitness,
} from '../access/account-discovery-source.ts';
import { deadlineClient } from '../access/authenticate.ts';
import { readErasureStatus, recordLateErasureItem, resolveLateErasureItem } from '../access/erasure.ts';
import { REALM_DISCOVERY_NATIVE_EVENTS, realmDiscoveryInvalidation } from '../community/realm-discovery.ts';
import { prepareListPresentationFacts } from '../semantic/copy-work-application.ts';
import { realmAwareContentAccess } from '../resource/content-access.ts';
import { createKnowledgeDiscoverySource, prepareAboutText } from '../content/index.ts';
import { createRealmSubjectSource } from '../content/realm-subject-source.ts';
import {
  REVIEW_DISCOVERY_PAGE_LIMIT,
  REVIEW_DISCOVERY_READ_LIMIT,
  createReviewDiscoverySource,
} from '../content/review-discovery.ts';
import {
  readReviewDiscoveryChanges,
  readReviewDiscoveryJournalHeads,
  refreshReviewDiscoveryChanges,
} from '../content/review-discovery-changes.ts';
import {
  admitCollectionKindPreparationStep,
  bindCollectionKindPreparationStep,
  readCollectionKindWorkDefinition,
} from '../library/collection-kind-work-admission.ts';
import {
  admitCollectionPublicationStep,
  readCollectionPublicationWorkDefinition,
} from '../library/collection-publication-work-admission.ts';
import {
  readCollectionDiscoverySelection,
  readPublicCollectionDiscoverySummaries,
} from '../library/collection-discovery-summaries.ts';
import { createNativeLibrarySourceCustody } from '../library/native-source-custody.ts';
import { readNativeOwnerFilterCandidateFacts } from '../library/owner-filter-native-closure.ts';
import {
  readNativeOwnerFilterBindingFence,
  withOwnerFilterNativeRead,
} from '../library/owner-filter-native-binding.ts';
import {
  bindOwnerFilterRead,
  readOwnerFilterCandidate,
  readOwnerFilterCandidateClosure,
} from '../library/owner-filter-plan.ts';
import { admitCollectionMemberQuery, leafProvider } from '../library/owner-filter.ts';
import {
  createIdentityScopedObservations,
  createIdentitySourceSupportReader,
  createPublicFilterSourceBinding,
  createPublicIdentitySourceCapture,
  createSubjectSourceKeyPages,
  publicFilterSource,
  readNativePublicFilterPublicationCompletion,
  readPublicFilterSourceDefinition,
} from '../semantic/index.ts';
import { readSubjectErasureSourceProof, verifySubjectErasureSourceProof } from '../semantic/account-erasure-source.ts';
import { activeRelease, boundedActiveRelease, readRelease } from '../semantic/definitions.ts';
import { hasVerifiedReleaseDigest } from '../semantic/definition-release-read.ts';
import { identityEpochStore, recordIdentityEpochNativeCommit } from '../semantic/identity-adapters/index.ts';
import { readIdentityMappings } from '../semantic/identity-adapters/read.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import {
  PublicFilterSourceDefinitionError,
  advanceNativePublicFilterPreparation,
  hasNativePublicFilterRepair,
  joinNativePublicFilterRepair,
  nativePublicFilterRepairEvidence,
  withNativePublicFilterRepairReadBatch,
  readNativePublicFilterAccountRepair,
  readNativePublicFilterRepairStart,
} from '../semantic/public-filter-source-binding.ts';
import { publicFilterSourceOrigin } from '../semantic/public-filter-source.ts';
import {
  captureHeldSubjectRange,
  planColdSubjectEnrollment,
  prepareHeldSubjectRange,
  reconcileHeldSubjectPage,
  reserveHeldSubjectPreparation,
} from '../semantic/search-subject-enrollment.ts';
import { currentReadSnapshot, withReadTransaction } from '../semantic/read.ts';
import { relationSource } from '../semantic/search-relations.ts';
import {
  readIdentitySourceProjection,
  subjectSource,
  prepareRetainedIdentitySourceProjections,
} from '../semantic/search-source.ts';
import { readScopeLeafEvidence } from '../semantic/scope-leaf-evidence.ts';
import { readBookPageSummaries, readSubjectSummaries } from '../semantic/summaries.ts';
import { openPublishedBookCards, prepareBookCardMembership } from '../semantic/search-book-cards.ts';
import { bindSearchNativeCapabilities, type SearchNativePorts } from '../search/composition.ts';
import type { Access } from '../request/access.ts';
import type { SearchNativeAccessInput } from '../search/work.ts';

/** Build the complete native Access without compiling an HTTP request host. */
export function composeSearchNativeAccess(input: SearchNativeAccessInput): Access {
  let access: Access | undefined;
  // HTTP executors also import this module. Only the standalone authority host needs every route owner.
  const { createKernelActionCatalogue } = require('../http/kernel.ts') as typeof import('../http/kernel.ts');
  createKernelActionCatalogue({
    pool: input.pool,
    routeKey: input.routeKey,
    workClient: input.workClient,
    tokens: input.defaults.tokens,
    receiptKeys: input.defaults.receiptKeys,
    writeRate: input.defaults.writeRate,
    rateAttribution: input.defaults.rateAttribution,
    clock: input.defaults.clock,
    deadlineNow: input.defaults.deadlineNow,
    access: input.defaults.access,
    subjectReading: input.defaults.subjectReading,
    ...(input.defaults.auth === undefined ? {} : { auth: input.defaults.auth }),
    onAccessReady(nativeAccess) {
      access = nativeAccess;
    },
  });
  if (!access) throw new Error('Kernel composition did not supply Search Access');
  return access;
}

/** Bind existing native producers to Search's consumer-owned ports. */
export function composeSearchNativePorts(): SearchNativePorts {
  const port: SearchNativePorts = Object.freeze({
    PublicFilterSourceDefinitionError,
    REVIEW_DISCOVERY_PAGE_LIMIT,
    REVIEW_DISCOVERY_READ_LIMIT,
    REALM_DISCOVERY_NATIVE_EVENTS,
    accountDiscoverySource,
    activeRelease,
    boundedActiveRelease,
    admitCollectionKindPreparationStep,
    admitCollectionMemberQuery,
    admitCollectionPublicationStep,
    advanceNativePublicFilterPreparation,
    planColdSubjectEnrollment,
    captureHeldSubjectRange,
    prepareHeldSubjectRange,
    reconcileHeldSubjectPage,
    reserveHeldSubjectPreparation,
    bindCollectionKindPreparationStep,
    bindOwnerFilterRead,
    createIdentityScopedObservations,
    createIdentitySourceSupportReader,
    createNativeLibrarySourceCustody,
    createPublicFilterSourceBinding,
    createPublicIdentitySourceCapture,
    createRealmSubjectSource,
    createReviewDiscoverySource,
    createKnowledgeDiscoverySource,
    prepareAboutText: ((deps, input) =>
      prepareAboutText(
        { ...deps, contentAccess: realmAwareContentAccess(deps.access) },
        { prepareListPresentationFacts },
        input,
      )) satisfies SearchNativePorts['prepareAboutText'],
    createSubjectSourceKeyPages,
    currentReadSnapshot,
    deadlineClient,
    hasVerifiedReleaseDigest,
    identityEpochStore,
    identityScopeAddress,
    hasNativePublicFilterRepair,
    joinNativePublicFilterRepair,
    leafProvider,
    publicFilterSource,
    publicFilterSourceOrigin,
    readAccountDiscoveryBindings,
    readAccountDiscoveryRepairObservation,
    readAccountDiscoverySummaries,
    readAccountDiscoveryWitness,
    readCollectionKindWorkDefinition,
    readCollectionPublicationWorkDefinition,
    readErasureStatus,
    readIdentityMappings,
    readIdentitySourceProjection,
    prepareRetainedIdentitySourceProjections,
    nativePublicFilterRepairEvidence,
    withNativePublicFilterRepairReadBatch,
    readNativePublicFilterAccountRepair,
    readNativePublicFilterPublicationCompletion,
    readNativePublicFilterRepairStart,
    readOwnerFilterCandidate,
    readOwnerFilterCandidateClosure,
    readNativeOwnerFilterCandidateFacts,
    readNativeOwnerFilterBindingFence,
    readPublicCollectionDiscoverySummaries,
    readCollectionDiscoverySelection,
    readPublicFilterSourceDefinition,
    readRelease,
    readReviewDiscoveryChanges,
    readReviewDiscoveryJournalHeads,
    readScopeLeafEvidence,
    readSubjectErasureSourceProof,
    readBookPageSummaries,
    openPublishedBookCards,
    prepareBookCardMembership,
    readSubjectSummaries,
    recordIdentityEpochNativeCommit,
    recordLateErasureItem,
    refreshReviewDiscoveryChanges,
    relationSource,
    resolveLateErasureItem,
    realmDiscoveryInvalidation,
    subjectSource,
    verifySubjectErasureSourceProof,
    withOwnerFilterNativeRead,
    withReadTransaction,
  });
  return bindSearchNativeCapabilities(port);
}
