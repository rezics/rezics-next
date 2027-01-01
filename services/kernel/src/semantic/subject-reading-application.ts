import { chooseArtwork } from '@rezics/composition/display';
import {
  applyArtworkCrop,
  artworkChoices,
  coverChoices,
  imageRatio,
  type SubjectArtwork,
  previewSubjectsLimit,
  type SubjectPreviewDetails,
  type ArtworkTarget,
} from './subject-artwork.ts';
import { isDeepStrictEqual } from 'node:util';
import { readSummaryWitness, summaryPositionRegion } from './summary-currentness.ts';
import type { AccessWorkAccounting } from '../access/work.ts';
import type { AnonymousSubjectDecision, AnonymousSubjectRead } from '../access/subject-read-observation.ts';
import { collectionProfile, type CollectionProfile, type Release } from '@rezics/definitions/contract';
import type { Source } from '@rezics/definitions/bulk';
import { publicationDate } from './publication-date.ts';
import type { Pool, PoolClient } from 'pg';
import type { ContentCoverRef, ContentImportedFieldGroup } from './contract/domain-ports.ts';
import type { SubjectComponent } from './contract/subject-values.ts';
import type {
  CoverSummary,
  RelatedSubjectSummary,
  SubjectSummary,
  SubjectSummaryObservation,
  SummaryCoverState,
  SummaryMismatch,
  SummarySources,
} from './contract/summaries.ts';
export type {
  CoverSummary,
  RelatedSubjectSummary,
  SubjectSummary,
  SubjectSummaryObservation,
  SummaryCoverState,
} from './contract/summaries.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import type {
  SubjectReadingAuthorizationPort,
  SubjectGlobalReleaseHeads,
  SubjectReadingNativePort,
  SubjectReadingFenceTuple,
  SubjectReadingFence,
} from './contract/subject-reading.ts';
import type { ContextRecord } from './context.ts';
import { FencePending, fencedIds, fenceKey, withoutFencedEntries, type CandidateSource } from './fences.ts';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { accessRoot } from '../access/derived-access.ts';
import { takeBookDetailCheck } from '../access/subject-detail-read.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { deadlineFor } from '../request/deadline.ts';
import {
  hasQueryAccounting,
  partitionReadClient,
  partitionReadClients,
  withBoundedIndependentReads,
} from '../database/pool.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readSnapshotPartitions } from '../database/read-snapshot.ts';
import { readPartition } from '../partition/partition.ts';
import {
  accessCheck,
  type Access,
  type AccessCheck,
  type AccessClient,
  type Actor,
  type ReadDecisionEligibility,
  type ReadDecisions,
} from '../request/access.ts';
import {
  authorizeObservedSubjectIdentity,
  readAuthorizedSubjectIdentity,
  prepareSubjectReadDecisions,
  relatedReadDecisionEligibility,
  relatedReadEligibility,
  type SubjectDetailIdentity,
} from './eligibility.ts';
import { factDataTypes, isRelationProperty, resolveItem, type FactRow, type Item, type Statement } from './item.ts';
import { propertySlotViews, slotId, slotView, type GlobalPropertySlotReader } from './slots.ts';
import { chooseLabel } from './language.ts';
import readSummaries from './summaries-read.sql';
import currentCountMaintenance from './book-count-maintenance-current.sql';
import readRequestedLanguageSummaries from './summaries-requested-language.sql';
import { boundedLabelLanguages, summaryLanguageProofKeys, summaryStatementName } from './summary-language-proof.ts';
import {
  readBookSummaryPublicationBasis,
  readSummaryRepresentativeSlots,
  summaryKeys,
  type BookSummaryPublicationInputs,
} from './book-summary-publication-basis.ts';
import { currentReadSnapshot, withBookDetailObservation, withReadTransaction } from './read.ts';
import { withBookSummaryListOpening } from './book-summary-list-opening.ts';
import {
  SubjectProjectionPreparingError,
  SubjectRedirectError,
  SubjectSourceDisclosureChangedError,
  type SubjectLinkWaitReason,
} from './contract/subject-errors.ts';
import {
  selectedSynopsisFact,
  redactSynopsisFact,
  type SelectedSynopsisInput,
  type SelectedSynopsisResult,
} from './selected-synopsis.ts';
import {
  observeReviewedPersonIdentity,
  type ReviewedPersonEndpoint,
  type ReviewedPersonSource,
} from './reviewed-person-identity.ts';
import {
  privateLinks,
  readsPrivateStatements,
  refreshStatementReaderAuthorization,
  statementAudience,
} from './statement-reader.ts';
import {
  currentRelationFacts,
  currentRelationKey,
  publicBookHolders,
  readGlobalRelationPreviews,
  type CurrentRelationCandidate,
  type GlobalRelationPreview,
} from './current-relations.ts';
import { readSourceRecords } from './source-records.ts';
import { LINKS_CONSUMER, linksCaughtUp, subjectLinksCovered, subjectLinkWaitDeadline } from './link-freshness.ts';
import { rememberPublicPresentation } from './book-presentation-inputs.ts';
import type { readBookDisplayPoint } from './book-detail-display.ts';
import { readBookDetailLabel } from './book-detail-label.ts';
import { readBookDetailBirthKeyword } from './book-detail-birth.ts';
import readSubjectIdentity from './read-subject-identity.sql';
import readSubjectStatement from './read-subject.sql';
import readHiddenStatement from './subject-read-hidden.sql';
import { requireRelationRanges } from './relation-receiver-coverage.ts';
import listOutboundLinks from './list-outbound-links-by-property.sql';
import { linkScanLimit, linkWindow, outboundKey } from './link-window.ts';
import readPropertySources from './read-subject-property-sources.sql';
import readSourceMembers from './source-records-members.sql';
import {
  loadRelated,
  loadRelatedIdentities,
  loadRelatedIdentityWithAccess,
  readRelated as readRelatedNative,
  type readBookRelatedReference,
} from './related-subject-read.ts';
import { readCoveredSubjectPrimary } from './subject-detail-primary-batch.ts';
export type { RelatedState } from './related-subject-read.ts';
import { RELATED_SUBJECT_BATCH_LIMIT as BATCH_LIMIT } from './contract/subject-values.ts';
import { memoizedValue } from '../memoized.ts';
import {
  authorizedContextMetadata,
  contextNativeActions,
  ContextDirectoryPreparingError,
} from './context-application.ts';
import { readViewerActions } from '../access/viewer-actions.ts';
import {
  type ViewerActionBinding,
  type ViewerActionBindings,
  type ViewerActionResource,
  type ViewerActionResources,
} from '../access/index.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import readSubjectPublicStatesStatement from './viewer-actions.sql';

export type SubjectReadingRuntime = Readonly<{
  pool: Pool;
  access: Access;
  actor: Actor;
  routeKey: Uint8Array;
  deadline: number;
  clock: () => Date;
  work?: AccessWorkAccounting;
}>;

type SubjectDocumentRead = {
  document: {
    availability: string;
    subjectId: string;
    candidateId: string;
    digest: string;
    language: string;
  } | null;
  anchors: readonly { partition: { partitionNo: number }; epoch: number; position: bigint }[];
} | null;
type SubjectCharacterDocumentsRead = {
  documents: Record<string, unknown>;
  anchors: readonly { partition: { partitionNo: number }; epoch: number; position: bigint }[];
};
export type SubjectReadingPorts = SubjectReadingNativePort<
  SubjectReadingRuntime,
  Pool | Pick<PoolClient, 'query'>,
  Release,
  ContextRecord,
  SubjectDocumentRead,
  SubjectCharacterDocumentsRead,
  ContentCoverRef,
  SubjectFenceTuple,
  SubjectFence
> &
  Readonly<{
    readBookRelatedReference?: typeof readBookRelatedReference;
    readBookDisplayPoint?: typeof readBookDisplayPoint;
    readPublishedBookSummary?(
      runtime: SubjectReadingRuntime,
      original: string,
      languages: readonly string[],
      digest: string,
      prepareDecisions: () => Promise<SubjectSummaryBatchAuthorizer>,
    ): Promise<SubjectSummary | undefined>;
  }>;

type SubjectFenceTuple = SubjectReadingFenceTuple & { field_group: ContentImportedFieldGroup };
type SubjectFence = SubjectReadingFenceTuple & { field_group: ContentImportedFieldGroup } & SubjectReadingFence;

type YieldSubjectAdmission = <T>(wait: () => Promise<T>) => Promise<T>;

export type SubjectReadOptions = {
  includeCountMaintenance?: boolean;
  anonymousDetail?: boolean;
  batchPrimary?: boolean;
  readPublishedBookSummary?: (original: string, digest: string) => Promise<SubjectSummary | undefined>;
  reviewIdentity?: ReviewedPersonSource;
  selectedSynopsis?: { input: SelectedSynopsisInput; admit: () => Promise<boolean> };
  languages?: readonly string[];
  authorize?: SummaryDependencies['authorize'];
  prepareSummaryBatch?: () => Promise<SubjectSummaryBatchAuthorizer>;
  reuseSnapshotEvidence?: boolean;
  seen?: readonly SubjectComponent[];
  observeMissingCheckpoint?: boolean;
  deadline?: number;
  prepareAuthorization?: () => Promise<AccessCheck>;
  prepareAuthorize?: (id: string) => Promise<AccessCheck>;
  readAs?: <T>(read: () => Promise<T>) => Promise<T>;
  yieldAdmission?: YieldSubjectAdmission;
};
export type SubjectReadResult = {
  maintainedWordCount?: string;
  selectedSynopsis?: SelectedSynopsisResult;
  reviewedIdentity?: ReviewedPersonEndpoint | null;
  subject: Item;
  account: { id: string } | null;
  summary: SubjectSummary | null;
  component: SubjectComponent;
};
export type SubjectSummaryReader = (
  deps: SummaryDependencies | SummaryReaderDependencies,
  ids: readonly string[],
  options?: SummaryReadOptions,
) => Promise<Map<string, DisplaySummary | null>>;
export type SubjectReadingPageRequest = {
  runtime: SubjectReadingRuntime;
  subject: string;
  context: string;
  languages: readonly string[];
  authorization: SubjectReadingAuthorizationPort<AccessCheck, YieldSubjectAdmission> & {
    prepareSummaryBatch: () => Promise<SubjectSummaryBatchAuthorizer>;
  };
  runNative: <T>(read: (yieldAdmission?: YieldSubjectAdmission) => Promise<T>) => Promise<T>;
  readAs: <T>(read: () => Promise<T>) => Promise<T>;
  seen: readonly SubjectComponent[];
  observeMissingCheckpoint?: boolean;
  selectedSynopsis?: SelectedSynopsisInput;
  reviewIdentity?: ReviewedPersonSource;
  includeViewerActions?: boolean;
  includeCountMaintenance?: boolean;
  includeDocuments?: boolean;
  viewerActionBindings?: ViewerActionBindings;
};
export type SubjectReadingPageAnswer = {
  subject: Item;
  collection?: CollectionProfile;
  maintainedWordCount?: string;
  selectedSynopsis?: SelectedSynopsisResult;
  reviewedIdentity?: ReviewedPersonEndpoint | null;
  account: { id: string } | null;
  summary: SubjectSummary | null;
  related: Record<
    string,
    {
      labels: Record<string, string>;
      redirect?: string;
      type?: string;
      types?: string[];
      cover?: CoverSummary | null;
    }
  >;
  documents?: Record<string, unknown>;
  viewerActions?:
    | { state: 'available'; actions: { action: string; operations: string[] }[] }
    | { state: 'unavailable' };
};
export type SubjectReadingPageResult =
  | { kind: 'not-found' }
  | { kind: 'redirect'; from: string; to: string }
  | {
      kind: 'answer';
      answer: SubjectReadingPageAnswer;
      revision: number;
      anchors: readonly SubjectComponent[];
      private: boolean;
    };

export type DisplaySummary = SubjectSummary & { date?: string };
export type SummaryReadOptions = {
  /** Explicit opt-in for the bounded preview reader only. Keys are admitted terminal identities. */
  artwork?: Map<string, SubjectPreviewDetails>;
  artworkTarget?: ArtworkTarget;
  coverAspectRatio?: number;
  languages?: readonly string[];
  publicationDateFor?: ReadonlySet<string>;
  /** Optional inverse-page facts must use the same snapshot as the holder decisions. */
  observeReleaseHolders?: (client: PoolClient, summaries: ReadonlyMap<string, DisplaySummary | null>) => Promise<void>;
  /** Internal Book composition, called only on the successful anonymous Summary snapshot. */
  observeBookSummaries?: (
    summaries: ReadonlyMap<string, DisplaySummary | null>,
    lookahead: string | undefined,
    client: AccessClient,
  ) => Promise<void>;
};
export type BookPageSummaryOptions = Pick<SummaryReadOptions, 'languages' | 'observeBookSummaries'> & {
  limit: number;
  retainClose?: true;
};
export type BookPageSummaries = {
  /** One entry per input. The membership-only position has no display summary. */
  summaries: ReadonlyMap<string, DisplaySummary | null>;
  /** A native allowed Book at which to stop before consuming its raw position. */
  lookahead?: string;
  /** Recheck a rebuilt page on the caller's final native snapshot. */
  prepareClose?(): Promise<(client: AccessClient) => Promise<boolean>>;
};
type BookPageSelection = { limit: number; lookahead?: string };
export type SummaryDependencies = {
  /** Compatibility input; the executor binds the live same-pool snapshot, never a pool.query facade. */
  client: Pick<PoolClient, 'query'>;
  pool: Pool;
  /** Trusted server routing configuration; never selected by the reader. */
  routeKey: Uint8Array;
  deadline?: number;
  /** The active release, resolved once by the caller for the whole page. */
  release: Release;
  authorize: (client: Pick<PoolClient, 'query'>, id: string, batch: readonly string[]) => Promise<boolean>;
  /** Prepare the ordinary permission formula for rows proven visible on its read snapshot. */
  prepareSnapshotDecisions?: () => Promise<SubjectSummaryBatchAuthorizer>;
  /** Reader suitability policy. Withholding an image never withholds the subject. */
  maySeeCover?: (media: string, subject: string) => boolean;
};
export type SummaryReaderDependencies = {
  pool: Pool;
  routeKey: Uint8Array;
  access: Access;
  actor: Actor;
  deadline: number;
  work?: AccessWorkAccounting;
  /** A standalone catalogue must still be reading its admitted activation, even for an empty disclosure. */
  expectedBookRelease?: Readonly<{ digest: string; head: number; stale(): Error }>;
  maySeeCover?: SummaryDependencies['maySeeCover'];
};
type SummaryAuthorize = SummaryDependencies['authorize'];
type SummaryProjectionDependencies = Omit<SummaryDependencies, 'authorize' | 'deadline'> & {
  deadline: number;
} & (Pick<SummaryDependencies, 'authorize'> | { decideBook: SubjectSummaryBatchAuthorizer });
type Batches = readonly (readonly string[])[];
export type SubjectSummaryBatchAuthorizer = ((
  client: AccessClient,
  ids: readonly string[],
  eligibility?: ReadDecisionEligibility,
) => Promise<ReadonlyMap<string, boolean>>) & { anonymousSubjectRead?: AnonymousSubjectRead };

export function canBatchSummaryDecisions({ access, work }: Pick<SummaryReaderDependencies, 'access' | 'work'>) {
  return Boolean(access.prepareReadDecisions && !work && accessRoot(access) === access);
}

export async function prepareSummaryDecisions(
  deps: Pick<SummaryReaderDependencies, 'access' | 'actor' | 'pool' | 'deadline'>,
  prepared: Promise<ReadDecisions> = prepareSubjectReadDecisions(deps),
): Promise<SubjectSummaryBatchAuthorizer> {
  const decisions = await prepared;
  const related = relatedReadDecisionEligibility();
  return async (client, ids, eligibility = related) => {
    const allowed = new Map<string, boolean>();
    for (let offset = 0; offset < ids.length; offset += 200) {
      const batch = ids.slice(offset, offset + 200);
      const read = await decisions.decide(client, {
        action: 'subject:read',
        resourceType: 'semantic.subject',
        ids: batch,
        eligibility,
      });
      for (const id of batch) allowed.set(id, read[id]?.allowed === true);
    }
    return allowed;
  };
}
export type SummaryObservationOptions = {
  coverAspectRatio?: number;
  languages?: readonly string[];
  displayFallback?: boolean;
  /** Reproject all originals and compare exact native witnesses if their home positions advance. */
  exactSubjectCurrentness?: boolean;
};
type ObserveSummaries = (
  sources: SummarySources,
  batches: Batches,
  disclosed: ReadonlySet<string>,
  covers: ReadonlyMap<string, SummaryCoverState>,
  client: Pick<PoolClient, 'query'>,
  onlyOriginals: boolean,
) => Promise<void>;
type BookSummaryProjection = {
  languages: readonly string[];
  summary: SubjectSummary;
  inputs: BookSummaryPublicationInputs;
  coverState: SummaryCoverState;
};
type ObserveBookPublication = {
  profiles: readonly (readonly string[])[];
  retain(projections: BookSummaryProjection[]): void;
};

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const preparations = new WeakMap<SummaryAuthorize, (batches: Batches) => Promise<SummaryAuthorize>>();

/** Preserve the callable related-read adapter, and expose preparation to the batch owner.
 * Preparation never runs while the final snapshot is checked out. Only the returned
 * native checks execute on that snapshot; no allow decision is retained.
 */
export function summaryAuthorization(
  prepare: (id: string, batch: readonly string[]) => Promise<AccessCheck>,
  prepareBatch?: () => Promise<SubjectSummaryBatchAuthorizer>,
): SummaryAuthorize {
  const authorize: SummaryAuthorize = async (client, id, batch) =>
    routeOf(id) === null ? false : (await prepare(id, batch))(client);
  preparations.set(authorize, async (batches) => {
    if (prepareBatch) {
      const ids = [...new Set(batches.flat().filter((id) => routeOf(id) !== null))];
      if (!ids.length) return async () => false;
      const decide = await prepareBatch();
      let decidedClient: AccessClient | undefined;
      let pending: Promise<ReadonlyMap<string, boolean>> | undefined;
      const admitted = new Set(ids);
      return async (client, id) => {
        if (!admitted.has(id)) return false;
        if (decidedClient !== client) {
          decidedClient = client;
          pending = decide(client, ids);
        }
        return (await pending!).get(id) === true;
      };
    }
    const checks = new Map<string, AccessCheck>();
    for (const batch of batches) {
      for (const id of new Set(batch)) {
        if (routeOf(id) !== null && !checks.has(id)) checks.set(id, await prepare(id, batch));
      }
    }
    return async (client, id) => (await checks.get(id)?.(client)) ?? false;
  });
  return authorize;
}

class SummaryPlanChanged extends Error {
  constructor(readonly representatives: Map<string, string>) {
    super('Subject summary representative plan changed');
  }
}

type StoredStatement = Pick<Statement, 'rank' | 'value'> & {
  qualifiers?: { property: string; value: Statement['value'] }[];
};
type Row = {
  id: string;
  type: string;
  labels: Record<string, string>;
  descriptions: Record<string, string>;
  description_sources: Record<string, ContentCoverRef['source']> | null;
  original: string | null;
  choices: { property: string; statement: StoredStatement; id: string }[];
};

function disclosedDescriptions(row: Row, withheld: readonly string[] = []) {
  if (!withheld.length) return row.descriptions;
  const visible = { ...row.descriptions };
  for (const language of withheld) delete visible[language];
  return visible;
}

function content(statement: StoredStatement | undefined): string | null {
  return statement?.value.type === 'value' && typeof statement.value.content === 'string'
    ? statement.value.content
    : null;
}
function image(row: Row): string | null {
  return content(coverChoices(row.choices)[0]?.statement);
}

// A published Book card carries one media witness. A crop or an alternative needs
// the full current selection and its source checks, including on representative editions.
function needsArtworkSelection(row: Row) {
  const images = coverChoices(row.choices);
  return images.length > 1 || !!images[0]?.statement.qualifiers?.length;
}

const PUBLICATION_DATE = 'schema:datePublished';

function representativeEdition(row: Row, label: SubjectSummary['label']): string | null {
  const editions = row.choices
    .filter((choice) => choice.property === 'rezics:representativeEdition')
    .map((choice) => choice.statement);
  const language = (statement: StoredStatement) =>
    statement.qualifiers?.find((part) => part.property === 'schema:inLanguage');
  return content(
    editions.find((statement) => {
      const qualifier = language(statement);
      return label !== null && qualifier?.value.type === 'value' && qualifier.value.content === label.language;
    }) ??
      editions.find((statement) => !language(statement)) ??
      editions[0],
  );
}

type RepresentativeSlots = ReadonlyMap<string, NonNullable<BookSummaryPublicationInputs['representatives']>>;

async function readSummaryInputRows(
  client: AccessClient,
  subjects: ReturnType<typeof summaryKeys>,
  slots: RepresentativeSlots | undefined,
  {
    languages,
    labelLanguages,
    displayFallback = false,
    gallery = false,
    dateTypes = [],
    publicationDateFor,
  }: {
    languages: readonly string[];
    labelLanguages?: readonly string[] | undefined;
    displayFallback?: boolean;
    gallery?: boolean;
    dateTypes?: string[];
    publicationDateFor?: ReadonlySet<string> | undefined;
  },
) {
  const proofKeys = labelLanguages === undefined && !displayFallback ? summaryLanguageProofKeys(languages) : [];
  // A requested-language singleton can find its representative slots in the
  // same snapshot as their selected facts. Publication callers still retain the slots.
  const inlineRepresentatives = slots === undefined && subjects.length === 1 && proofKeys.length > 0;
  const selectedSlots = inlineRepresentatives
    ? undefined
    : (slots ?? (await readSummaryRepresentativeSlots(client, subjects)));
  const name = inlineRepresentatives
    ? 'semantic_single_summary_language_editions_v1'
    : summaryStatementName(subjects.length, proofKeys.length > 0, Boolean(selectedSlots?.size), dateTypes.length > 0);
  const input = {
    context_id: GLOBAL_SUBJECT_CONTEXT,
    subjects: subjects.map((key) => ({
      ...key,
      image: slotId(key.id, 'schema:image'),
      ...(gallery ? { gallery: slotId(key.id, 'rezics:galleryImage') } : {}),
      original: slotId(key.id, 'schema:inLanguage'),
      publication_date: dateTypes.length && publicationDateFor?.has(key.id) ? slotId(key.id, PUBLICATION_DATE) : null,
      representatives: inlineRepresentatives ? null : (selectedSlots?.get(key.id) ?? []),
    })),
    publication_date_types: dateTypes,
  };
  const found = (
    proofKeys.length
      ? await nativeSourceQuery(
          client,
          readRequestedLanguageSummaries,
          { ...input, requested_language_keys: proofKeys },
          'compiled',
          name,
        )
      : await nativeSourceQuery(
          client,
          readSummaries,
          {
            ...input,
            bounded_labels: labelLanguages !== undefined,
            label_languages: [...(labelLanguages ?? [])],
            display_fallback: displayFallback,
          },
          'compiled',
          name,
        )
  ) as Row[];
  return new Map(found.map((row) => [row.id, row]));
}

/** The caller has already checked Access, Definitions and representative slots on this snapshot. */
export async function sameBookSummarySelections(
  client: AccessClient,
  slots: RepresentativeSlots,
  books: readonly {
    original: string;
    languages: readonly string[];
    label: SubjectSummary['label'];
    description: SubjectSummary['description'];
    inputs: BookSummaryPublicationInputs;
  }[],
  editions: readonly { id: string; media: string | null }[],
) {
  const keys = summaryKeys([...books.map(({ original }) => original), ...editions.map(({ id }) => id)]);
  if (!keys.length) return true;
  const common = books[0]?.languages ?? [];
  const languages = books.every((book) => isDeepStrictEqual(book.languages, common)) ? common : [];
  const rows = await readSummaryInputRows(client, keys, slots, { languages });
  for (const { original, languages, label, description, inputs } of books) {
    const row = rows.get(original);
    if (row?.type !== 'schema:Book' || needsArtworkSelection(row)) return false;
    const current = chooseLabel(row.labels, languages, row.original);
    if (!isDeepStrictEqual(label, current)) return false;
    if (!isDeepStrictEqual(row.description_sources, inputs.descriptionSources?.sources ?? null)) return false;
    const descriptions = disclosedDescriptions(row, inputs.descriptionSources?.withheld);
    if (!isDeepStrictEqual(description, chooseLabel(descriptions, languages, row.original) ?? undefined)) return false;
    const direct = image(row);
    if (direct ? inputs.representatives !== null || direct !== inputs.media : inputs.representatives === null)
      return false;
    if (!direct && representativeEdition(row, current) !== inputs.edition) return false;
  }
  return editions.every(({ id, media }) => {
    const row = rows.get(id);
    return row !== undefined && !needsArtworkSelection(row) && image(row) === media;
  });
}

/** One bounded, shared display projection. Unknown and undisclosed ids remain explicit null entries. */
async function readSubjectSummaries(
  ports: SubjectReadingPorts,
  deps: SummaryDependencies | SummaryReaderDependencies,
  ids: readonly string[],
  options: SummaryReadOptions = {},
): Promise<Map<string, DisplaySummary | null>> {
  return readSummaryBatch(ports, deps, ids, options);
}

async function readBookPageSummaries(
  ports: SubjectReadingPorts,
  deps: SummaryReaderDependencies,
  ids: readonly string[],
  { limit, languages = [], observeBookSummaries, retainClose }: BookPageSummaryOptions,
): Promise<BookPageSummaries> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Invalid Book summary page size');
  const page: BookPageSelection = { limit };
  const summaries = await readSummaryBatch(ports, deps, ids, {
    languages,
    ...(observeBookSummaries && { observeBookSummaries }),
    bookPage: page,
  });
  const selection = { summaries, ...(page.lookahead !== undefined && { lookahead: page.lookahead }) };
  if (!retainClose || deps.actor.kind !== 'anonymous' || !canBatchSummaryDecisions(deps)) return selection;
  const originals = [...ids];
  const requested = [...languages];
  const expected = structuredClone(selection);
  return {
    ...selection,
    async prepareClose() {
      const decide = await prepareSummaryDecisions(deps);
      return async (client) => {
        requireAccessDeadline(deps.deadline);
        const active = await ports.readActiveRelease(client);
        if (!active) return false;
        const currentPage: BookPageSelection = { limit };
        const { summaries: current } = await projectSummaries(
          ports,
          {
            pool: deps.pool,
            routeKey: deps.routeKey,
            deadline: deps.deadline,
            ...(deps.maySeeCover ? { maySeeCover: deps.maySeeCover } : {}),
            client,
            release: active.release,
            decideBook: decide,
          },
          originals,
          { languages: requested, releaseHome: true, bookPage: currentPage },
        );
        return currentPage.lookahead === expected.lookahead && isDeepStrictEqual(current, expected.summaries);
      };
    },
  };
}

async function readBookSummaryPublications(
  ports: SubjectReadingPorts,
  deps: SummaryReaderDependencies,
  original: string,
  profiles: readonly (readonly string[])[],
) {
  if (deps.actor.kind !== 'anonymous' || !canBatchSummaryDecisions(deps) || deps.maySeeCover || !profiles.length)
    return [];
  let publications: BookSummaryProjection[] = [];
  await readSummaryBatch(ports, deps, [original], {
    languages: profiles[0]!,
    observeBookPublication: {
      profiles,
      retain(projections) {
        publications = projections;
      },
    },
  });
  return publications;
}

/** Read the ordinary projection and retain its actual source homes for a
 * composing native reader. No owner connection survives the returned promise.
 */
async function readSubjectSummaryObservation(
  ports: SubjectReadingPorts,
  deps: SummaryReaderDependencies,
  ids: readonly string[],
  {
    languages = [],
    displayFallback = false,
    exactSubjectCurrentness = false,
    coverAspectRatio,
  }: SummaryObservationOptions = {},
): Promise<SubjectSummaryObservation> {
  const originals = [...ids];
  const selectedLanguages = [...languages];
  const labels = boundedLabelLanguages(selectedLanguages);
  async function read(previous?: { sources: SummarySources; at: string | undefined }) {
    let sources: SummarySources = [];
    let batches: Batches = [];
    let disclosed: ReadonlySet<string> = new Set();
    let covers: ReadonlyMap<string, SummaryCoverState> = new Map();
    const exact: {
      witness: Awaited<ReturnType<typeof readSummaryWitness>>;
      region: Awaited<ReturnType<typeof summaryPositionRegion>>;
    } = { witness: { status: 'dependent-source' }, region: null };
    const summaries = await readSummaryBatch(ports, deps, originals, {
      languages: selectedLanguages,
      labelLanguages: labels,
      displayFallback,
      ...(coverAspectRatio !== undefined && { coverAspectRatio }),
      async observe(observed, selected, visible, states, client, onlyOriginals) {
        sources = observed;
        batches = selected;
        disclosed = visible;
        covers = states;
        if (!exactSubjectCurrentness) return;
        if (previous) exact.region = await summaryPositionRegion(client, previous.sources, sources, originals);
        if (onlyOriginals && batches[0]!.every((id) => disclosed.has(id))) {
          exact.witness = await readSummaryWitness(client, deps, batches[0]!, previous?.at);
        }
      },
    });
    return { sources, batches, disclosed, covers, summaries, ...exact };
  }
  const initial = await read();
  const { sources, batches, disclosed, covers, summaries } = initial;
  return {
    summaries,
    covers,
    components: sources,
    async current(onMismatch) {
      requireAccessDeadline(deps.deadline);
      if (exactSubjectCurrentness) {
        const first = initial.witness;
        const fresh = await read({ sources, at: first.status === 'complete' ? first.at : undefined });
        const compare = (): SummaryMismatch | undefined => {
          const homes = new Map(fresh.sources.map((home) => [home.partition, home]));
          if (homes.size !== sources.length) return 'source-missing';
          let advanced = false;
          for (const source of sources) {
            const home = homes.get(source.partition);
            if (!home) return 'source-missing';
            if (home.epoch !== source.epoch) return 'source-epoch';
            if (home.position < source.position) return 'source-position';
            if (home.position > source.position) advanced = true;
          }
          if (!isDeepStrictEqual(disclosed, fresh.disclosed) || !isDeepStrictEqual(batches, fresh.batches))
            return 'subject-access';
          if (!isDeepStrictEqual(summaries, fresh.summaries) || !isDeepStrictEqual(covers, fresh.covers))
            return 'subject-projection';
          const last = fresh.witness;
          if (first.status !== 'complete' || last.status !== 'complete') {
            if (first.status !== last.status || last.status === 'disclosure-changed') return 'subject-witness';
            return advanced ? 'source-position' : undefined;
          }
          if (first.subjects !== last.subjects) return 'subject-witness';
          if (first.head !== last.head || first.digest !== last.digest) return 'release-head';
          return undefined;
        };
        const mismatch = compare();
        if (fresh.region)
          console.info(
            JSON.stringify({
              event: 'semantic.summary-position-revalidation',
              ...fresh.region,
              initialWitness: first.status,
              currentWitness: fresh.witness.status,
              result: mismatch ?? 'current',
            }),
          );
        requireAccessDeadline(deps.deadline);
        if (mismatch) onMismatch?.(mismatch);
        return mismatch === undefined;
      }
      // Reprepare native disclosure outside the source snapshot. The same
      // initial and representative batches preserve related-read eligibility.
      const checks: AccessCheck[] = [];
      for (const batch of batches) {
        for (const id of new Set(batch)) {
          if (!disclosed.has(id)) continue;
          const route = routeOf(id);
          if (route === null) continue;
          checks.push(
            await accessCheck(
              deps.access,
              deps.actor,
              'subject:read',
              { route, id, eligibility: relatedReadEligibility({ route, id }, batch) },
              { pool: deps.pool, deadline: deps.deadline, ...(deps.work ? { work: deps.work } : {}) },
            ),
          );
        }
      }
      const mismatch = await withReadTransaction(
        deps.pool,
        async (client) => {
          const current = await readSnapshotPartitions(
            client,
            sources.map((source) => source.partition),
          );
          for (const source of sources) {
            const found = current.get(source.partition);
            if (!found) return 'source-missing' as const;
            if (found.epoch !== source.epoch) return 'source-epoch' as const;
            if (found.position !== source.position) return 'source-position' as const;
          }
          for (const check of checks) if (!(await check(client))) return 'subject-access' as const;
          return null;
        },
        deps.deadline,
      );
      if (mismatch !== null) onMismatch?.(mismatch);
      return mismatch === null;
    },
  };
}

type SummaryBatchOptions = SummaryReadOptions & {
  observe?: ObserveSummaries;
  labelLanguages?: readonly string[];
  displayFallback?: boolean;
  bookPage?: BookPageSelection | undefined;
  observeBookPublication?: ObserveBookPublication;
};

async function readSummaryBatch(
  ports: SubjectReadingPorts,
  deps: SummaryDependencies | SummaryReaderDependencies,
  ids: readonly string[],
  { observeBookSummaries, observeReleaseHolders, ...projection }: SummaryBatchOptions,
): Promise<Map<string, DisplaySummary | null>> {
  const { observe, bookPage, coverAspectRatio, artwork } = projection;
  if (!(deps.routeKey instanceof Uint8Array) || deps.routeKey.byteLength < 32)
    throw new TypeError('Subject summaries require the server route key');
  if (deps.deadline !== undefined) requireAccessDeadline(deps.deadline);
  if (ids.length > 256) throw new RangeError('Subject summaries accept at most 256 ids');
  if (coverAspectRatio !== undefined && (!Number.isFinite(coverAspectRatio) || coverAspectRatio <= 0))
    throw new RangeError('A cover frame requires a positive aspect ratio');
  if (artwork && ids.length > previewSubjectsLimit) throw new RangeError('Too many Subject previews');
  const results = new Map<string, SubjectSummary | null>(ids.map((id) => [id, null]));
  if (!ids.length) return results;
  const deadline = deps.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const authorize =
    'access' in deps
      ? summaryAuthorization(
          async (id, batch) =>
            accessCheck(
              deps.access,
              deps.actor,
              'subject:read',
              { route: routeOf(id)!, id, eligibility: relatedReadEligibility({ route: routeOf(id)!, id }, batch) },
              { pool: deps.pool, deadline, ...(deps.work ? { work: deps.work } : {}) },
            ),
          canBatchSummaryDecisions(deps)
            ? () => prepareSummaryDecisions({ pool: deps.pool, access: deps.access, actor: deps.actor, deadline })
            : undefined,
        )
      : deps.authorize;
  const prepare = preparations.get(authorize);
  const owned = currentReadSnapshot(deps.pool);
  // An already-owned snapshot can use previously prepared checks, but must never
  // acquire preparation evidence through another same-pool checkout.
  if (owned && prepare) throw new AccessUnavailableError('contention');
  const guestBook =
    !owned &&
    (bookPage !== undefined || observeBookSummaries !== undefined) &&
    'access' in deps &&
    deps.actor.kind === 'anonymous' &&
    canBatchSummaryDecisions(deps);
  // A Book representative found in this snapshot can use the same prepared actor/action.
  // Its own native permission decision must still execute on this snapshot.
  const decideBook = guestBook
    ? await prepareSummaryDecisions({ ...deps, deadline })
    : !owned && 'prepareSnapshotDecisions' in deps
      ? await deps.prepareSnapshotDecisions?.()
      : undefined;
  const preparePlan = decideBook ? undefined : prepare;
  let plan: Map<string, string> | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    requireAccessDeadline(deadline);
    const planned = [...new Set(plan?.values() ?? [])].filter((id) => !results.has(id));
    const ready = preparePlan ? await preparePlan([[...results.keys()], planned]) : authorize;
    try {
      return await withReadTransaction(
        deps.pool,
        async (client) => {
          // A single routed summary has fixed probes. PostgreSQL otherwise replans the large join
          // for each parameter set. Preserve the caller's planner settings in nested snapshots and larger batches.
          if (!owned && results.size === 1) await client.query('SET LOCAL plan_cache_mode = force_generic_plan');
          const active = 'access' in deps ? await ports.readActiveRelease(client) : null;
          const expected = 'access' in deps && deps.expectedBookRelease;
          if (expected && (!active || active.digest !== expected.digest || active.head !== expected.head))
            throw expected.stale();
          if ('access' in deps && !active) {
            await partitionReadClient(client, 0);
            // A composed shelf must distinguish failed preparation from an
            // authentic empty/withheld source observation.
            if (observe) throw new AccessUnavailableError('contention');
            return results;
          }
          const release = 'access' in deps ? active!.release : deps.release;
          const bookOpening = guestBook && active;
          const { summaries, activeReleaseHome } = await projectSummaries(
            ports,
            {
              pool: deps.pool,
              routeKey: deps.routeKey,
              ...(deps.maySeeCover ? { maySeeCover: deps.maySeeCover } : {}),
              client,
              release,
              ...(decideBook ? { decideBook } : { authorize: ready }),
              deadline,
            },
            [...results.keys()],
            {
              ...projection,
              expectedPlan: plan,
              needsPreparation: Boolean(preparePlan),
              releaseHome: 'access' in deps,
              bookPage: bookOpening ? bookPage : undefined,
            },
          );
          if (observeReleaseHolders) await observeReleaseHolders(client, summaries);
          if (observeBookSummaries && bookOpening && (!expected || activeReleaseHome)) {
            const allowed = new Set(
              [...summaries].flatMap(([id, summary]) => (summary?.type === 'schema:Book' ? [id] : [])),
            );
            if (allowed.size)
              await withBookSummaryListOpening(
                {
                  pool: deps.pool,
                  access: deps.access,
                  actor: deps.actor,
                  deadline,
                  client,
                  active: { digest: active.digest, release: active.release },
                  allowed,
                  ...(expected && active.head !== undefined && { catalogueHead: active.head }),
                },
                () => observeBookSummaries(summaries, bookPage?.lookahead, client),
              );
          }
          return summaries;
        },
        deadline,
      );
    } catch (error) {
      if (!(error instanceof SummaryPlanChanged) || owned) throw error;
      plan = error.representatives;
    }
  }
  throw new AccessUnavailableError('contention');
}

async function projectSummaries(
  ports: SubjectReadingPorts,
  storage: SummaryProjectionDependencies,
  ids: readonly string[],
  {
    languages = [],
    expectedPlan,
    needsPreparation = false,
    releaseHome = false,
    observe,
    labelLanguages,
    displayFallback = false,
    publicationDateFor,
    bookPage,
    observeBookPublication,
    artwork,
    artworkTarget,
    coverAspectRatio,
  }: Omit<SummaryBatchOptions, 'observeBookSummaries'> & {
    expectedPlan?: Map<string, string> | undefined;
    needsPreparation?: boolean;
    releaseHome?: boolean;
  },
): Promise<{ summaries: Map<string, DisplaySummary | null>; activeReleaseHome: boolean }> {
  const deps = storage;
  const results = new Map<string, DisplaySummary | null>(ids.map((id) => [id, null]));
  const partitions = new Set<number>(releaseHome ? [0] : []);
  const dateProperty = deps.release.properties[PUBLICATION_DATE];
  const dateTypes =
    publicationDateFor?.size &&
    dateProperty?.datatype === 'time' &&
    !dateProperty.multivalued &&
    !dateProperty.disclosure
      ? Object.entries(deps.release.types).flatMap(([id, type]) =>
          type.properties.includes(PUBLICATION_DATE) &&
          (id === 'schema:CreativeWork' || type.bases.includes('schema:CreativeWork'))
            ? [id]
            : [],
        )
      : [];
  const representativeInputs = observeBookPublication
    ? new Map<string, NonNullable<BookSummaryPublicationInputs['representatives']>>()
    : undefined;
  async function read(batch: readonly string[], gallery = false): Promise<Map<string, Row>> {
    const subjects = summaryKeys(batch);
    for (const key of subjects) partitions.add(key.partition_no);
    const rows = new Map<string, Row>();
    if (!subjects.length) return rows;
    const slots = representativeInputs ? await readSummaryRepresentativeSlots(deps.client, subjects) : undefined;
    if (slots && representativeInputs) for (const [id, selected] of slots) representativeInputs.set(id, selected);
    const byId = await readSummaryInputRows(deps.client, subjects, slots, {
      // A match for one profile cannot prove that the others skip the original language.
      languages: observeBookPublication && observeBookPublication.profiles.length > 1 ? [] : languages,
      labelLanguages,
      displayFallback,
      gallery,
      dateTypes,
      publicationDateFor,
    });
    if (!byId.size) return rows;
    // Both native Summary queries already establish exact routed visibility
    // on this client. Book still decides subject:read for the full batch.
    const allowed =
      'decideBook' in deps
        ? await deps.decideBook(deps.client, batch, async (_client, requested) =>
            Object.fromEntries(requested.map((id) => [id, byId.has(id)])),
          )
        : undefined;
    for (const { id } of subjects) {
      const row = byId.get(id);
      if (!row) continue;
      if (allowed ? allowed.get(id) === true : 'authorize' in deps && (await deps.authorize(deps.client, id, batch)))
        rows.set(id, row);
    }
    return rows;
  }
  const subjects = await read([...results.keys()], !!artwork);
  // All originals already passed the native Summary admission and Access on
  // this snapshot. Keep the last admitted Book as membership after a full
  // prefix; an earlier denial can promote it into a card, so keep that path.
  const displayed = [...subjects.values()];
  const lookahead =
    bookPage &&
    ids.length === bookPage.limit + 1 &&
    displayed.length === ids.length &&
    displayed.every((row) => row.type === 'schema:Book')
      ? displayed.pop()!.id
      : undefined;
  const covers = new Map<string, string>();
  const representatives = new Map<string, string>();
  const alternatives = new Map<string, { languages: readonly string[]; summary: SubjectSummary }>();
  for (const row of displayed) {
    const types = [...new Set([row.type, ...(deps.release.types[row.type]?.bases ?? [])])];
    const label = chooseLabel(row.labels, languages, row.original);
    const creativeWork = types.includes('schema:CreativeWork');
    const summary = { id: row.id, type: row.type, types, label, creativeWork, cover: null };
    results.set(row.id, summary);
    const own = image(row);
    const selectCover = (key: string, label: SubjectSummary['label']) => {
      if (own) covers.set(key, own);
      else if (creativeWork) {
        const edition = representativeEdition(row, label);
        if (edition) representatives.set(key, edition);
      }
    };
    selectCover(row.id, label);
    if (observeBookPublication && row.type === 'schema:Book') {
      for (const [index, profile] of observeBookPublication.profiles.slice(1).entries()) {
        const key = `${row.id}/${index}`;
        const label = chooseLabel(row.labels, profile, row.original);
        alternatives.set(key, { languages: profile, summary: { ...summary, label } });
        selectCover(key, label);
      }
    }
  }
  // The first attempt may be a bounded planning read. Release it before
  // preparing the newly addressed edition keys; re-read and compare the exact
  // selection under the final snapshot. Churn cannot renew the request budget.
  const changedPlan = expectedPlan
    ? JSON.stringify([...expectedPlan].sort()) !== JSON.stringify([...representatives].sort())
    : [...representatives.values()].some((id) => !results.has(id));
  if (needsPreparation && changedPlan) {
    await partitionReadClients(deps.client, [...partitions]);
    throw new SummaryPlanChanged(representatives);
  }
  const dated = displayed.flatMap((row) => {
    const choices = row.choices.filter(({ property }) => property === PUBLICATION_DATE);
    if (choices.length !== 1) return [];
    const { id, statement } = choices[0]!;
    const date = publicationDate(statement);
    return date
      ? [
          {
            route: routeOf(row.id)!,
            subject_id: row.id,
            candidate_id: id,
            slot_id: slotId(row.id, PUBLICATION_DATE),
            date,
          },
        ]
      : [];
  });
  for (const entry of await withoutFencedEntries(deps.client, deps.routeKey, dated))
    results.get(entry.subject_id)!.date = entry.date;
  const editions = await read([...new Set(representatives.values())].filter((id) => !subjects.has(id)));
  for (const [id, edition] of representatives) {
    const row = subjects.get(edition) ?? editions.get(edition);
    const media = row ? image(row) : null;
    if (media) covers.set(id, media);
  }
  // The common one-file projection has no comparison to make. A placement request,
  // a qualified crop or competing covers require their actual authorised dimensions.
  const compare = new Set<string>();
  const rows = new Map([...displayed.map((row) => [row.id, row] as const), ...editions]);
  const selections = [...rows.values()].flatMap((row) => {
    const preview = artwork && subjects.has(row.id);
    if (!preview && coverAspectRatio === undefined && !needsArtworkSelection(row)) return [];
    compare.add(row.id);
    return artworkChoices(deps.release, row.type, row.choices, preview ? artworkTarget : undefined)
      .filter((choice) => preview || choice.role === 'cover')
      .map((choice) => ({
        ...choice,
        route: routeOf(row.id)!,
        subject_id: row.id,
        candidate_id: choice.id,
        slot_id: slotId(row.id, choice.property),
      }));
  });
  const admitted: typeof selections = [];
  for (let offset = 0; offset < selections.length; offset += 256) {
    requireAccessDeadline(deps.deadline);
    admitted.push(
      ...(await withoutFencedEntries(
        deps.client,
        deps.routeKey,
        selections.slice(offset, offset + 256),
        undefined,
        partitions,
      )),
    );
  }
  const mediaIds = [
    ...new Set([
      ...[...covers]
        .filter(
          ([subject, media]) =>
            !compare.has(representatives.get(subject) ?? subject) && deps.maySeeCover?.(media, subject) !== false,
        )
        .map(([, media]) => media),
      ...admitted
        .filter((choice) => deps.maySeeCover?.(choice.media, choice.subject_id) !== false)
        .map((choice) => choice.media),
    ]),
  ];
  for (const partition of new Set(
    mediaIds.flatMap((id) => {
      const route = routeOf(id);
      return route === null ? [] : [partitionOf(route)];
    }),
  ))
    partitions.add(partition);
  const lifecycle = ports;
  const media = new Map<string, ContentCoverRef | null>();
  for (let offset = 0; offset < mediaIds.length; offset += 256) {
    requireAccessDeadline(deps.deadline);
    const batch = await lifecycle.checkCovers(deps.client, mediaIds.slice(offset, offset + 256));
    for (const [key, value] of batch) media.set(key, value);
  }
  // Read each exact selected source tuple once, in independently anchored homes.
  // Media custody and source fences are facts, not permission or disclosure caches.
  const tuples = new Map<string, SubjectFenceTuple>();
  const sourceTuple = (source: ContentCoverRef['source']) => ({
    ...source,
    route: lifecycle.importedTupleRoute(deps.routeKey, source.source, source.external_id),
  });
  for (const row of displayed) {
    for (const source of Object.values(row.description_sources ?? {})) {
      const tuple = sourceTuple(source);
      tuples.set(fenceKey(tuple), tuple);
    }
  }
  for (const reference of media.values()) {
    if (!reference) continue;
    const tuple = sourceTuple(reference.source);
    tuples.set(fenceKey(tuple), tuple);
  }
  // Bind the actual homes of every Subject, media item and imported tuple
  // before batching exact fence keys on this same physical snapshot.
  const requested = [...tuples.values()];
  for (const tuple of requested) partitions.add(partitionOf(tuple.route));
  const homes = await readSnapshotPartitions(deps.client, [...partitions]);
  const unfenced = new Set<string>();
  const deadline = deps.deadline;
  for (let offset = 0; offset < requested.length; offset += 100) {
    requireAccessDeadline(deadline);
    const fences = await ports.readCoverFences(deps.client, requested.slice(offset, offset + 100));
    for (const fence of fences) if (!fence.takenDown) unfenced.add(fenceKey(fence));
  }
  requireAccessDeadline(deadline);
  let descriptionSources: BookSummaryPublicationInputs['descriptionSources'];
  for (const row of displayed) {
    const sources = row.description_sources;
    const withheld = sources
      ? Object.keys(sources).filter((language) => !unfenced.has(fenceKey(sourceTuple(sources[language]!))))
      : [];
    if (sources && observeBookPublication) descriptionSources = { sources, withheld };
    const descriptions = disclosedDescriptions(row, withheld);
    const select = (summary: SubjectSummary, preferences: readonly string[]) => {
      const description = chooseLabel(descriptions, preferences, row.original);
      if (description) summary.description = description;
    };
    select(results.get(row.id)!, languages);
    // Alternative profiles exist only for a single Book publication.
    for (const alternative of alternatives.values())
      if (alternative.summary.id === row.id) select(alternative.summary, alternative.languages);
  }
  const coverStates = new Map<string, SummaryCoverState>(
    ids.map((id) => [id, subjects.has(id) ? 'absent' : 'concealed']),
  );
  for (const key of alternatives.keys()) coverStates.set(key, 'absent');
  function disclosedCover(id: string, mediaId: string): CoverSummary | null {
    if (deps.maySeeCover?.(mediaId, id) === false) return null;
    const reference = media.get(mediaId);
    if (!reference?.width || !reference.height || !reference.placeholder || !reference.variants || !reference.credit)
      return null;
    if (!unfenced.has(fenceKey(sourceTuple(reference.source)))) return null;
    return {
      media: mediaId,
      width: reference.width,
      height: reference.height,
      placeholder: reference.placeholder,
      variants: reference.variants.map((variant) => ({ ...variant })),
      focalPoint: reference.focalPoint ?? null,
      credit: reference.credit,
    };
  }
  const variants = new Map<string, SubjectArtwork[]>();
  for (const choice of admitted) {
    const owner = choice.subject_id;
    if (media.get(choice.media)?.containerId !== owner) continue;
    const cover = disclosedCover(owner, choice.media);
    if (!cover || !cover.variants.length) continue;
    const choices = variants.get(owner) ?? [];
    choices.push(applyArtworkCrop(choice, cover));
    variants.set(owner, choices);
  }
  for (const [id, mediaId] of covers) {
    const summary = results.get(id) ?? alternatives.get(id)?.summary;
    if (!summary) continue;
    const owner = representatives.get(id) ?? summary.id;
    if (compare.has(owner)) {
      const ratio = coverAspectRatio ?? imageRatio(deps.release.types[summary.type]?.coverRatio) ?? 5 / 7;
      const choices = variants.get(owner) ?? [];
      const allowed =
        owner === id || !deps.maySeeCover
          ? choices
          : choices.filter(({ cover }) => deps.maySeeCover!(cover.media, summary.id));
      summary.cover = chooseArtwork(allowed, 'cover', ratio)?.cover ?? null;
    } else {
      summary.cover = disclosedCover(id, mediaId);
    }
    if (summary.cover) coverStates.set(id, 'available');
  }
  if (artwork) {
    for (const row of displayed) {
      const typeLabel = chooseLabel(deps.release.types[row.type]?.labels ?? {}, languages)?.value ?? '';
      artwork.set(row.id, { typeLabel, artwork: variants.get(row.id) ?? [] });
    }
  }
  for (const id of coverStates.keys())
    if (covers.has(id) && coverStates.get(id) !== 'available') coverStates.set(id, 'concealed');
  if (observeBookPublication && ids.length === 1) {
    const original = ids[0]!;
    const row = subjects.get(original);
    const summary = results.get(original);
    if (row?.type === 'schema:Book' && summary) {
      const basis = await readBookSummaryPublicationBasis(deps.client, [...partitions]);
      if (basis) {
        const selected = new Map([[original, { languages, summary }], ...alternatives]);
        const projections: BookSummaryProjection[] = [];
        const slots = image(row) ? null : (representativeInputs!.get(original) ?? []);
        for (const [key, { languages, summary }] of selected) {
          const edition = representatives.get(key) ?? null;
          if (edition && !subjects.has(edition) && !editions.has(edition)) continue;
          if (compare.has(edition ?? original)) continue;
          const mediaId = covers.get(key) ?? null;
          const reference = mediaId ? (media.get(mediaId) ?? null) : null;
          const source = reference?.source;
          const tuple = source && sourceTuple(source);
          const usedHomes = new Set(
            summaryKeys([original, ...(edition ? [edition] : []), ...(mediaId ? [mediaId] : [])]).map(
              ({ partition_no }) => partition_no,
            ),
          );
          if (tuple) usedHomes.add(partitionOf(tuple.route));
          if (descriptionSources)
            for (const source of Object.values(descriptionSources.sources))
              usedHomes.add(partitionOf(sourceTuple(source).route));
          projections.push({
            languages,
            summary,
            coverState: coverStates.get(key)!,
            inputs: {
              basis: {
                ...basis,
                homes: basis.homes.filter(({ partition }) => partition === 0 || usedHomes.has(partition)),
              },
              edition,
              representatives: slots,
              media: mediaId,
              reference,
              sourceAllowed: Boolean(tuple && unfenced.has(fenceKey(tuple))),
              ...(descriptionSources && { descriptionSources }),
            },
          });
        }
        observeBookPublication.retain(projections);
      }
    }
  }
  if (observe) {
    await observe(
      [...homes.values()].map((home) => ({
        partition: home.partitionNo,
        epoch: home.epoch,
        position: home.position,
      })),
      [[...results.keys()], [...new Set(representatives.values())].filter((id) => !subjects.has(id))],
      new Set([...subjects.keys(), ...editions.keys()]),
      coverStates,
      deps.client,
      representatives.size === 0 && covers.size === 0 && tuples.size === 0,
    );
  }
  if (bookPage && lookahead !== undefined) bookPage.lookahead = lookahead;
  return { summaries: results, activeReleaseHome: releaseHome && homes.get(0)?.writeState === 'active' };
}

// Native Subject projection and related identity reads moved behind the supplied-port application.
export type SubjectReadRow = {
  has_global_properties: boolean | null;
  has_published_book_summary: boolean | null;
  has_members: boolean;
  native_revision: boolean | null;
  id: string;
  account: string | null;
  redirect: string | null;
  type: string;
  revision: number;
  security_revision: string;
  release: string;
  fact_revision: number | null;
  fact_release: string | null;
  fact_source: CandidateSource | null;
  slot_id: string | null;
  log_seq: number | null;
  operation: FactRow['operation'] | null;
  kind: FactRow['kind'] | null;
  language: string | null;
  property: string | null;
  statement_id: string | null;
  body: unknown;
};

function listed<T>(result: T[] | T | null): T[] {
  if (result == null) return [];
  return Array.isArray(result) ? result : [result];
}

function asFacts(rows: readonly SubjectReadRow[]): FactRow[] {
  return rows.flatMap((row) =>
    row.slot_id === null || row.log_seq === null || row.operation === null || row.kind === null
      ? []
      : [
          {
            slot_id: row.slot_id,
            log_seq: row.log_seq,
            operation: row.operation,
            kind: row.kind,
            language: row.language,
            property: row.property,
            statement_id: row.statement_id,
            body: row.body,
            fact_revision: row.fact_revision,
            fact_release: row.fact_release,
          },
        ],
  );
}

/** Fold terms first: fencing a final put must never resurrect an older put. */
function currentTerms(facts: FactRow[]): FactRow[] {
  const live = new Map<string, FactRow>();
  for (const fact of facts) {
    const key = JSON.stringify([fact.kind, fact.language, fact.kind === 'alias' ? fact.body : null]);
    if (fact.operation === 'retract') live.delete(key);
    else if (fact.operation === 'assert' && (fact.kind !== 'alias' || !live.has(key))) live.set(key, fact);
  }
  return [...live.values()];
}

type SupportedFact = { fact: FactRow; source: CandidateSource | null };

/** One lookup on the editor's existing snapshot, only for the holder's own sourced word count. */
async function maintainedWordCount(client: PoolClient, subject: string, facts: SupportedFact[]) {
  const property = 'schema:wordCount';
  const words = facts.filter(
    ({ fact }) => fact.property === property && (fact.body as Statement).rank !== 'deprecated',
  );
  const selected = words.length === 1 ? words[0] : undefined;
  if (!selected?.source || !('source' in selected.source)) return;
  const { statement_id, fact_revision } = selected.fact;
  if (!statement_id || !fact_revision) return;
  const evidence = await currentCountMaintenance.run(client, {
    route: routeOf(subject)!,
    subject_id: subject,
    context_id: GLOBAL_SUBJECT_CONTEXT,
    slot_id: slotId(subject, property),
    candidate_id: statement_id,
    revision: fact_revision,
    actor: null,
    client_id: null,
  });
  if (evidence) return statement_id;
}
type SourceHolder = {
  row: Pick<SubjectReadRow, 'id' | 'redirect' | 'revision' | 'security_revision'>;
  epoch: number;
};
type SubjectSourceDisclosure = { sources: readonly Source[]; holders: readonly SourceHolder[] };
type BookRelatedReference = Awaited<ReturnType<typeof readBookRelatedReference>>;
type CoverlessBookReference = {
  id: string;
  allowed: boolean;
  reference: BookRelatedReference['references'][string];
  summary: Pick<DisplaySummary, 'type' | 'types' | 'cover'>;
};

async function observeBookRelatedReference(
  client: PoolClient,
  id: string,
  read: typeof readBookRelatedReference,
  native?: AnonymousSubjectRead,
): Promise<{ reference: BookRelatedReference; coverless?: CoverlessBookReference }> {
  if (!native) return { reference: await read(client, id) };
  return native.read(
    client,
    async (bounded, databaseDeadline) => {
      const row = await read(bounded, id, databaseDeadline);
      return { row, ...(row.accessObservation && { observation: row.accessObservation }) };
    },
    async (reference, observed) => {
      const type = reference.coverlessType;
      const definition = type && reference.active?.release.types[type];
      const related = Object.hasOwn(reference.references, id) ? reference.references[id] : undefined;
      if (!type || !definition || !observed || !related || related.redirect) return { reference };
      const types = [...new Set([type, ...definition.bases])];
      if (types.includes('schema:CreativeWork')) return { reference };
      const allowed = observed([id], new Set([id]));
      if (!allowed) return { reference };
      return {
        reference,
        coverless: { id, allowed: allowed.get(id) === true, reference: related, summary: { type, types, cover: null } },
      };
    },
  );
}

/** Exact immutable revision locators for the final terms and selected statements only. */
async function supportedFacts(
  client: PoolClient,
  routeKey: Uint8Array | undefined,
  subject: string,
  facts: FactRow[],
  sources = new Map<number, CandidateSource | null>(),
): Promise<SupportedFact[]> {
  const revisions = [
    ...new Set(
      facts.flatMap(({ fact_revision }) =>
        fact_revision != null && !sources.has(fact_revision) ? [fact_revision] : [],
      ),
    ),
  ];
  if (revisions.length) {
    const rows = listed(
      (await readHiddenStatement.run(client, { route: routeOf(subject)!, subject_id: subject, revisions })) as
        | { revision: number; source: CandidateSource | null }[]
        | { revision: number; source: CandidateSource | null }
        | null,
    );
    for (const row of rows) sources.set(row.revision, row.source);
  }
  const supported = facts.flatMap((fact) => {
    const revision = fact.fact_revision;
    return revision === null || revision === undefined || !sources.has(revision)
      ? []
      : [{ fact, source: sources.get(revision) ?? null }];
  });
  const gone = routeKey
    ? await fencedIds(
        client,
        routeKey,
        supported.map((row, index) => ({ id: String(index), source: row.source })),
      )
    : new Set<string>();
  return supported.filter((_, index) => !gone.has(String(index)));
}

function termRevisionSources(rows: readonly SubjectReadRow[]) {
  const sources = new Map<number, CandidateSource | null>();
  for (const row of rows) {
    if (row.fact_revision === null) continue;
    if (row.native_revision) sources.set(row.fact_revision, null);
    else if (row.fact_source != null) sources.set(row.fact_revision, row.fact_source);
  }
  return sources;
}

/** Read complete terms on an already admitted holder, preserving the ordinary Subject source fences. */
export async function readSelectedSubjectTerms(client: PoolClient, routeKey: Uint8Array, subject: string) {
  const rows = listed(
    (await nativeSourceQuery(
      client,
      readSubjectStatement,
      {
        route: routeOf(subject)!,
        subject_id: subject,
        probe_global_properties: false,
        public_detail: true,
        include_term_sources: true,
      },
      'compiled',
      'semantic_subject_detail_v6',
    )) as SubjectReadRow[] | SubjectReadRow | null,
  );
  const root = rows[0];
  if (!root || root.redirect) return;
  const supported = await supportedFacts(client, routeKey, subject, currentTerms(asFacts(rows)), termRevisionSources(rows));
  const labels: Record<string, string> = {};
  const descriptions: Record<string, string> = {};
  const aliases: Record<string, string[]> = {};
  for (const { fact } of supported) {
    if (!fact.language || typeof fact.body !== 'string') continue;
    if (fact.kind === 'label') labels[fact.language] = fact.body;
    else if (fact.kind === 'description') descriptions[fact.language] = fact.body;
    else if (fact.kind === 'alias') (aliases[fact.language] ??= []).push(fact.body);
  }
  return { labels, descriptions, aliases, type: root.type, revision: root.revision };
}

/** Foreign item snaks need current original and terminal disclosure as well as the holder's permission. */
async function disclosedTargets(
  pool: Pool,
  release: Release,
  supported: SupportedFact[],
  authorize: SummaryDependencies['authorize'] | undefined,
  prepareSummaryBatch: (() => Promise<SubjectSummaryBatchAuthorizer>) | undefined,
  deadline: number,
  reuseSnapshotVisibility = false,
  observeCoverless?: (id: string, native: AnonymousSubjectRead) => Promise<CoverlessBookReference | undefined>,
): Promise<SupportedFact[]> {
  const types = factDataTypes(
    release,
    supported.map((row) => row.fact),
  );
  const targets = (fact: FactRow): string[] => {
    if (fact.kind !== 'statement') return [];
    const body = fact.body as {
      value: { type: string; content?: unknown };
      qualifiers: { property: string; value: { type: string; content?: unknown } }[];
      references: { parts: { property: string; value: { type: string; content?: unknown } }[] }[];
    };
    return [
      { property: fact.property!, value: body.value },
      ...body.qualifiers,
      ...body.references.flatMap((ref) => ref.parts),
    ].flatMap((snak) =>
      types[snak.property] === 'wikibase-item' && snak.value.type === 'value' && typeof snak.value.content === 'string'
        ? [snak.value.content]
        : [],
    );
  };
  const candidates = supported.map((row) => ({ row, targets: targets(row.fact) }));
  const pending = [...new Set(candidates.flatMap(({ targets }) => targets))];
  // The Subject transport already accepts at most 256 related identities. Enforce
  // that boundary before preparing Access evidence at any of their homes.
  if (pending.length > BATCH_LIMIT) throw new TypeError('A related read accepts at most 256 ids');
  if (!pending.length) return supported;
  const disclosed = (allowed: ReadonlyMap<string, boolean>) =>
    candidates.filter(({ targets }) => targets.every((id) => allowed.get(id) === true)).map(({ row }) => row);
  if (prepareSummaryBatch) {
    const decide = await prepareSummaryBatch();
    if (observeCoverless && pending.length === 1 && decide.anonymousSubjectRead) {
      const reference = await observeCoverless(pending[0]!, decide.anonymousSubjectRead);
      if (reference) return disclosed(new Map([[reference.id, reference.allowed]]));
    }
    const allowed = await withReadTransaction(
      pool,
      async (client) => {
        async function close(
          states: Awaited<ReturnType<typeof loadRelatedIdentities>>,
          observedDecide?: AnonymousSubjectDecision,
        ) {
          const visible = pending.filter((id) => states.get(id)?.visibility === 'visible');
          const redirectIds = [
            ...new Set(
              visible.flatMap((id) => {
                const target = states.get(id)?.redirect;
                return target ? [target] : [];
              }),
            ),
          ];
          const redirectStates = await loadRelatedIdentities(client, redirectIds);
          const authorized = new Set([
            ...visible,
            ...redirectIds.filter((id) => routeOf(id) !== null && redirectStates.get(id)?.visibility === 'visible'),
          ]);
          const ids = [...authorized];
          const decisions = authorized.size
            ? (observedDecide?.(ids, authorized) ??
              (await decide(
                client,
                ids,
                reuseSnapshotVisibility
                  ? async (_client, ids) => Object.fromEntries(ids.map((id) => [id, authorized.has(id)]))
                  : undefined,
              )))
            : new Map<string, boolean>();
          const allowed = new Map<string, boolean>();
          for (const id of pending) {
            const state = states.get(id);
            const redirect = state?.redirect;
            let readable = state?.visibility === 'visible' && decisions.get(id) === true;
            if (readable && redirect) {
              readable = redirectStates.get(redirect)?.visibility === 'visible' && decisions.get(redirect) === true;
            }
            allowed.set(id, readable);
          }
          return allowed;
        }
        if (reuseSnapshotVisibility && pending.length === 1 && decide.anonymousSubjectRead) {
          return decide.anonymousSubjectRead.read(
            client,
            (bounded, databaseDeadline) => loadRelatedIdentityWithAccess(bounded, pending[0]!, databaseDeadline),
            close,
          );
        }
        return close(await loadRelatedIdentities(client, pending));
      },
      deadline,
      { batchTransactionSetup: reuseSnapshotVisibility },
    );
    return disclosed(allowed);
  }
  // No owner is checked out while Access prepares evidence, including on a max-one pool.
  const allowed = new Map<string, boolean>();
  const visiting = new Set<string>();
  const check = async (id: string): Promise<boolean> => {
    if (allowed.has(id)) return allowed.get(id)!;
    if (visiting.has(id)) return false;
    visiting.add(id);
    const state = (await loadRelatedIdentities(pool, [id])).get(id);
    const visible =
      state?.visibility === 'visible' &&
      (!authorize || (await authorize(pool, id, [id]))) &&
      (!state.redirect || (await check(state.redirect)));
    visiting.delete(id);
    allowed.set(id, !!visible);
    return !!visible;
  };
  for (const id of pending) await check(id);
  return disclosed(allowed);
}

type RelationPreview = {
  suppressed?: boolean;
  slot: string;
  statement: string;
  target: string | null;
  external: string | null;
  value: 'value' | 'somevalue' | 'novalue';
  order_key: string;
};

function selectRelationPreview(preview: readonly RelationPreview[]): RelationPreview[] {
  return linkWindow<RelationPreview>(preview, [], outboundKey, 12, 12).rows;
}

function relationPreviewCandidates(
  subjectId: string,
  property: string,
  selected: readonly RelationPreview[],
  context: string,
  defaults: Readonly<Record<string, 'inherit' | 'suppress'>>,
  release: Release,
): CurrentRelationCandidate[] {
  const filterProperties = release.properties[property]?.relation?.filter;
  return selected.map((entry) => ({
    subject: subjectId,
    property,
    candidate: entry.statement,
    target: entry.target,
    external: entry.external,
    value: entry.value,
    context,
    defaults,
    slot: entry.slot,
    ...(filterProperties === undefined
      ? {}
      : { filterProperties: Array.isArray(filterProperties) ? filterProperties : [filterProperties] }),
    requireRelation: true,
  }));
}

function groupPublicRelationPreviews(
  properties: readonly string[],
  scalarViews: ReadonlyMap<string, unknown>,
  globalPages: ReadonlyMap<string, readonly RelationPreview[]>,
  candidatesFor: (property: string, selected: readonly RelationPreview[]) => CurrentRelationCandidate[],
) {
  const selected = new Map<string, RelationPreview[]>();
  const candidates: CurrentRelationCandidate[] = [];
  // Several native lookups identify a fact by holder and statement, without
  // its property or slot. Keep those lookups separate on an ambiguous input.
  const statementIds = new Set<string>();
  for (const property of properties) {
    if (scalarViews.has(property)) continue;
    const page = globalPages.get(property);
    if (!page?.length) continue;
    const preview = selectRelationPreview(page);
    if (candidates.length + preview.length > 500) return undefined;
    for (const entry of preview) {
      if (statementIds.has(entry.statement)) return undefined;
      statementIds.add(entry.statement);
    }
    selected.set(property, preview);
    candidates.push(...candidatesFor(property, preview));
  }
  return selected.size > 1 ? { selected, candidates } : undefined;
}

type NativeSubjectReadOptions = SubjectReadOptions & {
  signedGlobalDetail?: true;
  deferSourceRecords?: true;
  shareCoverlessReference?: true;
};

async function readSubjectNative(
  ports: SubjectReadingPorts,
  readSummaries: SubjectSummaryReader,
  pool: Pool,
  id: string,
  authorize: (client: PoolClient) => Promise<boolean>,
  context = GLOBAL_SUBJECT_CONTEXT,
  routeKey: Uint8Array,
  summaries: NativeSubjectReadOptions = {},
): Promise<{
  result: SubjectReadResult;
  observedRevisionRelease: { digest: string; release: Release };
  sourceDisclosure?: SubjectSourceDisclosure;
  coverlessReference?: CoverlessBookReference;
} | null> {
  const route = routeOf(id);
  if (route === null) return null;
  const contextRecord = context === GLOBAL_SUBJECT_CONTEXT ? null : await ports.readContextSnapshot(pool, context);
  if (context !== GLOBAL_SUBJECT_CONTEXT && !contextRecord) return null;
  const defaults = contextRecord?.defaults ?? {};
  const selections = contextRecord ? new WeakMap<FactRow, 'inherit' | 'replace'>() : undefined;
  const deadline = summaries.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const readSnapshot = async (subjectId: string, terminal?: string) => {
    const route = routeOf(subjectId)!;
    const readOriginal = async () => {
      const prepare = () =>
        summaries.prepareAuthorize
          ? summaries.prepareAuthorize(subjectId)
          : summaries.prepareAuthorization
            ? summaries.prepareAuthorization()
            : Promise.resolve(authorize);
      if (!summaries.readAs) await refreshStatementReaderAuthorization();
      const initialAuthorize = await prepare();
      // The holder query can prove only its own Link anchor and the absence of a pending merge.
      const linkConsumer =
        summaries.reuseSnapshotEvidence &&
        context === GLOBAL_SUBJECT_CONTEXT &&
        !terminal &&
        !summaries.seen?.length &&
        !summaries.observeMissingCheckpoint
          ? LINKS_CONSUMER
          : undefined;
      const mayObserveCompact =
        summaries.batchPrimary &&
        linkConsumer &&
        !readsPrivateStatements() &&
        !currentReadSnapshot(pool) &&
        !hasQueryAccounting(pool);
      async function readPreflightOn(
        client: PoolClient,
        observed?: SubjectDetailIdentity,
        holderRows?: SubjectReadRow[],
        readScalars?: GlobalPropertySlotReader,
      ) {
        const observeGlobalHeads = summaries.anonymousDetail === true && linkConsumer !== undefined;
        const identity =
          observed ??
          (await readAuthorizedSubjectIdentity(
            pool,
            client,
            route,
            subjectId,
            initialAuthorize,
            linkConsumer,
            observeGlobalHeads,
          ));
        if (!identity) return null;
        if (identity.redirect && identity.redirect !== terminal)
          throw new SubjectRedirectError(subjectId, identity.redirect);
        const component = {
          partition: identity.partitionNo,
          epoch: identity.epoch,
          position: BigInt(identity.position),
        };
        const securityRevision = BigInt(identity.securityRevision);
        const waitUntil = subjectLinkWaitDeadline(deadline);
        const publicOriginal =
          mayObserveCompact && summaries.anonymousDetail && identity.revision === 1 && securityRevision === 0n;
        let reason: SubjectLinkWaitReason = 'checkpoint-deadline';
        let covered: boolean;
        try {
          if (identity.anchorLinksCovered) requireAccessDeadline(waitUntil);
          covered =
            identity.anchorLinksCovered === true ||
            (await withReadTransaction(
              pool,
              (bounded) =>
                subjectLinksCovered(
                  bounded,
                  summaries.seen ?? [],
                  subjectId,
                  summaries.observeMissingCheckpoint,
                  component,
                  (observed) => {
                    reason = observed;
                  },
                  undefined,
                  publicOriginal ? 'public-detail' : 'partition',
                ),
              waitUntil,
            ));
        } catch (error) {
          if (!(error instanceof AccessUnavailableError && error.reason === 'deadline')) throw error;
          requireAccessDeadline(deadline);
          throw new SubjectProjectionPreparingError(terminal ? 'merged-member' : 'subject', 'initial', reason);
        }
        const birthKeyword =
          !covered &&
          summaries.anonymousDetail &&
          context === GLOBAL_SUBJECT_CONTEXT &&
          !terminal &&
          !summaries.seen?.length &&
          !summaries.selectedSynopsis &&
          !summaries.reviewIdentity &&
          !readsPrivateStatements() &&
          identity.revision === 1 &&
          securityRevision === 0n
            ? await readBookDetailBirthKeyword(client, subjectId, component)
            : undefined;
        // Identity, permission, link evidence and body all belong to this one native snapshot.
        if (covered || birthKeyword) {
          const globalHeads = !observeGlobalHeads
            ? undefined
            : identity.globalReleaseDigest == null || identity.globalReleaseHead == null
              ? null
              : {
                  digest: identity.globalReleaseDigest,
                  head: identity.globalReleaseHead,
                  extensionDigest: identity.globalExtensionDigest,
                  extensionHead: identity.globalExtensionHead,
                };
          if (
            !holderRows &&
            mayObserveCompact &&
            identity.anchorLinksCovered &&
            !birthKeyword &&
            identity.revision === 1 &&
            securityRevision === 0n
          ) {
            const single = await publicBookHolders.load(client, [{ ordinal: 0, subject_id: subjectId }]);
            holderRows = single.get(0) ?? [];
          }
          const snapshot = await readCurrentOn(
            client,
            initialAuthorize,
            identity.revision,
            securityRevision,
            component,
            birthKeyword,
            globalHeads,
            holderRows,
            readScalars,
          );
          if (!snapshot?.freshnessRetry) return { covered: true as const, snapshot };
        }
        return { covered: false as const, component, revision: identity.revision, securityRevision, waitUntil };
      }
      const grouped =
        summaries.batchPrimary && linkConsumer && !readsPrivateStatements()
          ? await readCoveredSubjectPrimary(pool, subjectId, linkConsumer, deadline, initialAuthorize, readPreflightOn)
          : undefined;
      const single =
        grouped === undefined && mayObserveCompact && takeBookDetailCheck(initialAuthorize, pool, subjectId);
      const current =
        single && linkConsumer
          ? await withBookDetailObservation(
              pool,
              async (client) => {
                const packet = await publicBookHolders.single(client, subjectId, linkConsumer);
                if (!packet) return undefined;
                const { identity, terms, checkedAt } = packet;
                const allowed = await authorizeObservedSubjectIdentity(pool, client, subjectId, identity, () =>
                  single(client, checkedAt),
                );
                return allowed ? readPreflightOn(client, identity, terms) : null;
              },
              deadline,
              readPreflightOn,
            )
          : grouped;
      const preflight =
        current !== undefined
          ? current
          : await withReadTransaction(pool, readPreflightOn, deadline, {
              batchTransactionSetup: summaries.reuseSnapshotEvidence === true,
            });
      if (!preflight) return null;
      if (preflight.covered) return preflight.snapshot;
      const requireProjection = async (
        component: SubjectComponent,
        stage: 'initial' | 'revision-recheck',
        waitUntil = subjectLinkWaitDeadline(deadline),
      ) => {
        let reason: SubjectLinkWaitReason = 'deadline';
        const ready = await linksCaughtUp(
          pool,
          summaries.seen ?? [],
          subjectId,
          waitUntil,
          [],
          summaries.yieldAdmission,
          (observed) => {
            reason = observed;
          },
          summaries.observeMissingCheckpoint,
          component,
        );
        requireAccessDeadline(deadline);
        if (!ready) throw new SubjectProjectionPreparingError(terminal ? 'merged-member' : 'subject', stage, reason);
      };
      await requireProjection(preflight.component, 'initial', preflight.waitUntil);
      await refreshStatementReaderAuthorization();
      let check = await prepare();
      let expectedRevision = preflight.revision;
      let expectedSecurityRevision = preflight.securityRevision;
      async function readCurrentOn(
        client: PoolClient,
        check: (client: PoolClient) => Promise<boolean>,
        expectedRevision: number | null,
        expectedSecurityRevision: bigint,
        authorizedComponent?: SubjectComponent,
        birthKeyword?: GlobalRelationPreview,
        globalHeads?: SubjectGlobalReleaseHeads | null,
        holderRows?: SubjectReadRow[],
        readScalars?: GlobalPropertySlotReader,
      ) {
        const partition = authorizedComponent ? undefined : await readPartition(client, partitionOf(route));
        const component =
          authorizedComponent ??
          (partition && { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position });
        if (!component) return null;
        const rows =
          holderRows ??
          listed(
            (await nativeSourceQuery(
              client,
              readSubjectStatement,
              {
                route,
                subject_id: subjectId,
                probe_global_properties: context === GLOBAL_SUBJECT_CONTEXT && !readsPrivateStatements(),
                public_detail: summaries.anonymousDetail === true && !terminal,
                include_term_sources: summaries.reuseSnapshotEvidence === true && !terminal,
              },
              'compiled',
              'semantic_subject_detail_v6',
            )) as SubjectReadRow[] | SubjectReadRow | null,
          );
        if (!rows.length) {
          return null;
        }
        const allowed = authorizedComponent !== undefined || (await check(client));
        if (!allowed) return null;
        if (rows[0]!.redirect && rows[0]!.redirect !== terminal)
          throw new SubjectRedirectError(subjectId, rows[0]!.redirect);
        const securityRevision = BigInt(rows[0]!.security_revision);
        const retryFreshness = () => ({
          freshnessRetry: true as const,
          component,
          revision: rows[0]!.revision,
          securityRevision,
        });
        if (
          rows[0]!.revision !== expectedRevision ||
          securityRevision !== expectedSecurityRevision ||
          (birthKeyword &&
            (rows[0]!.type !== 'schema:Book' || rows[0]!.has_members || rows[0]!.has_global_properties === false))
        )
          return retryFreshness();
        const { active, layer } = await ports.readSubjectRevisionReleases(
          client,
          rows[0]!.release,
          context,
          !terminal,
          globalHeads,
        );
        const release = layer.release;
        let statementFacts: FactRow[] = [];
        const resolution: Record<string, 'unresolved' | 'suppressed'> = {};
        const relationCounts: Record<string, number> = {};
        const properties = release.types[rows[0]!.type]!.properties;
        if (
          birthKeyword &&
          (!properties.includes(birthKeyword.property) || !isRelationProperty(release, birthKeyword.property))
        )
          return retryFreshness();
        if (properties.length > 0 && rows[0]!.has_global_properties !== false) {
          const relations: string[] = [];
          const scalars: string[] = [];
          for (const property of properties) {
            if (isRelationProperty(release, property)) relations.push(property);
            else scalars.push(property);
          }
          if (context !== GLOBAL_SUBJECT_CONTEXT)
            await requireRelationRanges(
              client,
              relations.map((property) => ({ route, subject: subjectId, inbound: false, property })),
              terminal ? 'merged-member' : 'subject',
            );
          const publicGlobal =
            summaries.anonymousDetail && !terminal && context === GLOBAL_SUBJECT_CONTEXT && !readsPrivateStatements();
          const compact =
            publicGlobal && holderRows && summaries.batchPrimary && !birthKeyword
              ? publicBookHolders.properties(client, holderRows, subjectId, scalars, relations)
              : undefined;
          const scalarViews =
            compact?.views ??
            (await (readScalars
              ? readScalars(subjectId, scalars)
              : propertySlotViews(client, subjectId, scalars, context, defaults, selections)));
          // A Context preview normally runs the ordered override merge for each
          // property and, for an account, an additional private listing. Only a
          // negative answer on this same holder snapshot can elide those reads.
          // Keep the receiver coverage check above for all declared properties.
          const contextSources =
            context !== GLOBAL_SUBJECT_CONTEXT && relations.length > 1
              ? new Set(
                  (
                    await readPropertySources.run(client, {
                      route,
                      subject_id: subjectId,
                      context_id: context,
                      scalar_properties: [],
                      slots: [],
                      relation_properties: relations,
                      ...(await statementAudience(client)),
                    })
                  ).map(({ property }) => property),
                )
              : undefined;
          const previewsNeeded = contextSources
            ? relations.filter((property) => contextSources.has(property))
            : relations;
          const globalRows =
            compact?.previews ??
            (previewsNeeded.length
              ? await readGlobalRelationPreviews(client, {
                  route,
                  subject_id: subjectId,
                  properties: previewsNeeded,
                  page_limit: context === GLOBAL_SUBJECT_CONTEXT ? 13 : 12,
                  prove_native: Boolean(
                    publicGlobal &&
                    rows[0]!.type === 'schema:Book' &&
                    !rows[0]!.has_members &&
                    relations.length * 13 <= 500,
                  ),
                })
              : []);
          if (
            birthKeyword &&
            globalRows.length &&
            (globalRows.length !== 1 ||
              globalRows.some(
                (entry) =>
                  entry.property !== birthKeyword.property ||
                  entry.statement !== birthKeyword.statement ||
                  entry.slot !== birthKeyword.slot ||
                  entry.target !== birthKeyword.target ||
                  entry.value !== birthKeyword.value ||
                  entry.external !== birthKeyword.external,
              ))
          )
            return retryFreshness();
          const previews = birthKeyword && !globalRows.length ? [birthKeyword] : globalRows;
          const globalPages = Map.groupBy(previews, (entry) => entry.property);
          const deprecatedBySelection = new Map<FactRow, readonly FactRow[]>();
          const candidatesFor = (property: string, selected: readonly RelationPreview[]) =>
            relationPreviewCandidates(subjectId, property, selected, context, defaults, release);
          const readProperty = async (property: string) => {
            const globalPreview = globalPages.get(property) ?? [];
            const rawLimit = linkScanLimit(12);
            const preview =
              context === GLOBAL_SUBJECT_CONTEXT
                ? globalPreview
                : ((await listOutboundLinks.run(client, {
                    context_id: context,
                    route,
                    subject_id: subjectId,
                    property,
                    filter_value: NIL_UUID,
                    after_order: '',
                    after_target: NIL_UUID,
                    after_statement: NIL_UUID,
                    page_limit: rawLimit + 1,
                  })) as RelationPreview[]);
            // Resolution describes omitted Global slots too. Keep that diagnostic at
            // the same bounded Global preview it used before Context projection rows.
            if (context !== GLOBAL_SUBJECT_CONTEXT) {
              for (const entry of globalPreview) {
                const view = await slotView(client, subjectId, property, context, defaults, entry.slot);
                if (view.resolution) resolution[property] = view.resolution;
              }
            }
            const privatePage = await privateLinks(client, { subject: subjectId, property, limit: rawLimit + 1 });
            const privatePreview = privatePage.entries.map((row) => ({
              slot: row.slot_id ?? NIL_UUID,
              suppressed: row.suppressed,
              statement: row.candidate_id,
              target: row.target_id,
              external: null,
              value: 'value' as const,
              order_key: row.order_key,
            }));
            const window = linkWindow<RelationPreview>(preview, privatePreview, outboundKey, rawLimit, 12);
            const selected = window.rows;
            const facts = await currentRelationFacts(client, routeKey, candidatesFor(property, selected), {
              previews: globalRows,
              deprecatedBySelection,
            });
            return { selected, facts, complete: !window.next };
          };
          const group =
            publicGlobal && globalPages.size > 1
              ? groupPublicRelationPreviews(properties, scalarViews, globalPages, candidatesFor)
              : undefined;
          const groupedFacts = group
            ? await currentRelationFacts(client, routeKey, group.candidates, {
                previews: globalRows,
                deprecatedBySelection,
              })
            : undefined;
          for (const property of properties) {
            const view = scalarViews.get(property);
            if (view) {
              statementFacts.push(...view.facts);
              if (view.resolution) resolution[property] = view.resolution;
              continue;
            }
            if (contextSources && !contextSources.has(property)) continue;
            // The bulk preview covers all Global relation properties, and this reader has no private links.
            if (publicGlobal && !globalPages.has(property)) continue;
            const groupedSelection = group?.selected.get(property);
            const {
              selected,
              facts: current,
              complete,
            } = groupedSelection && groupedFacts
              ? { selected: groupedSelection, facts: groupedFacts, complete: true }
              : await readProperty(property);
            const start = statementFacts.length;
            for (const entry of selected) {
              const fact = current.get(
                currentRelationKey({ subject: subjectId, property, candidate: entry.statement }),
              );
              if (fact) statementFacts.push(fact);
              else {
                if (birthKeyword?.statement === entry.statement) return retryFreshness();
                const view = await slotView(client, subjectId, property, context, defaults, entry.slot);
                if (view.resolution) resolution[property] = view.resolution;
              }
            }
            // Preserve every current preview position, including undisclosed ones. Alternatives
            // use spare space only and go through the same support, source and target checks.
            // A sparse prefix cannot prove that any current position is spare.
            if (complete && deprecatedBySelection.size && selected.length < 12) {
              let remaining = 12 - selected.length;
              const seen = new Set(selected.map((entry) => entry.statement));
              for (const fact of statementFacts.slice(start)) {
                for (const alternative of deprecatedBySelection.get(fact) ?? []) {
                  const id = alternative.statement_id;
                  if (!id || seen.has(id)) continue;
                  seen.add(id);
                  statementFacts.push(alternative);
                  if (--remaining === 0) break;
                }
                if (!remaining) break;
              }
            }
          }
        }
        if (!allowed) return null;
        const supported = await supportedFacts(
          client,
          routeKey,
          subjectId,
          [...currentTerms(asFacts(rows)), ...statementFacts],
          termRevisionSources(rows),
        );
        return {
          freshnessRetry: false as const,
          active,
          reviewedIdentity:
            summaries.reviewIdentity && subjectId === id && !terminal
              ? await observeReviewedPersonIdentity(client, subjectId, summaries.reviewIdentity, routeKey, release)
              : null,
          rows,
          supported,
          maintainedWordCount:
            summaries.includeCountMaintenance &&
            !terminal &&
            context === GLOBAL_SUBJECT_CONTEXT &&
            rows[0]!.type === 'schema:Book'
              ? await maintainedWordCount(client, subjectId, supported)
              : undefined,
          members:
            terminal || !rows[0]!.has_members
              ? []
              : (await readSourceMembers.run(client, { route, subject_id: subjectId })).map((row) => row.member_id),
          release,
          layerDigest: layer.digest,
          component,
          resolution,
          relationCounts,
        };
      }
      const readCurrent = () =>
        withReadTransaction(
          pool,
          (client) => readCurrentOn(client, check, expectedRevision, expectedSecurityRevision),
          deadline,
          { batchTransactionSetup: summaries.reuseSnapshotEvidence === true },
        );
      let snapshot = await readCurrent();
      while (snapshot?.freshnessRetry) {
        expectedRevision = snapshot.revision;
        expectedSecurityRevision = snapshot.securityRevision;
        requireAccessDeadline(deadline);
        await requireProjection(snapshot.component, 'revision-recheck');
        await refreshStatementReaderAuthorization();
        check = await prepare();
        snapshot = await readCurrent();
      }
      return snapshot;
    };
    return summaries.readAs ? summaries.readAs(readOriginal) : readOriginal();
  };
  const snapshot = await readSnapshot(id);
  if (!snapshot) return null;
  const { rows, component, release, layerDigest, resolution, relationCounts, active, members } = snapshot;
  const reuseBookVisibility = summaries.reuseSnapshotEvidence && rows[0]!.type === 'schema:Book' && !members.length;
  const directDisplay =
    active &&
    reuseBookVisibility &&
    summaries.shareCoverlessReference &&
    ports.readBookDisplayPoint &&
    rows.length === 1 &&
    rows[0]!.revision === 1 &&
    rows[0]!.security_revision === '0' &&
    rows[0]!.native_revision &&
    rows[0]!.kind === 'label' &&
    !currentReadSnapshot(pool) &&
    !readsPrivateStatements() &&
    !hasQueryAccounting(pool) &&
    snapshot.supported.every(({ source }) => source === null)
      ? ports.readBookDisplayPoint
      : undefined;
  let rootDisplay: Awaited<ReturnType<typeof readBookDisplayPoint>>;
  let referenceDisplay: typeof rootDisplay;
  async function readRootSummary(): Promise<SubjectSummary | null> {
    if (active && directDisplay && summaries.prepareSummaryBatch) {
      const access = (await summaries.prepareSummaryBatch()).anonymousSubjectRead;
      const display = access && (await directDisplay(pool, 'summary', id, active, access, deadline));
      if (display) {
        rootDisplay = display;
        const { type, types, labels } = display;
        return display.allowed
          ? {
              id,
              type,
              types,
              label: chooseLabel(labels, summaries.languages ?? []),
              creativeWork: types.includes('schema:CreativeWork'),
              cover: null,
            }
          : null;
      }
    }
    if (
      active &&
      reuseBookVisibility &&
      summaries.shareCoverlessReference &&
      summaries.prepareSummaryBatch &&
      rows[0]!.has_published_book_summary === false &&
      rows[0]!.revision === 1 &&
      !currentReadSnapshot(pool) &&
      !readsPrivateStatements() &&
      !hasQueryAccounting(pool)
    ) {
      const access = (await summaries.prepareSummaryBatch()).anonymousSubjectRead;
      if (access) {
        const label = await readBookDetailLabel(
          pool,
          deadline,
          route!,
          id,
          summaries.languages ?? [],
          active.release,
          access,
        );
        if (label) return label;
      }
    }
    // The native Summary still reads its current data and authorization on a miss.
    const publishedSummary =
      active && rows[0]!.type === 'schema:Book' && rows[0]!.has_published_book_summary !== false && !members.length
        ? await summaries.readPublishedBookSummary?.(id, active.digest)
        : undefined;
    return (
      publishedSummary ??
      (active
        ? ((
            await readSummaries(
              {
                client: pool,
                pool,
                routeKey,
                deadline,
                release: active.release,
                ...(reuseBookVisibility && { prepareSnapshotDecisions: summaries.prepareSummaryBatch }),
                authorize:
                  summaries.authorize ??
                  (async (connection, subject) => subject === id && authorize(connection as PoolClient)),
              },
              [id],
              { languages: summaries.languages ?? [] },
            )
          ).get(id) ?? null)
        : null)
    );
  }
  const readBookReference = ports.readBookRelatedReference;
  const shareBookReference =
    summaries.shareCoverlessReference &&
    reuseBookVisibility &&
    !currentReadSnapshot(pool) &&
    !readsPrivateStatements() &&
    snapshot.supported.every(({ source }) => source === null);
  let rootSummary: SubjectSummary | null | undefined;
  let coverlessReference: CoverlessBookReference | undefined;
  const supported = await disclosedTargets(
    pool,
    release,
    snapshot.supported,
    summaries.authorize,
    summaries.prepareSummaryBatch,
    deadline,
    reuseBookVisibility,
    shareBookReference && readBookReference
      ? async (target, native) => {
          if (target === id || routeOf(target) === null) return;
          // Close the reference after the independently current root Summary, at the presentation cut.
          rootSummary = await readRootSummary();
          if (rootSummary?.cover) return;
          const display =
            active && directDisplay && (await directDisplay(pool, 'reference', target, active, native, deadline));
          if (display) {
            referenceDisplay = display;
            const { id, labels, allowed, type, types } = display;
            coverlessReference = { id, allowed, reference: { labels }, summary: { type, types, cover: null } };
            return coverlessReference;
          }
          coverlessReference = await withBookDetailObservation(
            pool,
            async (client) => (await observeBookRelatedReference(client, target, readBookReference, native)).coverless,
            deadline,
          );
          return coverlessReference;
        }
      : undefined,
  );
  // Membership is current identity state, never revision/candidate history. Each admitted original
  // contributes only live displayed terms and selected slots, with fresh original Access and fences.
  const termKeys = new Map<string, unknown>();
  const factKeys = new Set<string>();
  const statementCounts = new Map<FactRow['property'], number>();
  const displayed: FactRow[] = [];
  const importedSources: Source[] = [];
  // Signed pages need the same final proof while retaining their own slot and Access reads.
  const globalDetail =
    context === GLOBAL_SUBJECT_CONTEXT && (summaries.anonymousDetail || summaries.signedGlobalDetail);
  const sourceHolders: SourceHolder[] = [];
  const key = (fact: FactRow) => {
    if (fact.kind !== 'statement')
      return JSON.stringify([fact.kind, fact.language, fact.kind === 'alias' ? fact.body : null]);
    const body = fact.body as Record<string, unknown>;
    return JSON.stringify([fact.property, body.value, body.qualifiers, body.references]);
  };
  const add = (entries: SupportedFact[], holder: SubjectReadRow, epoch: number, original = false) => {
    const firstSource = importedSources.length;
    for (const entry of entries) {
      const fact = entry.fact;
      const identity = key(fact);
      if (fact.kind !== 'statement') {
        if (termKeys.has(identity) && termKeys.get(identity) !== fact.body) continue;
        if (!termKeys.has(identity)) {
          termKeys.set(identity, fact.body);
          displayed.push(fact);
        }
      } else if (!original || !factKeys.has(identity)) {
        const count = statementCounts.get(fact.property) ?? 0;
        if (original && count >= (isRelationProperty(release, fact.property!) ? 12 : 32)) continue;
        factKeys.add(identity);
        statementCounts.set(fact.property, count + 1);
        displayed.push(fact);
      }
      if (entry.source && 'source' in entry.source && typeof entry.source.source === 'string')
        importedSources.push(entry.source);
    }
    if (globalDetail && original && importedSources.length > firstSource) sourceHolders.push({ row: holder, epoch });
  };
  add(supported, rows[0]!, component.epoch);
  for (const member of snapshot.members) {
    const original = await readSnapshot(member, id);
    if (!original) continue;
    add(
      await disclosedTargets(
        pool,
        original.release,
        original.supported,
        summaries.authorize,
        summaries.prepareSummaryBatch,
        deadline,
      ),
      original.rows[0]!,
      original.component.epoch,
      true,
    );
  }
  const dataTypes = factDataTypes(release, displayed);
  const subject = resolveItem(id, displayed, rows[0]!.type, dataTypes, {
    revision: rows[0]!.revision,
    release: layerDigest,
    context,
    resolution,
    relationCounts,
  });
  // Publish no key for an omitted source, rejected history, suppressed slot or hidden target.
  if (selections) {
    for (const fact of displayed) {
      const selection = selections.get(fact);
      if (selection && fact.statement_id && (fact.body as Statement).rank !== 'deprecated')
        (subject.statementSelections ??= {})[fact.statement_id] = selection;
    }
  }
  if (routeKey && !(summaries.deferSourceRecords && globalDetail && importedSources.length > 0))
    subject.sourceRecords = await readSourceRecords(pool, routeKey, importedSources);
  let summary = rootSummary === undefined ? await readRootSummary() : rootSummary;
  if (directDisplay && !importedSources.length)
    rememberPublicPresentation(subject, rows, rootDisplay, referenceDisplay);
  const labelExcluded =
    globalDetail && summary?.label && subject.labels[summary.label.language] !== summary.label.value;
  const descriptionExcluded =
    summary?.description && subject.descriptions[summary.description.language] !== summary.description.value;
  if (summary && (labelExcluded || descriptionExcluded)) {
    // Summary's independent term-head read cannot reintroduce text excluded by Detail disclosure.
    const languageValues = subject.statements['schema:inLanguage'] ?? [];
    const original =
      languageValues.find(
        ({ value, rank }) => rank === 'preferred' && value.type === 'value' && typeof value.content === 'string',
      ) ??
      languageValues.find(
        ({ value, rank }) => rank === 'normal' && value.type === 'value' && typeof value.content === 'string',
      );
    const language = original?.value.type === 'value' ? (original.value.content as string) : undefined;
    const requested = summaries.languages ?? [];
    const { description: selected, ...rest } = summary;
    const description = descriptionExcluded ? chooseLabel(subject.descriptions, requested, language) : selected;
    summary = {
      ...rest,
      label: labelExcluded ? chooseLabel(subject.labels, requested, language) : summary.label,
      ...(description && { description }),
    };
  }
  // The display projection is independent of the fenced statement view. Recheck
  // its selected media's exact source home before disclosing the cover metadata.
  if (summary?.cover && routeKey) {
    const lifecycle = ports;
    const media = await lifecycle.checkCover(pool, summary.cover.media);
    if (!media?.source) summary.cover = null;
    else {
      const { source, external_id, field_group } = media.source;
      const tuple = {
        route: lifecycle.importedTupleRoute(routeKey, source, external_id),
        source,
        external_id,
        field_group,
      };
      const [fence] = await ports.readAnchoredCoverFences(pool, partitionOf(tuple.route), [tuple]);
      if (!fence || fence.takenDown) summary.cover = null;
    }
    requireAccessDeadline(deadline);
  }
  let selectedSynopsis: SelectedSynopsisResult | undefined;
  if (summaries.selectedSynopsis) {
    const { input, admit } = summaries.selectedSynopsis;
    selectedSynopsis = { kind: 'changed' };
    if (context !== GLOBAL_SUBJECT_CONTEXT || input.context !== GLOBAL_SUBJECT_CONTEXT || input.realm) {
      selectedSynopsis = { kind: 'unsupported' };
    } else {
      const fact =
        input.pageRelease && input.pageRelease !== active?.digest ? undefined : selectedSynopsisFact(subject, input);
      if (fact && (await admit())) {
        // Content has released every home before this final authoritative Semantic pass.
        await refreshStatementReaderAuthorization();
        const check = summaries.prepareAuthorize ? await summaries.prepareAuthorize(id) : authorize;
        const pageRelease = input.pageRelease ? await ports.readActiveRelease(pool) : undefined;
        const final = await withReadTransaction(
          pool,
          async (client) => {
            if (input.pageRelease && pageRelease?.digest !== input.pageRelease) return null;
            const identity = await readSubjectIdentity.run(client, {
              route,
              subject_id: id,
              partition_no: partitionOf(route),
              link_consumer: '',
              observe_global_heads: false,
            });
            if (
              !identity ||
              identity.visibility !== 'visible' ||
              identity.redirect ||
              !(await check(client)) ||
              identity.revision !== rows[0]!.revision ||
              BigInt(identity.securityRevision) !== BigInt(rows[0]!.security_revision)
            )
              return null;
            const stored = await ports.readRelease(client, rows[0]!.release);
            if (!stored) throw new Error('Subject revision release is missing');
            const layer = await ports.layerRelease(client, { digest: rows[0]!.release, release: stored }, context);
            if (layer.digest !== input.release) return null;
            const slot = await slotView(client, id, 'schema:abstract', context, defaults);
            return supportedFacts(client, routeKey, id, slot.facts);
          },
          deadline,
        );
        if (final) {
          const current = await disclosedTargets(
            pool,
            release,
            final,
            summaries.authorize,
            summaries.prepareSummaryBatch,
            deadline,
          );
          const admitted = resolveItem(
            id,
            current.map((entry) => entry.fact),
            subject.type,
            factDataTypes(
              release,
              current.map((entry) => entry.fact),
            ),
            {
              revision: subject.revision,
              release: subject.release,
              context,
              resolution: {},
              relationCounts: {},
            },
          );
          const currentFact = selectedSynopsisFact(admitted, input);
          if (currentFact && JSON.stringify(currentFact) === JSON.stringify(fact))
            selectedSynopsis = {
              kind: 'matched',
              fact: redactSynopsisFact(currentFact),
              context,
              release: subject.release,
            };
        }
      } else if (fact) selectedSynopsis = { kind: 'missing' };
    }
    if (Buffer.byteLength(JSON.stringify({ input, selectedSynopsis }), 'utf8') > 262144)
      selectedSynopsis = { kind: 'unavailable' };
  }
  return {
    ...(coverlessReference && { coverlessReference }),
    observedRevisionRelease: { digest: layerDigest, release },
    ...(globalDetail && importedSources.length
      ? {
          sourceDisclosure: {
            sources: importedSources,
            // A merged original contributes only through the current terminal holder.
            holders: [{ row: rows[0]!, epoch: component.epoch }, ...sourceHolders],
          },
        }
      : {}),
    result: {
      ...(selectedSynopsis ? { selectedSynopsis } : {}),
      ...(snapshot.maintainedWordCount &&
        subject.statements['schema:wordCount']?.some((value) => value.id === snapshot.maintainedWordCount) && {
          maintainedWordCount: snapshot.maintainedWordCount,
        }),
      ...(summaries.reviewIdentity ? { reviewedIdentity: snapshot.reviewedIdentity } : {}),
      account: rows[0]!.account === null ? null : { id: rows[0]!.account },
      summary,
      subject,
      component,
    },
  };
}

function relatedIds(subject: Item): { propertyIds: Set<string>; subjectIds: Set<string> } {
  const propertyIds = new Set<string>();
  const subjectIds = new Set<string>();
  const visit = (snak: Item['statements'][string][number]['qualifiers'][number]) => {
    propertyIds.add(snak.property.id);
    if (
      snak.property.data_type === 'wikibase-item' &&
      snak.value.type === 'value' &&
      typeof snak.value.content === 'string'
    )
      subjectIds.add(snak.value.content);
  };
  for (const [property, statements] of Object.entries(subject.statements)) {
    propertyIds.add(property);
    for (const statement of statements) {
      statement.qualifiers.forEach(visit);
      statement.references.forEach((reference) => reference.parts.forEach(visit));
      if (
        statement.property.data_type === 'wikibase-item' &&
        statement.value.type === 'value' &&
        typeof statement.value.content === 'string'
      )
        subjectIds.add(statement.value.content);
    }
  }
  return { propertyIds, subjectIds };
}

export type SubjectCorrectionActions =
  | { state: 'available'; actions: { action: string; operations: string[] }[] }
  | { state: 'concealed' | 'stale' | 'unavailable' };

export type SubjectCorrectionActionsInput = {
  pool: Pool;
  access: Access;
  bindings: ViewerActionBindings;
  actor: Actor;
  clock: () => Date;
  subject: string;
  type: string;
  revision: number;
  deadline: number;
};

export type SubjectReadingApplication = Readonly<{
  readSubject(
    pool: Pool,
    id: string,
    authorize: (client: PoolClient) => Promise<boolean>,
    context: string,
    routeKey: Uint8Array,
    options?: SubjectReadOptions,
  ): Promise<SubjectReadResult | null>;
  readSubjectSummaries: SubjectSummaryReader;
  readBookPageSummaries(
    deps: SummaryReaderDependencies,
    ids: readonly string[],
    options: BookPageSummaryOptions,
  ): Promise<BookPageSummaries>;
  readBookSummaryPublications(
    deps: SummaryReaderDependencies,
    original: string,
    profiles: readonly (readonly string[])[],
  ): ReturnType<typeof readBookSummaryPublications>;
  readSubjectSummaryObservation: (
    deps: SummaryReaderDependencies,
    ids: readonly string[],
    options?: SummaryObservationOptions,
  ) => Promise<SubjectSummaryObservation>;
  readSubjectCorrectionActions(input: SubjectCorrectionActionsInput): Promise<SubjectCorrectionActions>;
  readRelated: typeof readRelatedNative;
  loadRelated(client: object, ids: readonly string[]): ReturnType<typeof loadRelated>;
  readPage(input: SubjectReadingPageRequest): Promise<SubjectReadingPageResult>;
}>;

/** Build one read application from explicit Semantic and current Content capabilities. */
export function createSubjectReadingApplication(ports: SubjectReadingPorts): SubjectReadingApplication {
  let application: SubjectReadingApplication;
  application = Object.freeze({
    readSubject: async (pool, id, authorize, context, routeKey, options = {}) =>
      (
        await readSubjectNative(
          ports,
          application.readSubjectSummaries,
          pool,
          id,
          authorize,
          context,
          routeKey,
          options,
        )
      )?.result ?? null,
    readSubjectSummaries: (deps, ids, options = {}) => readSubjectSummaries(ports, deps, ids, options),
    readBookPageSummaries: (deps, ids, options) => readBookPageSummaries(ports, deps, ids, options),
    readBookSummaryPublications: (deps, original, profiles) =>
      readBookSummaryPublications(ports, deps, original, profiles),
    readSubjectSummaryObservation: (deps, ids, options = {}) =>
      readSubjectSummaryObservation(ports, deps, ids, options),
    readSubjectCorrectionActions: readSubjectCorrectionActionsNative,
    readRelated: readRelatedNative,
    loadRelated,
    readPage: (input) => readSubjectPage(application, ports, input),
  });
  return application;
}

async function readSubjectPage(
  application: SubjectReadingApplication,
  ports: SubjectReadingPorts,
  input: SubjectReadingPageRequest,
): Promise<SubjectReadingPageResult> {
  return input.runNative((permit) => readAdmittedSubjectPage(application, ports, input, permit));
}

async function readAdmittedSubjectPage(
  application: SubjectReadingApplication,
  ports: SubjectReadingPorts,
  input: SubjectReadingPageRequest,
  yieldAdmission: YieldSubjectAdmission | undefined,
): Promise<SubjectReadingPageResult> {
  const { runtime } = input;
  const { pool, routeKey, actor, access, deadline } = runtime;
  const reuseSnapshotEvidence = actor.kind === 'anonymous' && input.context === GLOBAL_SUBJECT_CONTEXT && !runtime.work;
  const authorizeSummary = summaryAuthorization(async (id, batch) => {
    if (routeOf(id) === null) return async () => false;
    return input.authorization.prepareSummary(id, batch);
  }, input.authorization.prepareSummaryBatch);
  function readReferences(
    ids: readonly string[],
    decide: SubjectSummaryBatchAuthorizer,
    mode: 'authorize' | 'observed' | 'book' = 'authorize',
  ): Promise<{
    references: Awaited<ReturnType<typeof readRelatedNative>>;
    summaries?: Map<string, Pick<DisplaySummary, 'type' | 'types' | 'cover'> | null>;
  }> {
    return withReadTransaction(
      pool,
      async (client) => {
        const allowed = mode === 'authorize' ? await decide(client, ids) : null;
        const readBook = mode === 'book' && ids.length === 1 ? ports.readBookRelatedReference : undefined;
        const original = ids[0]!;
        const book = readBook
          ? await observeBookRelatedReference(client, original, readBook, decide.anonymousSubjectRead)
          : undefined;
        if (book?.coverless) {
          const { allowed, reference, summary } = book.coverless;
          return {
            references: allowed ? { [original]: reference } : {},
            summaries: new Map(allowed ? [[original, summary]] : []),
          };
        }
        const bookReference = book?.reference;
        // Book labels stay provisional until the Summary batch authorizes their original ids.
        const references =
          bookReference?.references ??
          (allowed
            ? await application.readRelated(
                client,
                ids.filter((id) => allowed.get(id) === true),
              )
            : await application.readRelated(
                client,
                ids,
                mode === 'book'
                  ? undefined
                  : (visible) =>
                      decide(client, ids, async (_client, candidates) =>
                        Object.fromEntries(candidates.map((id) => [id, visible.has(id)])),
                      ),
              ));
        if (mode !== 'book') return { references };
        const relatedIds = [...new Set(Object.entries(references).map(([id, value]) => value.redirect ?? id))];
        const active = bookReference
          ? bookReference.active
          : relatedIds.length
            ? await ports.readActiveRelease(client)
            : null;
        if (active && relatedIds.length === 1 && !bookReference?.genericPlan)
          await client.query('SET LOCAL plan_cache_mode = force_generic_plan');
        let originals: ReadonlyMap<string, boolean> | undefined;
        const decideReferences: SubjectSummaryBatchAuthorizer = async (snapshot, requested, eligibility) => {
          if (originals || !eligibility) return decide(snapshot, requested, eligibility);
          const summaryIds = new Set(requested);
          originals = await decide(
            snapshot,
            [...new Set([...Object.keys(references), ...requested])],
            async (connection, candidates, at) => {
              const projected = candidates.filter((id) => summaryIds.has(id));
              const visible = projected.length ? await eligibility(connection, projected, at) : {};
              return Object.fromEntries(
                candidates.map((id) => [id, Object.hasOwn(references, id) || visible[id] === true]),
              );
            },
          );
          return originals;
        };
        // A redirect keeps separate decisions for the requested original and its target.
        // Editions discovered by this projection still get their own decisions.
        const { summaries } = active
          ? await projectSummaries(
              ports,
              { client, pool, routeKey, deadline, release: active.release, decideBook: decideReferences },
              relatedIds,
              { languages: input.languages },
            )
          : { summaries: new Map<string, SubjectSummary | null>() };
        return {
          references: Object.fromEntries(Object.entries(references).filter(([id]) => originals?.get(id) === true)),
          summaries,
        };
      },
      deadline,
      { batchTransactionSetup: reuseSnapshotEvidence },
    );
  }
  function prepareReferences(subject: Item) {
    const ids = relatedIds(subject);
    if (ids.subjectIds.size > 256) throw new TypeError('A related read accepts at most 256 ids');
    return { propertyIds: ids.propertyIds, readableIds: [...ids.subjectIds].filter((id) => routeOf(id) !== null) };
  }
  const synopsisAnchors: SubjectComponent[] = [];
  const plainAnonymousGlobal =
    reuseSnapshotEvidence &&
    !input.includeCountMaintenance &&
    !input.includeViewerActions &&
    !input.includeDocuments &&
    !input.selectedSynopsis &&
    !input.reviewIdentity;
  const deferSourceRecords = plainAnonymousGlobal && !input.seen?.length && !input.observeMissingCheckpoint;
  const signedGlobalDetail = actor.kind === 'account' && input.context === GLOBAL_SUBJECT_CONTEXT;
  const options: NativeSubjectReadOptions = {
    languages: input.languages,
    ...(actor.kind === 'anonymous' ? { anonymousDetail: true } : {}),
    ...(signedGlobalDetail && { signedGlobalDetail: true }),
    reuseSnapshotEvidence,
    batchPrimary: plainAnonymousGlobal,
    ...(deferSourceRecords && { deferSourceRecords: true, shareCoverlessReference: true }),
    ...(reuseSnapshotEvidence &&
      ports.readPublishedBookSummary && {
        readPublishedBookSummary: (original, digest) =>
          ports.readPublishedBookSummary!(
            runtime,
            original,
            input.languages,
            digest,
            input.authorization.prepareSummaryBatch,
          ),
      }),
    ...(input.reviewIdentity ? { reviewIdentity: input.reviewIdentity } : {}),
    ...(input.includeCountMaintenance ? { includeCountMaintenance: true } : {}),
    ...(input.selectedSynopsis
      ? {
          selectedSynopsis: {
            input: input.selectedSynopsis,
            admit: async () => {
              const admitted = await ports.readCurrentDocument(runtime, input.selectedSynopsis!.document);
              for (const anchor of admitted?.anchors ?? [])
                synopsisAnchors.push({
                  partition: anchor.partition.partitionNo,
                  epoch: anchor.epoch,
                  position: anchor.position,
                });
              const document = admitted?.document;
              return (
                !!document &&
                document.availability === 'available' &&
                document.subjectId === input.subject &&
                document.candidateId === input.selectedSynopsis!.statement &&
                document.digest === input.selectedSynopsis!.digest &&
                document.language === input.selectedSynopsis!.language
              );
            },
          },
        }
      : {}),
    authorize: authorizeSummary,
    seen: input.seen,
    ...(input.observeMissingCheckpoint ? { observeMissingCheckpoint: true } : {}),
    ...(yieldAdmission ? { yieldAdmission } : {}),
    deadline,
    prepareSummaryBatch: input.authorization.prepareSummaryBatch,
    // Sequential Access preparation can share this read's live normal permit.
    prepareAuthorize: (id) => input.authorization.prepareDetail(id, yieldAdmission),
    readAs: input.readAs,
  };
  const read = await readSubjectNative(
    ports,
    application.readSubjectSummaries,
    pool,
    input.subject,
    async () => false,
    input.context,
    routeKey,
    options,
  ).catch((error: unknown) => {
    if (error instanceof SubjectRedirectError) return { redirect: error } as const;
    throw error;
  });
  if (read && 'redirect' in read) return { kind: 'redirect', from: read.redirect.from, to: read.redirect.to };
  if (!read) return { kind: 'not-found' };
  const { result } = read;

  // The holder interpreted the facts with this exact layer. A read can compose
  // a private extension without any write having registered its digest.
  const { digest, release } = read.observedRevisionRelease;
  if (digest !== result.subject.release) throw new Error('Subject revision release changed during composition');
  const { propertyIds, readableIds } = prepareReferences(result.subject);
  const observedReferences = reuseSnapshotEvidence;
  const includeSummaries =
    observedReferences &&
    result.subject.type === 'schema:Book' &&
    !input.includeViewerActions &&
    !input.includeDocuments &&
    !input.reviewIdentity &&
    !input.selectedSynopsis;
  const capturedReference = read.coverlessReference;
  const { references, summaries: referenceSummaries } =
    capturedReference?.allowed && readableIds.length === 1 && capturedReference.id === readableIds[0]
      ? {
          references: { [capturedReference.id]: capturedReference.reference },
          summaries: new Map([[capturedReference.id, capturedReference.summary]]),
        }
      : readableIds.length
        ? await readReferences(
            readableIds,
            await input.authorization.prepareSummaryBatch(),
            includeSummaries ? 'book' : observedReferences ? 'observed' : 'authorize',
          )
        : { references: {} };
  const shareCurrentBase = reuseSnapshotEvidence && result.subject.type === 'schema:Book' && readableIds.length > 0;
  const referencedIds = Object.entries(references).map(([id, value]) => value.redirect ?? id);
  const active =
    input.includeViewerActions || (!referenceSummaries && referencedIds.length)
      ? await ports.readActiveRelease(pool)
      : null;
  const related: SubjectReadingPageAnswer['related'] = {};
  for (const property of propertyIds) {
    const definition = release.properties[property];
    if (definition) related[property] = { labels: definition.labels };
  }
  let currentViewerActions: SubjectReadingPageAnswer['viewerActions'];
  if (input.includeViewerActions) {
    if (!active || !Object.hasOwn(active.release.types, result.subject.type) || !input.viewerActionBindings) {
      currentViewerActions = { state: 'unavailable' };
    } else {
      let actionRead: SubjectCorrectionActions;
      try {
        actionRead = await application.readSubjectCorrectionActions({
          pool,
          access,
          bindings: input.viewerActionBindings,
          actor,
          clock: runtime.clock,
          subject: input.subject,
          type: result.subject.type,
          revision: result.subject.revision,
          deadline,
        });
      } catch {
        actionRead = { state: 'unavailable' };
      }
      currentViewerActions =
        actionRead.state === 'available'
          ? { state: 'available', actions: actionRead.actions }
          : { state: 'unavailable' };
    }
  }

  const summaries =
    referenceSummaries ??
    (active && referencedIds.length
      ? await application.readSubjectSummaries(
          {
            client: pool,
            pool,
            routeKey,
            deadline,
            release: active.release,
            authorize: authorizeSummary,
            ...(shareCurrentBase && {
              prepareSnapshotDecisions: input.authorization.prepareSummaryBatch,
            }),
          },
          referencedIds,
          { languages: input.languages },
        )
      : new Map<string, SubjectSummary | null>());
  for (const [id, reference] of Object.entries(references)) {
    const summary = summaries.get(reference.redirect ?? id);
    if (summary) related[id] = { ...reference, type: summary.type, types: summary.types, cover: summary.cover };
  }
  if (input.selectedSynopsis && result.selectedSynopsis?.kind === 'matched') {
    const fact = result.selectedSynopsis.fact;
    const ids = new Set(
      [fact, ...fact.qualifiers, ...fact.references.flatMap((reference) => reference.parts)].flatMap((snak) => [
        snak.property.id,
        ...(snak.property.data_type === 'wikibase-item' &&
        snak.value.type === 'value' &&
        typeof snak.value.content === 'string'
          ? [snak.value.content]
          : []),
      ]),
    );
    const labels = Object.fromEntries(
      Object.entries(related)
        .filter(([id]) => ids.has(id))
        .map(([id, entry]) => [id, { labels: entry.labels }]),
    );
    if (
      Buffer.byteLength(
        JSON.stringify({
          input: input.selectedSynopsis,
          result: result.selectedSynopsis,
          labels,
          subject: result.subject.labels,
        }),
        'utf8',
      ) > 262144
    )
      result.selectedSynopsis = { kind: 'unavailable' };
  }

  const documentRead = input.includeDocuments
    ? await ports.readCharacterDocuments(runtime, result.subject, release, input.languages[0] ?? 'en')
    : undefined;
  const anchors: SubjectComponent[] = [
    ...synopsisAnchors,
    ...(documentRead?.anchors ?? []).map((anchor) => ({
      partition: anchor.partition.partitionNo,
      epoch: anchor.epoch,
      position: anchor.position,
    })),
    result.component,
  ];
  const collection = collectionProfile(release, result.subject.type);
  const answer: SubjectReadingPageAnswer = {
    subject: result.subject,
    ...(collection ? { collection } : {}),
    ...(result.maintainedWordCount ? { maintainedWordCount: result.maintainedWordCount } : {}),
    ...(result.selectedSynopsis ? { selectedSynopsis: result.selectedSynopsis } : {}),
    ...(input.reviewIdentity ? { reviewedIdentity: result.reviewedIdentity ?? null } : {}),
    account: result.account,
    summary: result.summary,
    related,
    ...(documentRead ? { documents: documentRead.documents } : {}),
    ...(currentViewerActions ? { viewerActions: currentViewerActions } : {}),
  };
  if (read.sourceDisclosure) {
    const { sources, holders } = read.sourceDisclosure;
    try {
      const checks: AccessCheck[] = [];
      for (const { row } of holders) checks.push(await input.authorization.prepareDetail(row.id, yieldAdmission));
      const combineHomes = signedGlobalDetail || (deferSourceRecords && result.subject.type === 'schema:Book');
      const checkCurrentSource = () =>
        withReadTransaction(
          pool,
          async (client) => {
            for (const [index, { row, epoch }] of holders.entries()) {
              const identity = await readAuthorizedSubjectIdentity(
                pool,
                client,
                routeOf(row.id)!,
                row.id,
                checks[index]!,
              );
              if (
                !identity ||
                identity.epoch !== epoch ||
                identity.redirect !== row.redirect ||
                identity.revision !== row.revision ||
                identity.securityRevision !== row.security_revision
              )
                throw new SubjectSourceDisclosureChangedError();
            }
            const withdrawn = await fencedIds(
              client,
              routeKey,
              sources.map((source, index) => ({ id: String(index), source })),
              combineHomes ? 'in-fence-read' : true,
            );
            if (withdrawn.size) throw new SubjectSourceDisclosureChangedError();
          },
          deadline,
          { batchTransactionSetup: deferSourceRecords },
        );
      if (deferSourceRecords) {
        // Commit metadata first, then open a fresh holder and fence snapshot on the same lease.
        result.subject.sourceRecords = await withBoundedIndependentReads(
          pool,
          deadline,
          async () => {
            const records = await readSourceRecords(pool, routeKey, sources, deadline);
            await checkCurrentSource();
            return records;
          },
          { deadlineError: () => new AccessUnavailableError('deadline') },
        );
      } else await checkCurrentSource();
    } catch (error) {
      if (error instanceof FencePending) throw new SubjectSourceDisclosureChangedError();
      throw error;
    }
  }
  return {
    kind: 'answer',
    answer,
    revision: result.subject.revision,
    anchors,
    private: Boolean(
      input.includeViewerActions ||
      input.includeCountMaintenance ||
      documentRead ||
      input.reviewIdentity ||
      input.selectedSynopsis,
    ),
  };
}

// Viewer action resources and correction advice now share the composed reading application.
/** Shared native evidence for ordinary subject disclosure and personal batches. */
export async function readSubjectPublicStates(client: AccessClient, ids: readonly string[]) {
  return readSubjectPublicStatesStatement.run(client, { routes: ids.map((id) => routeOf(id)!), ids: [...ids] });
}

/** Native Subject points supply both generic disclosure and exact released-Type disclosure. */
function subjectViewerActionResource(type?: string): ViewerActionResource {
  return {
    readAction: 'subject:read',
    async read(client, ids) {
      const rows = await readSubjectPublicStates(client, ids);
      // Hidden subjects are absent even if a caller independently holds subject:read.
      return Object.fromEntries(
        rows
          .filter((row) => (type === undefined || row.type === type) && row.visibility === 'visible')
          .map((row) => [row.id, true]),
      );
    },
  };
}

/** Register generic Subject disclosure and the released catalogue, including namespaced Types. */
export function subjectViewerActionResources(): ViewerActionResources {
  return memoizedValue(
    subjectViewerActionResources,
    () =>
      new Map([
        ['semantic.subject', subjectViewerActionResource()],
        ...Object.keys(bundledRelease.types).map((type): [string, ViewerActionResource] => [
          type,
          subjectViewerActionResource(type),
        ]),
      ]),
  );
}

/** Native Context resolver shares the exact directory lifecycle reader; candidates and creators never grant. */
export const contextViewerActionResource: ViewerActionResource = {
  readAction: 'context:read',
  async read() {
    throw new ContextDirectoryPreparingError();
  },
  async prepare({ pool, access, actor, ids, deadline }) {
    const entries = await authorizedContextMetadata({ pool, access }, { actor, ids, deadline });
    const visible = new Map(entries.map((entry) => [entry.id, entry]));
    return {
      readAction: 'context:read',
      async read(client, keys, at) {
        const rows = await client.query<{ id: string; state: string; labels: Record<string, string> }>(
          `SELECT context_id::text AS id,state,labels FROM semantic.context
           WHERE (route,context_id) IN (SELECT * FROM unnest($1::int[],$2::uuid[]))
             AND (state='active' OR (state='deleted' AND $3::timestamptz<purge_after))`,
          [keys.map((id) => routeOf(id)!), [...keys], at],
        );
        return Object.fromEntries(
          rows.rows
            .filter((row) => {
              const prepared = visible.get(row.id);
              return (
                prepared &&
                prepared.state === row.state &&
                JSON.stringify(prepared.labels) === JSON.stringify(row.labels)
              );
            })
            .map((row) => [row.id, true]),
        );
      },
      async actionAvailability(client, keys, actor, time) {
        const available = await contextNativeActions(client, keys, actor, time);
        return Object.fromEntries(
          keys.map((id) => {
            const actions = Object.fromEntries(
              ['context:read', 'context:create', 'context:delete', 'context:restore'].map((action) => [
                action,
                available[id]?.includes(action) ?? false,
              ]),
            );
            return [
              id,
              {
                ...actions,
                'context:accept': visible.get(id)?.state === 'active',
                'context:adopt': visible.get(id)?.state === 'active',
                'statement:propose': id === GLOBAL_SUBJECT_CONTEXT,
              },
            ];
          }),
        );
      },
    };
  },
};

/** Read mounted current correction operations against their Global parent and recheck the Subject. */
async function readSubjectCorrectionActionsNative(
  input: SubjectCorrectionActionsInput,
): Promise<SubjectCorrectionActions> {
  const route = routeOf(input.subject);
  if (
    route === null ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 1 ||
    input.revision >= Number.MAX_SAFE_INTEGER
  )
    return { state: 'unavailable' };
  const correctionOperations = new Set(['subject.propose', 'subject.terms']);
  if (input.type === 'schema:Book' || input.type === 'bf:Instance') correctionOperations.add('subject.edit_count');
  const mounted = (input.bindings.get('semantic.context') ?? []).filter(
    (binding) => binding.action === 'statement:propose' && correctionOperations.has(binding.operationId),
  );
  if (
    !mounted.length ||
    mounted.some(
      (binding) =>
        binding.authority !== 'resource' ||
        binding.fixedResourceId !== GLOBAL_SUBJECT_CONTEXT ||
        binding.accountAuthority,
    )
  )
    return { state: 'unavailable' };
  const witness: { state: 'pending' | 'ready' | 'concealed' | 'stale' } = { state: 'pending' };
  const inputSubject = input.subject;
  const inputType = input.type;
  const inputRevision = input.revision;
  const inputRoute = route;
  const sourceBoundContext: ViewerActionResource = {
    readAction: contextViewerActionResource.readAction,
    async read(client, ids, at, time) {
      return contextViewerActionResource.read(client, ids, at, time);
    },
    async prepare(input) {
      const prepared = await contextViewerActionResource.prepare!(input);
      return {
        ...prepared,
        async read(client, ids, at, time) {
          if (!ids.includes(GLOBAL_SUBJECT_CONTEXT)) return {};
          const subjects = await readSubjectPublicStates(client, [inputSubject]);
          const subject = subjects.find((row) => row.id === inputSubject);
          if (subject?.visibility !== 'visible' || subject.type !== inputType) {
            witness.state = 'concealed';
            return {};
          }
          const current = await client.query<{ revision: number }>(
            `SELECT revision FROM semantic.revision WHERE route=$1 AND subject_id=$2
             ORDER BY revision DESC LIMIT 1`,
            [inputRoute, inputSubject],
          );
          if (current.rows[0]?.revision !== inputRevision) {
            witness.state = current.rows.length ? 'stale' : 'concealed';
            return {};
          }
          witness.state = 'ready';
          return prepared.read(client, ids, at, time);
        },
      };
    },
  };
  const resources: ViewerActionResources = new Map([['semantic.context', sourceBoundContext]]);
  const bindings: ViewerActionBindings = new Map([
    [
      'semantic.context',
      mounted.map(
        ({ action, operationId, exposure }) =>
          ({
            action,
            operationId,
            exposure,
            authority: 'resource',
            fixedResourceId: GLOBAL_SUBJECT_CONTEXT,
          }) satisfies ViewerActionBinding,
      ),
    ],
  ]);
  try {
    const result = await readViewerActions(
      { pool: input.pool, access: input.access, resources, bindings, clock: input.clock },
      input.actor,
      [{ type: 'semantic.context', id: GLOBAL_SUBJECT_CONTEXT }],
      input.deadline,
    );
    if (witness.state === 'concealed') return { state: 'concealed' };
    if (witness.state === 'stale') return { state: 'stale' };
    const selected = result.resources[0];
    if (!selected || 'error' in selected || witness.state !== 'ready') return { state: 'unavailable' };
    return {
      state: 'available',
      actions: selected.viewerActions.flatMap((entry) => {
        if (entry.action !== 'statement:propose') return [];
        const operations = [...new Set(entry.operations.filter((operation) => correctionOperations.has(operation)))];
        return operations.length ? [{ action: entry.action, operations }] : [];
      }),
    };
  } catch {
    return witness.state === 'concealed' || witness.state === 'stale'
      ? { state: witness.state }
      : { state: 'unavailable' };
  }
}
