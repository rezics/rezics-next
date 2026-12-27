import {
  canonicalQuantityDecimal,
  compareDecimals,
  facetProperties,
  relationFacetProperty,
  type FilterQualifier,
  type FilterRelease,
  type SpoilerThreshold,
} from '@rezics/filter';
import { partitionOf, routeOf } from '../route/route.ts';
import type { CalendarDate } from '@rezics/filter';
import type { AccessClient } from '../request/access.ts';
import type { PublicRatingFigure } from './rating-source.ts';
import type { CreditSearchIndexProjection, CreditSearchSource } from './credit-search.ts';
import type { DocumentTextProjection } from './document-text.ts';

export type LanguageValue = { language: string; value: string };

export const MAX_RELATION_FACET_VALUES = 128;
export const MAX_RELATION_FACET_PROBES = 256;
export const BOOK_KEYWORD_PREFIX_LIMIT = 8;

/** Adopted Global relation membership; all qualifiers constrain the same native statement. */
export type RelationFacetProbe = {
  subject: string;
  property: string;
  value: string;
  qualifiers?: readonly FilterQualifier[];
  /** Journey policy: voice credits also need permitted appearances of their own characters. */
  spoilerThreshold?: SpoilerThreshold;
  /** Request a current absence proof for an unqualified Book keyword or genre. */
  proveAbsence?: true;
};

/** `true` and `false` are definitive; `not_proven` is bounded witness uncertainty and never `false`. */
export type RelationFacetMatch = boolean | 'not_proven';

export type ReleaseActivation = Readonly<{ digest: string; head: number }>;
export type BookKeywordReleaseCheck = Readonly<{
  opening: ReleaseActivation;
  observe: () => Promise<ReleaseActivation | null>;
}>;
export type BookCandidateContentClosing = Readonly<{
  routes: readonly number[];
  originals: readonly string[];
  termLimit: number;
  properties: readonly string[];
  propertyLimit: number;
  confirm(client: AccessClient, fingerprint: string | null): void;
}>;
export type BookKeywordAnchorClose = Readonly<{
  originals: readonly string[];
  positions: BookSourcePositions;
  content?: BookCandidateContentClosing;
  /** A missing shared observation invokes the ordinary anchor close on the same snapshot. */
  verify(current?: ReadonlyMap<number, SubjectAnchorSnapshot>): Promise<void>;
}>;

/** The rank's exact singleton proof, read or requested on the same FINAL client. */
export type BookKeywordIdentityClose = Readonly<{ keyword: string }> &
  (
    | Readonly<{ current(client: AccessClient): string | undefined }>
    | Readonly<{ reserve(): boolean; confirm(basis: string | undefined, row: unknown): void }>
  );

/** One shared positive keyword set over a retained window of Book originals. */
export type RetainedBookKeywordPage = Readonly<{
  /** Provisional openings require a successful revalidation before disclosure. */
  matches: readonly RelationFacetMatch[];
  revalidate(): Promise<boolean>;
  /** The caller must still observe and compare its opening activation before disclosure. */
  revalidateBeforeReleaseCheck?(check: BookKeywordReleaseCheck): Promise<boolean>;
  /** The exact native opening can recheck its full cut and activation on the caller's FINAL snapshot. */
  revalidateOnSnapshot?(
    client: AccessClient,
    anchors?: BookKeywordAnchorClose,
    activation?: ReleaseActivation,
    identityClose?: BookKeywordIdentityClose,
  ): Promise<boolean>;
}>;

/** Complete current work-link evidence. Concealed or malformed values carry no identity. */
export type NativeWorkLinkValue = { kind: 'work'; id: string } | { kind: 'unknown' };
export type NativeWorkLinkEvidence = Readonly<{
  /** False means this bounded observation did not prove a complete current selection. */
  complete: boolean;
  /** An empty complete list proves no current work link. */
  values: readonly NativeWorkLinkValue[];
}>;
/** Internal native work charged by the complete work-link reader before it performs each bounded stage. */
export type CompleteWorkLinkReservation = Readonly<{ operations: number; keys: number }>;

type QuantityFacetValue =
  | { kind: 'quantity'; amount: string; unit: string; indexedAmount?: number }
  | { kind: 'quantity-unproven'; unit: string };

/** The double is optional legacy index evidence. The decimal is the current point value. */
export function validQuantityFacet(facet: Record<string, unknown>): boolean {
  const { amount, unit, indexedAmount } = facet;
  if (typeof unit !== 'string' || typeof amount !== 'string') return false;
  if (Number.isSafeInteger(indexedAmount) && amount === String(indexedAmount)) return true;
  return (
    canonicalQuantityDecimal(amount) === amount &&
    (indexedAmount === undefined ||
      (typeof indexedAmount === 'number' &&
        Number.isFinite(indexedAmount) &&
        (!Number.isInteger(indexedAmount) || Number.isSafeInteger(indexedAmount)) &&
        compareDecimals(amount, String(indexedAmount)) === 0))
  );
}

/**
 * Filterable form of a statement value.
 * Time keeps its astronomical year and only the month/day represented by native precision.
 * A quantity without an exact point projection preserves its unit as current evidence.
 * A code value is the statement `value`.
 */
export type FacetValue =
  | { kind: 'item' }
  | { kind: 'code' }
  | ({ kind: 'time' } & CalendarDate)
  | { kind: 'time-unproven' }
  | QuantityFacetValue;

/** One adopted statement value. The semantic source fills `facet` and `qualifiers`. */
export type IndexedStatement = {
  property: string;
  /** Stored statement value. An item value is the target subject id; a code value is the code. */
  value: string;
  /** Original language of an admitted monolingual title or alternate name. */
  language?: string;
  /** Present when the value's datatype can be a facet. */
  facet?: FacetValue;
  /** Concrete adopted item, string, quantity or canonical spoiler-level qualifiers on this statement.
   * Unknown snaks are omitted; absence here is not complete negative evidence. */
  qualifiers?: { property: string; value: string; facet?: QuantityFacetValue }[];
};

export type IndexedSubject = {
  id: string;
  /** Current native standard-question Global figure, when one is published. */
  publicRating?: PublicRatingFigure;
  type: string;
  /** Only visible subjects are indexed. */
  visibility: 'visible' | 'hidden' | 'taken_down';
  /** The survivor when this subject was merged away; a redirected subject is not indexed. */
  redirect: string | null;
  /** Advanced, never reused, by every change that hides or takes down the subject or one of its facts. */
  securityRevision: number;
  labels: LanguageValue[];
  aliases: LanguageValue[];
  descriptions: LanguageValue[];
  /** Optional bounded, current public document text projection. Each document remains independent. */
  documentText?: DocumentTextProjection;
  /**
   * Adopted Global statement values visible at snapshot build time; an item value is the target subject id.
   * Descriptive statements are unchanged. Outgoing relations include at most MAX_RELATION_FACET_VALUES
   * sampled entries per declared facet property, retaining facet and qualifier metadata.
   * Undeclared relation properties and inbound edges are omitted.
   */
  statements: IndexedStatement[];
  /**
   * Relation facet properties exceeding the sample bound. Production emits [] when none overflow;
   * absence also means no overflow, for historical fixtures.
   */
  relationFacetOverflow?: string[];
  /** For each marked property, every active Book selection was disclosed as an exact value. */
  completeBookKeywords?: true;
  completeBookGenres?: true;
};

/** The partition's `core.partition.position` and the listed subjects' state, read in one snapshot. */
export type SubjectSnapshot = {
  partition: number;
  position: bigint;
  /** Active home epoch on the same snapshot as the observed position. */
  epoch?: number;
  subjects: IndexedSubject[];
  /** Complete creator projections are attached only by the private index-input read. */
  creditSearch?: ReadonlyMap<string, CreditSearchIndexProjection>;
};

export const SUBJECT_CANDIDATE_BATCH = 256;

// Two full reads, each charging membership and disclosure, share 600 candidates.
// Ordered owner turns keep the separate 100-reference preparation limit.
export const COLLECTION_CANDIDATE_BATCH = 150;

/** A predicate projection, never a source for arbitrary requested display facts. */
export type CollectionCandidateProjection = Readonly<{
  activation: ReleaseActivation;
  properties: readonly string[];
  keyword?: string;
  global: boolean;
}>;

export type CollectionCandidatePage = Readonly<{
  coverage: CollectionCandidateProjection;
  snapshots: ReadonlyMap<number, SubjectSnapshot>;
  revisions: ReadonlyMap<string, number>;
  /** Aligned to the original ID list, including negative witnesses. */
  keyword?: RetainedBookKeywordPage;
}>;
/** Presentation only. Both sets are direct originals from the same current snapshot. */
export type TitleCardProjection = Readonly<{ activation: ReleaseActivation; properties: readonly string[] }>;
export type TitleCardRecords = Pick<CollectionCandidatePage, 'snapshots' | 'revisions'>;
export type TitleCardPage = Readonly<{
  coverage: TitleCardProjection;
  holders: TitleCardRecords;
  targets: TitleCardRecords;
  selection: string;
}>;

/** Only declared item facets and ordinary dates can use this presentation cut. */
export function titleCardFields(release: FilterRelease, properties: readonly string[]) {
  if (!properties.length || properties.length > 4 || new Set(properties).size !== properties.length) return;
  const facets = new Set(facetProperties(release, ['schema:Book']));
  const items = new Set<string>();
  const dates: string[] = [];
  for (const property of properties) {
    const definition = release.properties[property];
    if (definition?.datatype === 'wikibase-item' && facets.has(property) && relationFacetProperty(release, property))
      items.add(property);
    else if (definition?.datatype === 'time' && !definition.relation) dates.push(property);
    else return;
  }
  if (items.size) return { items, dates };
}

export const BOOK_INDEX_COHORT_WIDTH = 4;
export type SubjectAnchor = Pick<IndexedSubject, 'id' | 'type' | 'visibility' | 'redirect' | 'securityRevision'>;
export type BookSourcePosition = Readonly<{ epoch: number; position: bigint }>;
export type BookSourcePositions = ReadonlyMap<number, BookSourcePosition>;
export type SubjectAnchorSnapshot = Readonly<{
  partition: number;
  position: bigint;
  epoch?: number;
  /** A complete native event suffix proves the requested Book anchors stayed current since this position. */
  bookUnchangedSince?: bigint;
  /** Only locator scheduling was observed. This is not a completed delivery or a continuity proof. */
  bookLocatorScheduledSince?: bigint;
  subjects: readonly SubjectAnchor[];
}>;

/** Run the ordinary selection repair after the caller has released its closing snapshot. */
export class BookAnchorSelectionPending extends Error {
  constructor(readonly repair: () => Promise<never>) {
    super('Book candidate selection is pending');
  }
}

/** A page retains its source cuts and complete per-pool authorization until disclosure finishes. */
export type RetainedRelationFacetPage = Readonly<{
  bounds: readonly Readonly<{ partition: number; probeBatchBound: number }>[];
  match(): Promise<RelationFacetMatch[]>;
  revalidate(): Promise<boolean>;
}>;

export interface SubjectSource {
  /** Unknown ids are omitted. Every id must route to `partition`. */
  read(partition: number, ids: readonly string[]): Promise<SubjectSnapshot>;
  /** Exact current identity and source position, without presentation or ranking data. */
  readAnchors?(
    ids: readonly string[],
    deadline?: number,
    bookPositions?: BookSourcePositions,
  ): Promise<ReadonlyMap<number, SubjectAnchorSnapshot>>;
  /** Close the retained Book candidates on the caller's native FINAL snapshot. */
  readBookAnchorsOnSnapshot?(
    client: AccessClient,
    ids: readonly string[],
    deadline: number,
    bookPositions: BookSourcePositions,
    subjectType?: 'schema:Book' | 'bf:Instance',
  ): Promise<ReadonlyMap<number, SubjectAnchorSnapshot>>;
  /** Complete native text and language fallback for simple catalogue pages. Null requests the full Source. */
  readCandidateTerms?(ids: readonly string[], deadline?: number): Promise<ReadonlyMap<number, SubjectSnapshot> | null>;
  /** Require published or Global ancestry for the named selection inputs, even
   * when a current value would be discarded. The bounded packet already proves roots. */
  forOrderedSelection?(properties: ReadonlySet<string>): Pick<SubjectSource, 'read' | 'readCandidateTerms'> | null;
  /** A complete requested display on the name-ordered title path. Never a relation predicate proof. */
  readTitleCards?(
    ids: readonly string[],
    projection: TitleCardProjection,
    deadline: number,
  ): Promise<TitleCardPage | null>;
  /** Full rated fallback with per-holder relation admission even when a sibling exhausts the group. */
  readTitleSubjects?(partition: number, ids: readonly string[]): Promise<SubjectSnapshot>;
  /** One routed cut including every requested scalar. Null requires the complete ordinary reader. */
  readCollectionCandidates?(
    ids: readonly string[],
    projection: CollectionCandidateProjection,
    deadline: number,
  ): Promise<CollectionCandidatePage | null>;
  /** Current Book names, text, language and word count. Positive tags require separate live relation evidence. */
  readBookFilterCandidates?(
    ids: readonly string[],
    deadline?: number,
  ): Promise<ReadonlyMap<number, SubjectSnapshot> | null>;
  /** Current text and presentation of a catalogue candidate. Null requests full hydration. */
  readCatalogueTextCandidate?(id: string): Promise<SubjectSnapshot | null>;
  /** Exact current name projection for installed Book TypeLists. Null requests full Source hydration. */
  readBookCandidateNames?(ids: readonly string[]): Promise<ReadonlyMap<number, SubjectSnapshot> | null>;
  /** Index-only complete input. Ordinary reader observations must not pay for creator projection. */
  readForIndex?(partition: number, ids: readonly string[]): Promise<SubjectSnapshot>;
  /** Optional ordinary writer source for distinct homes. Omitted members still use the stock reader. */
  readBookIndexCohort?(ids: readonly string[], birth?: true): Promise<ReadonlyMap<string, SubjectSnapshot>>;
  /** Exact current native support for one bounded credited-name projection. */
  creditSearch?: CreditSearchSource;
  /** Visible, non-redirected subjects of the partition and its position, in one snapshot. */
  count(partition: number): Promise<{ position: bigint; count: number }>;
  countPartitions?(
    partitions: readonly number[],
    options?: { includeRawAbsence?: boolean },
  ): Promise<ReadonlyMap<number, { position: bigint; count: number; rawEmpty?: boolean }>>;
  /**
   * Match membership in full adopted Global relations, applying current source fences and moderation.
   * Accept at most MAX_RELATION_FACET_PROBES probes, with every subject anchored to `partition`;
   * Invalid structural input rejects. Qualifiers use the bounded shared filter grammar and must be
   * admitted by the subject's current release; unsupported evidence remains not_proven. The aligned
   * array preserves order and duplicates. Value and every qualifier must hold on one statement;
   * evidence from repeated credits must never be combined. Qualified probes sharing a value share
   * one bounded native seek, retaining separate truth results.
   * Missing, hidden, taken-down and redirected subjects return false.
   * `true` and `false` are definitive current truth and absence. `not_proven` is bounded witness
   * uncertainty: the source could not prove membership within its bound, and it is never `false`.
   * Optional for historical mocks. Search must fail closed
   * when an overflow probe is needed and this method is absent.
   */
  /** Gather all indexed keys and current cuts before authorizing any page witness dispatch. */
  prepareRelationFacets?(probes: readonly RelationFacetProbe[]): Promise<RetainedRelationFacetPage>;
  prepareBookKeywords?(
    subjects: readonly string[],
    keywords: readonly string[],
    deadline: number,
    options?: Readonly<{ provisional: true }>,
  ): Promise<RetainedBookKeywordPage>;
  matchRelationFacets?(partition: number, probes: readonly RelationFacetProbe[]): Promise<RelationFacetMatch[]>;
  /** Read the complete adopted Global exampleOfWork selection for current visible releases. */
  readCompleteWorkLinks?(
    partition: number,
    ids: readonly string[],
    options?: Readonly<{ reserve?: (reservation: CompleteWorkLinkReservation) => void }>,
  ): Promise<ReadonlyMap<string, NativeWorkLinkEvidence>>;
}

/** Active public Collection counts for subjects in one partition. Only the count is read. */
export interface SubjectListingSource {
  /**
   * Counts by subject id. An id without a row is absent (count 0).
   * An id that routes to another partition throws `RangeError`.
   */
  read(partition: number, ids: readonly string[]): Promise<Map<string, number>>;
}

/** Returns the partition selected by the route in UUID bytes 10–11. */
export function subjectPartition(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Subject id must be a routable UUID');
  return partitionOf(route);
}
