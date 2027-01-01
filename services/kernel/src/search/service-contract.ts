import type { GeoClusterPage, GeoScopedClusterRequest } from '@rezics/geo-contract';
import type { RecoveryCut } from './recovery-cut.ts';
import type {
  CollectionFilter,
  EventSearchPage,
  EventSearchRequest,
  DiscoveryFilterDocument,
  FilterDocument,
  FilterRelease,
  SpoilerThreshold,
} from '@rezics/filter';
import type { AdmissionYield } from '../http/request.ts';
import type { Pool } from 'pg';
import type { WorkClient } from '../work/client.ts';
import type { KernelClock } from '../clock.ts';
import type { RealmSubjectSource } from '../content/realm-subject-source.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import type { SubjectCanonicalNames } from '../semantic/subject-source-key-pages.ts';
import type { SearchDisclosureApplication } from './disclosure-application.ts';
import type { FacetAccessObservationPort } from './facet-access-port.ts';
import type { FacetDiscoveryProvider } from './facet-discovery-native.ts';
import type { SearchObservation, SearchFreshness } from './search-context.ts';
import type { RealmSubjectCapabilities } from './realm-scope.ts';
import type { SearchPlan } from './query.ts';
import type { PublicRatingSource } from './rating-source.ts';
import type { RealmRatingQuery, RealmRatingSource } from './realm-rating-order.ts';
import type { SearchLibraryScopePort } from './library-scope-port.ts';
import type { SubjectSource } from './source.ts';
import type { PublicFilterConsumerContext, PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
import type { DefaultPublicFilterRuntime } from './public-runtime.ts';
import type { PublicSearchHit } from './public-figures.ts';
import type { KindValue } from './query.ts';
import type { MatchEvidence } from './match-evidence.ts';
import type { SuggestionWorkContext, SuggestionWorkContextReader } from './suggestion-context.ts';
import type { HitOptions } from './hits.ts';
import type { TextNode } from './text.ts';
import type { OpenSearch } from './opensearch.ts';
import type { AccountActor } from '../request/access.ts';
import type { FacetDiscovery200Response } from './facet-discovery-contract.ts';
import type { FacetRequest } from './facets.ts';
import type { ReleaseSearchChildrenResult, ReleaseSearchGroupsResult } from './release-search-source.ts';
import type { SearchGeoCriteria, SearchGeoMatch, SearchGeoSource } from './geo-contract.ts';

export type SearchOrder = SearchPlan['sort'] | 'distance';

export type SearchRequest = {
  text?: import('@rezics/search-text').SearchText;
  /** `credited_creator` matches `text` against names of Persons credited on works. */
  textField?: 'credited_creator';
  /** Same-credit released qualifiers; admitted only with `textField: 'credited_creator'`. */
  creditQualifiers?: readonly { property: string; value: string }[];
  filter?: unknown;
  geo?: SearchGeoCriteria;
  sort?: SearchOrder;
  /** All books preview. The held UTC day stays fixed through the last page. */
  bookPreviewDay?: number;
  spoilerThreshold?: number;
  population?: { realm: string };
  limit?: number;
  cursor?: string;
  kindCursor?: string;
  descriptions?: boolean;
  languages?: string[];
  properties?: string[];
};

export type GroupedReleaseSearchRequest = SearchRequest & {
  work?: string;
  childCursor?: string;
};

export type SearchFilterDocument = FilterDocument | DiscoveryFilterDocument;

/** Parsed and admitted once at the Search service boundary. */
export type AdmittedSearchRequest = Readonly<{
  collection?: CollectionFilter;
  text?: TextNode;
  filter?: SearchFilterDocument;
  geo?: SearchGeoCriteria;
  sort: SearchOrder;
  spoilerThreshold?: SpoilerThreshold;
  limit: number;
  hitOptions: HitOptions;
  /** Canonical request operands before the published identity epoch is added. */
  bindingRequest: Readonly<Record<string, unknown>>;
}>;

/** The one cursor request carried through execution after identity admission. */
export type ExecutedSearchRequest = Readonly<{
  admission: AdmittedSearchRequest;
  identityEpoch: string;
  bindingRequest: Readonly<Record<string, unknown>>;
}>;

export type PublicSearchPage = {
  subjects: (PublicSearchHit & { matchEvidence: MatchEvidence; geo?: SearchGeoMatch })[];
  kinds?: { values: KindValue[]; next: string | null };
  next: string | null;
  as_of: string;
  freshness?: SearchFreshness;
};

/** Shared only by the compatible native TypeLists of one admitted page. */
export type BookPagePublication = {
  identityEpoch?: Promise<string>;
  generation?: Promise<number>;
  sortFormat?: Promise<number | null>;
  nameOrdered?: Promise<boolean>;
  observation?: Promise<SearchObservation>;
};

export type PublicSearchReadContext = Readonly<{
  bookPage?: BookPagePublication;
  /** Request the native frontier only for a recoverable first page with zero results. */
  emptyRecovery?: boolean;
  /** The admitted HTTP reader can park while the public rank or other readers' summaries run. */
  bookAdmission?: { wait: AdmissionYield; run<T>(work: (wait: AdmissionYield) => Promise<T>): Promise<T> };
  bookViewer?: Readonly<{
    actor: AccountActor;
    readAllowed(ids: readonly string[], deadline: number): Promise<ReadonlyMap<string, boolean>>;
  }>;
  deadline: number;
  /** The verified request context used only by the service-bound native Scope. */
  scope?: LeafOptions;
  /** Stable owner binding for a configured geographic list; never a client selector. */
  geoConsumer?: string;
  /** Digest of an installed Zone selector. Its continuation cannot be replayed on public Subject Search. */
  zoneConsumer?: string;
  /** Aggregate only the complete, authorized native catalogue selection. */
  geoClusters?: Readonly<{ request: GeoScopedClusterRequest; complete(page: GeoClusterPage): void }>;
  realmAuthority?: RealmRatingQuery['authority'];
  /** Isolate an interruptible shared visit without conferring owner or reader authority. */
  collectionVisit?: Readonly<{
    nonce: string;
    signal?: AbortSignal;
    hasSpareCapacity?(): boolean;
    authorize(requireLive: () => void): Promise<void>;
  }>;
  /** Request-only execution and current route checks for an authenticated owner's derived work. */
  collectionPreparation?: Readonly<{
    wakeSource?: true;
    workClient(): Promise<WorkClient>;
    authorize(requireLive: () => void): Promise<void>;
  }>;
  /** Internal saved Collection read: retain its admitted meaning and bind continuation to its native identity. */
  savedCollection?: Readonly<{
    id: string;
    revision: number;
    ruleRevision: number;
    sourceGeneration: string;
    reader: Readonly<{ minimumAuthnEpoch: string; operator: string }>;
  }>;
  complete: (page: PublicSearchPage) => Promise<void>;
}>;

export type SearchPrincipal = 'anonymous' | `account:${string}`;

/** A Zone may narrow an Event timeline to its saved Scope union. Mounted Collections use Library directly. */
export type EventSearchContext = Readonly<{
  deadline: number;
  scope: LeafOptions;
  zoneConsumer?: string;
  eventMembership?: Readonly<{
    basis: string;
    match(ids: readonly string[], closing: boolean): Promise<readonly (boolean | 'not_proven')[]>;
  }>;
  /** An authenticated Collection owner can request canonical source preparation. */
  workClient?(): Promise<WorkClient>;
  authorizeEvents(): Promise<void>;
}>;

/** A saved Collection page request owned by Library and executed through the installed Search service. */
export type SavedCatalogueMembersInput = Readonly<{
  actor: AccountActor;
  collection: NonNullable<PublicSearchReadContext['savedCollection']>;
  filter?: FilterDocument;
  geo?: SearchGeoCriteria;
  sort?: 'id' | 'distance';
  release: { digest: string; release: FilterRelease };
  limit: number;
  cursor?: string | null;
  scope: NonNullable<PublicSearchReadContext['scope']>;
  revalidate: () => Promise<void>;
}>;

export type SavedCatalogueMembersPage = {
  members: { kind: 'dynamic'; subjectId: string }[];
  next: PublicSearchPage['next'];
};

export type SavedCatalogueMembers = (input: SavedCatalogueMembersInput) => Promise<SavedCatalogueMembersPage>;

/** Installed Search API shared by native consumers without coupling them to the factory implementation. */
export type SearchServiceContract = Readonly<{
  events?: (
    principal: SearchPrincipal,
    request: EventSearchRequest<import('@rezics/search-text').SearchText>,
    now: number,
    active: { digest: string; release: FilterRelease; head?: number },
    context: EventSearchContext,
  ) => Promise<EventSearchPage>;
  releaseGroups: (
    principal: SearchPrincipal,
    submitted: GroupedReleaseSearchRequest,
    now?: number,
    active?: { digest: string; head?: number; release: FilterRelease } | null,
    readContext?: PublicSearchReadContext,
  ) => Promise<(ReleaseSearchChildrenResult & { as_of: string }) | (ReleaseSearchGroupsResult & { as_of: string })>;
  savedCatalogueMembers: SavedCatalogueMembers;
  /** Read at most eight indexed Edition clues without retaining the title or initiating preparation. */
  readEditionTitleCandidates?: (title: string, deadline: number) => Promise<{ ids: string[]; complete: boolean }>;
  search: (
    principal: SearchPrincipal,
    request: SearchRequest,
    now?: number,
    active?: { digest: string; head?: number; release: FilterRelease } | null,
    readContext?: PublicSearchReadContext,
  ) => Promise<PublicSearchPage>;
  facets: (
    principal: SearchPrincipal,
    request: FacetRequest,
    now?: number,
    context?: { deadline: number; scope?: LeafOptions },
  ) => Promise<FacetDiscovery200Response>;
  suggest: (
    q: string,
    limit?: number,
    languages?: string[],
    read?: {
      deadline: number;
      creativeWorks?: boolean;
      filter?: unknown;
      scope?: LeafOptions;
      recoveryPair?: RecoveryCut['pair'];
      recoveryCut?: (cut: RecoveryCut | undefined) => void;
      suggestionWorkContext?: SuggestionWorkContextReader;
      complete(page: { subjects: SearchResult[]; as_of: string }): Promise<void>;
    },
  ) => Promise<
    | Readonly<{
        subjects: (SearchResult & Readonly<{ workContext: SuggestionWorkContext }>)[];
        as_of: string;
      }>
    | {
        subjects: { id: string; type: string; labels: Record<string, string> }[];
        as_of: string;
      }
  >;
}>;

export type SearchServiceOptions = Readonly<{
  pool: Pool;
  disclosure?: SearchDisclosureApplication;
  client: OpenSearch;
  prefix: string;
  source: SubjectSource & Partial<{ canonicalNames: SubjectCanonicalNames }>;
  ratings?: PublicRatingSource;
  realmSubjects?: RealmSubjectSource;
  realmSubjectsForReader?: (reader: LeafOptions) => RealmSubjectSource | undefined;
  realmRatings?: RealmRatingSource;
  realmSubjectCapabilities?: RealmSubjectCapabilities;
  geo?: () => SearchGeoSource | undefined;
  cursors: KeyRing;
  clock?: KernelClock;
  release?: () => Promise<FilterRelease | null>;
  /** Legacy preview helper tuning; never used by the public continuation path. */
  facetSample?: number;
  /** Trusted native provider; omitted only by historical isolated service fixtures. */
  publicFilters?: () => DefaultPublicFilterRuntime;
  preparePublic?: (job: PublicFilterConsumerJob) => Promise<void>;
  /** Trusted native owner composition. Missing native ports fail closed. */
  facetProvider?: (context: PublicFilterConsumerContext) => Promise<FacetDiscoveryProvider | undefined>;
  /** Optional batched handoff to the qualified work-context owner. */
  suggestionWorkContext?: SuggestionWorkContextReader;
  /** Composition-bound Access observation for scoped Collection/Realm facet execution. */
  facetAccess?: FacetAccessObservationPort;
  /** Constructed Library capability retained by this service's scoped applications. */
  library?: SearchLibraryScopePort;
}>;

export type SearchResult = {
  id: string;
  type: string;
  labels: Record<string, string>;
  workContext?: SuggestionWorkContext;
};

export type SearchPageParts = Omit<PublicSearchPage, 'subjects'> & {
  subjects: PublicSearchPage['subjects'];
};
