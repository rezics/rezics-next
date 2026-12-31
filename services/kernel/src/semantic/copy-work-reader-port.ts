import type { Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import type { Access, AccessCheck, AccessClient, Actor } from '../request/access.ts';
import type { SessionComponent } from '../tokens/session.ts';
import type { SourceFenceTuple } from '../content/index.ts';
import type { CopyWorkDisclosureObservation, CopyWorkDisclosureState } from './copy-work-disclosure-contract.ts';
import type { IdentityMapping } from './identity-adapters/identity-epoch-contract.ts';
import type { SubjectSummary, SubjectSummaryObservation, SummaryDependencies } from './summaries.ts';
import type { Statement } from './item.ts';
import type { WorkReleaseCards } from './work-release-cards.ts';
import type { FacetPopulationSourceFactory } from './facet-population-contract.ts';

/** Native request authority supplied by the mounted Semantic caller. */
export type CopyWorkDisclosureDependencies = Readonly<{
  pool: Pool;
  access: Access;
  actor: Actor;
  routeKey: Uint8Array;
  deadline: number;
}>;

export type CopyWorkListPresentationDependencies = CopyWorkDisclosureDependencies &
  Readonly<{
    /** Only compositions that serve the selected logical homes from one physical pool opt in. */
    coLocatedHomes?: true;
  }>;
export type CopyWorkListPresentationOptions = Readonly<{
  languages?: readonly string[];
  /** Probe this selected Global genre directly, independent of the card's ordinary preview. */
  exactGenre?: string;
  workContext?: boolean;
  /** Search cards only. The supplied range properties come first among the three released counts. */
  bookCounts?: readonly string[];
  /** Live Search can distinguish printings of one Work within the ordinary four-property limit. */
  bookChoices?: 'catalogue' | 'workEditions';
  /** Independent live observation at Search's admitted release. Preferred targets are addresses, never evidence. */
  bookCardDetails?: Readonly<
    { digest: string; head: number } & ({ kind: 'preview' } | { kind: 'results'; preferred: readonly string[] })
  >;
  /** Read Subject placements independently from optional creative work credits and Book tags. */
  recommendation?: 'introductions' | 'authors';
}>;
export type SubjectIntroduction = Readonly<{ postId: string; revisionId: string; language: string }>;

export type CopyWorkListFact =
  | Readonly<{ kind: 'item'; id: string; labels: Record<string, string> }>
  | Readonly<{ kind: 'time'; year: number; month?: number; day?: number }>
  | Readonly<{ kind: 'quantity'; amount: string; unit: string }>
  | Readonly<{ kind: 'code'; value: string }>;

export type CopyWorkPendingFact = Exclude<CopyWorkListFact, { kind: 'item' }> | Readonly<{ kind: 'item'; id: string }>;

export type CopyWorkIndexedStatement = Readonly<{
  property: string;
  value: string;
  facet?:
    | Readonly<{ kind: 'item' | 'code' }>
    | Readonly<{ kind: 'time'; year: number; month?: number; day?: number }>
    | Readonly<{ kind: 'quantity'; amount: string; unit: string; indexedAmount?: number }>;
}>;

export type CopyWorkWorkKind = 'work' | 'release' | 'recording';
export type CopyWorkWorkTerm = Readonly<{ id: string; labels: Record<string, string> }>;
export type CopyWorkWorkValue =
  | Readonly<{ state: 'somevalue' }>
  | Readonly<{ state: 'novalue' }>
  | Readonly<{ state: 'unsupported' }>
  | Readonly<{
      state: 'value';
      kind: 'item';
      id: string;
      originalId: string;
      type: CopyWorkWorkTerm;
      labels: Record<string, string>;
    }>
  | Readonly<{ state: 'value'; kind: 'text'; text: string }>
  | Readonly<{ state: 'value'; kind: 'quantity'; amount: string; unit: string }>
  | Readonly<{ state: 'value'; kind: 'time'; calendar: 'gregorian'; year: number; month?: number; day?: number }>;
export type CopyWorkWorkQualifier = Readonly<{ property: CopyWorkWorkTerm; value: CopyWorkWorkValue }>;
export type CopyWorkWorkStatement = Readonly<{
  statementId: string;
  sourceId: string;
  direction: 'outgoing';
  property: CopyWorkWorkTerm;
  revision: number;
  release: string;
  rank: 'normal' | 'preferred';
  value: CopyWorkWorkValue;
  qualifiers:
    | Readonly<{ state: 'empty' }>
    | Readonly<{ state: 'unsupported' }>
    | Readonly<{ state: 'unavailable'; reason: 'limit' }>
    | Readonly<{ state: 'current'; items: CopyWorkWorkQualifier[] }>;
}>;
export type CopyWorkWorkSection =
  | Readonly<{ state: 'empty' }>
  | Readonly<{ state: 'withheld' }>
  | Readonly<{ state: 'unsupported' }>
  | Readonly<{ state: 'unavailable'; reason: 'native' | 'limit' | 'response_limit' }>
  | Readonly<{ state: 'current'; items: CopyWorkWorkStatement[]; overflow: boolean }>;
export type CopyWorkWorkContext =
  | Readonly<{ state: 'unavailable'; reason: 'native' | 'limit' | 'response_limit' }>
  | Readonly<{
      state: 'current';
      subjectId: string;
      type: CopyWorkWorkTerm;
      kind: CopyWorkWorkKind;
      creators: CopyWorkWorkSection;
      relations: CopyWorkWorkSection;
      dates: CopyWorkWorkSection;
    }>;

export type CopyWorkListPresentationResult = Map<
  string,
  { id: string; facts: Record<string, CopyWorkListFact[]>; workContext?: CopyWorkWorkContext } | null
>;

export type CopyWorkListNativeClose = Readonly<{
  provisional: CopyWorkListPresentationResult;
  /** Prepare outside each attempt's co-located repeatable-read checkout. */
  prepare(): Promise<(client: AccessClient) => Promise<boolean>>;
}>;

export type CopyWorkListPresentationVisit = Readonly<{
  /** Internal read keys only. The caller must discard bodies if the placement changes at finish. */
  introductions?: ReadonlyMap<string, SubjectIntroduction>;
  finish(): Promise<CopyWorkListPresentationResult | null>;
  nativeClose?(): CopyWorkListNativeClose;
}>;

/** Search-owned hit formatting and admission. Semantic consumes only this structural evidence port. */
export type CopyWorkSearchEvidencePort = Readonly<{
  validateHitOptions(request: { descriptions?: unknown; languages?: unknown; properties?: unknown }): {
    languages?: readonly string[];
  };
  chooseTexts(
    values: readonly Readonly<{ language: string; value: string }>[],
    languages: readonly string[] | undefined,
    original: string | undefined,
    map?: (value: string) => string,
  ): Record<string, string>;
  pendingFacts(
    subject: Readonly<{ statements: readonly CopyWorkIndexedStatement[] }>,
    properties: readonly string[],
  ): Map<string, CopyWorkPendingFact[]>;
  workContext: Readonly<{
    limits: Readonly<{
      entries: number;
      lookahead: number;
      qualifiers: number;
      labelBytes: number;
      hitBytes: number;
      pageBytes: number;
    }>;
    bytes(value: unknown): number;
    kind(identities: readonly string[]): CopyWorkWorkKind;
  }>;
}>;

export type CopyWorkDisclosureHeader = Readonly<{
  id: string;
  type: string;
  visibility: string;
  security: string;
  release: string | null;
  revision: number | null;
  source_epoch: number | null;
  source_position: string | null;
  redirect: string | null;
}>;
export type CopyWorkMembership =
  | Readonly<{ kind: 'works'; ids: readonly string[] }>
  | Readonly<{ kind: 'concealed' }>
  | Readonly<{ kind: 'overflow' }>;
export type CopyWorkSourceObservation = {
  header: CopyWorkDisclosureHeader;
  allowed: boolean;
  membership: CopyWorkMembership | null;
};
export type CopyWorkPartitionCut = Readonly<{ partition: number; epoch: number; position: bigint }>;
export type CopyWorkFenceObservation = Readonly<{
  taken: ReadonlySet<string>;
  cuts: readonly CopyWorkPartitionCut[];
}>;
export type CopyWorkSourceHomeObservation = Readonly<{
  found: Map<string, CopyWorkSourceObservation>;
  tuples: SourceFenceTuple[];
  owners: string[];
  cut: CopyWorkPartitionCut;
}>;
export type CopyWorkSummaryBatch = Readonly<{
  summaries: Map<string, SubjectSummary | null>;
  components: SubjectSummaryObservation['components'];
}>;
export type CopyWorkReleaseObservation = Readonly<{ release: Release; digest: string; head: number }>;

/** Native read producers used by the Semantic application; their transaction and accounting rules stay local. */
export type CopyWorkDisclosureNativeReader = Readonly<{
  requireDeadline(deadline: number): void;
  withinDeadline<T>(deadline: number, work: () => Promise<T>): Promise<T>;
  readActiveRelease(deps: CopyWorkDisclosureDependencies): Promise<CopyWorkReleaseObservation>;
  readIdentityMappings(
    deps: CopyWorkDisclosureDependencies,
    ids: readonly string[],
  ): Promise<Map<string, IdentityMapping | undefined>>;
  prepareChecks(deps: CopyWorkDisclosureDependencies, ids: readonly string[]): Promise<Map<string, AccessCheck>>;
  observeHome(
    deps: CopyWorkDisclosureDependencies,
    release: Release,
    home: number,
    ids: readonly string[],
    checks: ReadonlyMap<string, AccessCheck>,
  ): Promise<CopyWorkSourceHomeObservation>;
  readTakenFenceKeys(
    deps: CopyWorkDisclosureDependencies,
    tuples: readonly SourceFenceTuple[],
  ): Promise<CopyWorkFenceObservation>;
  readSummaries(
    deps: CopyWorkDisclosureDependencies,
    ids: readonly string[],
    options: { languages: readonly string[] },
  ): Promise<CopyWorkSummaryBatch>;
  observation(
    deps: CopyWorkDisclosureDependencies,
    results: Map<string, CopyWorkDisclosureState>,
    cuts: readonly CopyWorkPartitionCut[],
    digest: string | null,
    head: number | null,
  ): CopyWorkDisclosureObservation;
  isUnavailable(error: unknown): boolean;
  isRelationProperty(release: Release, property: string): boolean;
  fenceKey(tuple: SourceFenceTuple): string;
}>;

export type WorkReleaseCardMembershipLink = Readonly<{
  subject: string;
  property: string;
  statement: string;
  assertion?: Statement;
  related?: Record<string, SubjectSummary>;
  summary?: SubjectSummary | null;
}>;

export const workReleaseCardLimit = 20;
export const workReleaseCardFieldLimit = 32;
export const workReleaseCardProperties = [
  'schema:gamePlatform',
  'wdt:P437',
  'schema:inLanguage',
  'schema:datePublished',
  'schema:creativeWorkStatus',
  'wdt:P5804',
  'rezics:releaseStatus',
  'schema:contentRating',
  'schema:publisher',
  'schema:producer',
  'wdt:P178',
  'wdt:P162',
  'wdt:P2899',
] as const;
export const workReleaseCardQualifierLimit = 64;
export const workReleaseCardReferenceLimit = 32;
export const workReleaseCardReferencePartLimit = 64;
export const workReleaseCardStatementBytes = 64 * 1024;
export const workReleaseCardResponseBytes = 2 * 1024 * 1024;

export type WorkReleaseCardsInput = Readonly<{
  pool: Pool;
  routeKey: Uint8Array;
  subject: string;
  context?: string;
  defaults?: Readonly<Record<string, 'inherit' | 'suppress'>>;
  links: readonly WorkReleaseCardMembershipLink[];
  caughtUp: boolean;
  release: Release;
  languages: readonly string[];
  deadline: number;
  seen: readonly SessionComponent[];
  authorizeSummary?: SummaryDependencies['authorize'];
}>;

export type CopyWorkListReader = (
  deps: CopyWorkListPresentationDependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
) => Promise<CopyWorkListPresentationResult>;
export type CopyWorkListOpening = () => Promise<CopyWorkListPresentationVisit>;

/** Effectful native operations installed by the process composition root. */
export type CopyWorkReaderPort = Readonly<{
  searchEvidence: CopyWorkSearchEvidencePort;
  copyWorkDisclosure: CopyWorkDisclosureNativeReader;
  readWorkReleaseCards(input: WorkReleaseCardsInput): Promise<WorkReleaseCards>;
  createFacetPopulationSource: FacetPopulationSourceFactory;
  readListPresentationFacts: CopyWorkListReader;
  prepareListPresentationFacts(...args: Parameters<CopyWorkListReader>): Promise<CopyWorkListPresentationVisit>;
  openBookListPresentationOnSummary?(...args: Parameters<CopyWorkListReader>): Promise<CopyWorkListOpening | undefined>;
}>;
