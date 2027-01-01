/** The public Search service entry. Implementation modules stay private behind this surface. */
export {
  bookClassificationSource,
  type BookClassificationCursor,
  type BookClassificationSelection,
  type BookClassificationSupport,
} from './book-classification.ts';
export { CollectionDiscoverySummarySchema } from './collection-discovery-schema.ts';
export {
  EventCardSchema,
  EventCriteriaSchema,
  EventRangeSchema,
  EventRelationFilterSchema,
  EventSelectionSchema,
} from './event-schema.ts';
export { admitEventSearch, parseEventRequest } from './event-admission.ts';
export type { EventSearchContext } from './service-contract.ts';
export { CollectionCuratorSchema } from './collection-context-http.ts';
export {
  DiscoveryPopulationCutChangedError,
  DiscoveryProducerCoverageError,
  SearchOperationError,
} from './operation-outcomes.ts';
export { hitLanguagePreferences } from './hits.ts';
export type {
  AccountDiscoverySource,
  AccountDiscoverySummary,
  AccountFrontier,
  AccountPage,
  AccountPageKey,
  AccountSnapshot,
  CharacterPersonDiscoveryContexts,
  DiscoveryAdapterSlot,
  DiscoveryConsumerCaptureInput,
  DiscoveryContextList,
  DiscoveryContextSubject,
  DiscoveryFeedSearch,
  DiscoveryHit,
  DiscoveryKey,
  DiscoveryKindMetadata,
  DiscoveryMetadataKind,
  DiscoveryMetadataProducer,
  DiscoveryMetadataProducers,
  DiscoveryMetadataRecord,
  DiscoveryOwnerAdapter,
  DiscoveryOwnerAdapterSlots,
  DiscoveryProducerEntry,
  DiscoveryOwnerHit,
  DiscoveryOwnerKey,
  DiscoveryOwnerKind,
  DiscoveryOwnerMetadataSummary,
  DiscoveryOwnerRegistration,
  DiscoveryOmittedKind,
  DiscoveryOwnerSummary,
  DiscoveryPage,
  DiscoveryPublicOwnerKey,
  DiscoveryReadContext,
  DiscoveryRequest,
  DiscoverySearch,
  DiscoverySummary,
  DiscoveryUnionHit,
  DiscoveryUnionKey,
  DiscoveryUnionSummary,
  IndexedAccount,
  KindCountEvidence,
  MixedDiscoveryRequest,
  PublicCollectionDiscoverySummary,
  PublicReviewDiscoverySummary,
  PublicRealmDiscoverySummary,
  PublicTemplateDiscoverySummary,
} from './discovery-api.ts';
export type { DiscoveryFilterDocument } from '@rezics/filter';
export type { SerializableContinuation, Source, SourcePage } from './discovery-source-contract.ts';
export type {
  BookCandidateContentClosing,
  BookKeywordAnchorClose,
  BookKeywordIdentityClose,
  BookKeywordReleaseCheck,
  BookSourcePositions,
  CollectionCandidatePage,
  CollectionCandidateProjection,
  CompleteWorkLinkReservation,
  IndexedStatement,
  IndexedSubject,
  NativeWorkLinkEvidence,
  NativeWorkLinkValue,
  RelationFacetMatch,
  RelationFacetProbe,
  ReleaseActivation,
  RetainedBookKeywordPage,
  RetainedRelationFacetPage,
  SubjectAnchor,
  SubjectAnchorSnapshot,
  SubjectListingSource,
  SubjectSnapshot,
  SubjectSource,
} from './source.ts';
export type { SearchPlan } from './query.ts';
export type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCapture,
  PublicFilterConsumerCaptureInput,
  PublicFilterConsumerContext,
  PublicFilterConsumerJob,
  PublicFilterConsumerOperations,
  PublicFilterConsumerOperationsFactory,
  PublicFilterConsumerQuery,
  PublicFilterConsumerRefill,
  PublicFilterConsumerRepair,
  PublicFilterConsumerStatus,
  PublicFilterConsumerUnavailable,
  PublicFilterConsumerWindow,
  PublicFilterQueriedObservation,
  PublicSuggestionCaptureInput,
  PublicSuggestionQuery,
} from './public-filter-consumer-contract.ts';
export type {
  CustodyCost,
  CustodyDefinition,
  CustodyExecution,
  CustodyFailure,
  CustodyFound,
  CustodyRegistration,
  CustodyRetained,
  CustodyRetainedDefinition,
  CustodyUse,
  NativePublicFilterRepairSettlement,
  PublicFilterRepairSettlementResult,
} from './public-filter-custody-contract.ts';
export { observeComposedSlot, type ObservedSlotResult } from '../presentation/http/slot-observed.ts';
export { uniqueCanonicalRows } from '../presentation/slot-bodies.ts';
export { geoSearchPreparationNext } from './geo-execution.ts';

import type { OpenSearch } from './opensearch.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import { createSearchDisclosureApplication } from './disclosure-application.ts';
export type { SearchDisclosureApplication } from './disclosure-application.ts';

export type {
  SearchCollectionSourceDeps,
  SearchLibraryScopePort,
  SearchScopeCollection,
  SearchScopeOrder,
  SearchScopeWorkOptions,
} from './library-scope-port.ts';
export { createNativeLibraryScopeWork } from './adapters/index.ts';

/** Complete native application: one installed instance owns matching, owner hydration, concept admission and final disclosure. */
export function createNativeSearchDisclosure(search: OpenSearch) {
  return createSearchDisclosureApplication({
    analyze: (index, analyzer, texts, options) =>
      analyzeInstalledMany(search, index, { analyzer, text: texts }, options),
  });
}
export {
  BOOK_ORDER_CAPACITY,
  readBookOrder,
  type BookOrder,
  type BookOrderEntry,
  type BookOrderSource,
} from './book-orders.ts';
export { readBookOrderRatings } from './book-order-ratings.ts';
