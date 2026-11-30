import type { readTermDetailSnapshot } from './term-detail-snapshot.ts';
import type { TermDetailWitness, termSummaryDisclosure } from './term-summary-disclosure.ts';
import { isDeepStrictEqual } from 'node:util';
import { readSummaryWitness, summaryPositionRegion } from './summary-currentness.ts';
import type { AccessWorkAccounting } from '../access/work.ts';
import type { Release } from '@rezics/definitions';
import { readNativeCalendarDate } from '@rezics/filter';
import type { MediaImportRequest } from '@rezics/definitions/media-import';
import type { Pool, PoolClient } from 'pg';
import type { ContentCoverRef, ContentImportedFieldGroup } from './contract/domain-ports.ts';
import type { SubjectComponent } from './contract/subject-values.ts';
import type { SubjectSummaryObservation, SummaryMismatch } from './contract/summaries.ts';
export type { SubjectSummaryObservation } from './contract/summaries.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import type {
  SubjectReadingAuthorizationPort,
  SubjectReadingNativePort,
  SubjectReadingFenceTuple,
  SubjectReadingFence,
} from './contract/index.ts';
import type { ContextRecord } from './context.ts';
import { fencedIds, fenceKey, withoutFencedEntries, type CandidateSource } from './fences.ts';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { accessRoot } from '../access/derived-access.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { deadlineFor } from '../request/deadline.ts';
import {
  partitionReadClient,
  partitionReadClientObservation,
  partitionReadClients,
  readSnapshotPartitions,
} from '../database/pool.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import {
  accessCheck,
  prepareReadDecisions,
  type Access,
  type AccessCheck,
  type AccessClient,
  type Actor,
} from '../request/access.ts';
import {
  readAuthorizedSubjectIdentity,
  relatedReadDecisionEligibility,
  relatedReadEligibility,
} from './eligibility.ts';
import { factDataTypes, isRelationProperty, resolveItem, type FactRow, type Item, type Statement } from './item.ts';
import { propertySlotViews, slotId, slotView } from './slots.ts';
import { chooseLabel } from './language.ts';
import readSummaries from './summaries-read.sql';
import { currentReadSnapshot, withReadTransaction } from './read.ts';
import {
  SubjectProjectionPreparingError,
  SubjectRedirectError,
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
import { privateLinks, readsPrivateStatements, refreshStatementReaderAuthorization } from './statement-disclosure.ts';
import { currentRelationFacts, currentRelationKey } from './current-relations.ts';
import { readSourceRecords } from './source-records.ts';
import { linksCaughtUp, subjectLinksCovered, subjectLinkWaitDeadline } from './link-freshness.ts';
import readSubjectIdentity from './read-subject-identity.sql';
import readSubjectStatement from './read-subject.sql';
import readHiddenStatement from './subject-read-hidden.sql';
import listOutboundLinks from './list-outbound-links-by-property.sql';
import globalLinkPreviews from './subject-global-link-previews.sql';
import readSourceMembers from './source-records-members.sql';
import { loadRelated, readRelatedVisibility, readRelated as readRelatedNative } from './related-subject-read.ts';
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
>;

type SubjectFenceTuple = SubjectReadingFenceTuple & { field_group: ContentImportedFieldGroup };
type SubjectFence = SubjectReadingFenceTuple & { field_group: ContentImportedFieldGroup } & SubjectReadingFence;

export type SubjectReadOptions = {
  reviewIdentity?: ReviewedPersonSource;
  /** Composition reuses the exact immutable layer observed with this Subject's revision. */
  onRelease?: (release: Release) => void;
  selectedSynopsis?: { input: SelectedSynopsisInput; admit: () => Promise<boolean> };
  languages?: readonly string[];
  authorize?: SummaryDependencies['authorize'];
  prepareSummaryBatch?: () => Promise<SubjectSummaryBatchAuthorizer>;
  seen?: readonly SubjectComponent[];
  observeMissingCheckpoint?: boolean;
  deadline?: number;
  prepareAuthorization?: () => Promise<AccessCheck>;
  prepareAuthorize?: (id: string) => Promise<AccessCheck>;
  termSnapshot?: (id: string, seen: readonly SubjectComponent[]) => ReturnType<typeof readTermDetailSnapshot>;
  termDisclosure?: (witness: TermDetailWitness) => ReturnType<typeof termSummaryDisclosure>;
  readAs?: <T>(read: () => Promise<T>) => Promise<T>;
  yieldAdmission?: <T>(wait: () => Promise<T>) => Promise<T>;
};
export type SubjectReadResult = {
  selectedSynopsis?: SelectedSynopsisResult;
  reviewedIdentity?: ReviewedPersonEndpoint | null;
  subject: Item;
  account: { id: string } | null;
  summary: SubjectSummary | null;
  component: SubjectComponent;
};
type TermSummaryWitness = TermDetailWitness & {
  type: string;
  labels: Record<string, string>;
  disclose?: SubjectReadOptions['termDisclosure'];
};
export type SubjectSummaryReader<Options extends SummaryReadOptions = SummaryReadOptions> = (
  deps: SummaryDependencies | SummaryReaderDependencies,
  ids: readonly string[],
  options?: Options,
) => Promise<Map<string, DisplaySummary | null>>;
export type SubjectReadingPageRequest = {
  runtime: SubjectReadingRuntime;
  subject: string;
  context: string;
  languages: readonly string[];
  authorization: SubjectReadingAuthorizationPort<AccessCheck> & {
    termSnapshot?: SubjectReadOptions['termSnapshot'];
    termDisclosure?: SubjectReadOptions['termDisclosure'];
    prepareSummaryBatch: () => Promise<SubjectSummaryBatchAuthorizer>;
  };
  runNative: <T>(
    read: (yieldAdmission?: <Value>(wait: () => Promise<Value>) => Promise<Value>) => Promise<T>,
  ) => Promise<T>;
  readAs: <T>(read: () => Promise<T>) => Promise<T>;
  seen: readonly SubjectComponent[];
  observeMissingCheckpoint?: boolean;
  selectedSynopsis?: SelectedSynopsisInput;
  reviewIdentity?: ReviewedPersonSource;
  includeViewerActions?: boolean;
  includeDocuments?: boolean;
  viewerActionBindings?: ViewerActionBindings;
};
export type SubjectReadingPageAnswer = {
  subject: Item;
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

export type CoverSummary = {
  media: string;
  width: number;
  height: number;
  placeholder: { thumbhash: string; color: string };
  variants: { format: 'avif' | 'webp'; width: number }[];
  focalPoint: { x: number; y: number } | null;
  credit: MediaImportRequest['credit'];
};
export type SubjectSummary = {
  id: string;
  type: string;
  types: string[];
  label: { value: string; language: string } | null;
  creativeWork: boolean;
  cover: CoverSummary | null;
};
export type DisplaySummary = SubjectSummary & { date?: string };
export type SummaryReadOptions = {
  languages?: readonly string[];
  publicationDateFor?: ReadonlySet<string>;
};
/** A merged original keeps its id; its summary is the survivor's and `redirect` names that survivor. */
export type RelatedSubjectSummary = SubjectSummary & { redirect?: string };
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
  maySeeCover?: SummaryDependencies['maySeeCover'];
};
type SummaryAuthorize = SummaryDependencies['authorize'];
type Batches = readonly (readonly string[])[];
export type SubjectSummaryBatchAuthorizer = (
  client: AccessClient,
  ids: readonly string[],
) => Promise<ReadonlyMap<string, boolean>>;

export function canBatchSummaryDecisions({ access, work }: Pick<SummaryReaderDependencies, 'access' | 'work'>) {
  return Boolean(access.prepareReadDecisions && !work && accessRoot(access) === access);
}

export async function prepareSummaryDecisions(deps: {
  access: Access;
  actor: Actor;
  pool: Pool;
  deadline: number;
}): Promise<SubjectSummaryBatchAuthorizer> {
  const { access, actor, pool, deadline } = deps;
  const decisions = await prepareReadDecisions(access, {
    actor,
    actions: new Set(['subject:read']),
    context: { pool, deadline },
  });
  const eligibility = relatedReadDecisionEligibility();
  return async (client, ids) => {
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
type SummarySources = readonly Readonly<{ partition: number; epoch: number; position: bigint }>[];
type SummaryActivation = Readonly<{ digest: string; head: number }>;
export type SummaryCoverState = 'available' | 'absent' | 'concealed';
export type SummaryObservationOptions = {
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
  emptyActivation: SummaryActivation | undefined,
) => Promise<void>;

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
  original: string | null;
  choices: { property: string; statement: StoredStatement; id: string }[];
};

function content(statement: StoredStatement | undefined): string | null {
  return statement?.value.type === 'value' && typeof statement.value.content === 'string'
    ? statement.value.content
    : null;
}
function image(row: Row): string | null {
  const images = row.choices.filter((choice) => choice.property === 'schema:image').map((choice) => choice.statement);
  return content(images.find((statement) => statement.rank === 'preferred') ?? images[0]!);
}

const PUBLICATION_DATE = 'schema:datePublished';

function publicationDate(statement: StoredStatement): string | undefined {
  if (statement.qualifiers?.length || statement.value.type !== 'value') return;
  const value = statement.value.content as { timezone?: number; before?: number; after?: number } | null;
  if (!value || [value.timezone, value.before, value.after].some((part) => part !== undefined && part !== 0)) return;
  const date = readNativeCalendarDate(value);
  if (!date || date.year <= 0) return;
  return [
    String(date.year).padStart(4, '0'),
    ...(date.month === undefined ? [] : [String(date.month).padStart(2, '0')]),
    ...(date.day === undefined ? [] : [String(date.day).padStart(2, '0')]),
  ].join('-');
}

/** One bounded, shared display projection. Unknown and undisclosed ids remain explicit null entries. */
async function readSubjectSummaries(
  ports: SubjectReadingPorts,
  deps: SummaryDependencies | SummaryReaderDependencies,
  ids: readonly string[],
  { languages = [], publicationDateFor, termWitness }: SummaryReadOptions & { termWitness?: TermSummaryWitness } = {},
): Promise<Map<string, DisplaySummary | null>> {
  return readSummaryBatch(ports, deps, ids, languages, undefined, undefined, false, publicationDateFor, termWitness);
}

/** Read the ordinary projection and retain its actual source homes for a
 * composing native reader. No owner connection survives the returned promise.
 */
async function readSubjectSummaryObservation(
  ports: SubjectReadingPorts,
  deps: SummaryReaderDependencies,
  ids: readonly string[],
  { languages = [], displayFallback = false, exactSubjectCurrentness = false }: SummaryObservationOptions = {},
): Promise<SubjectSummaryObservation> {
  const originals = [...ids];
  const selectedLanguages = [...languages];
  const labels = boundedLabelLanguages(selectedLanguages);
  async function read(previous?: { sources: SummarySources; at: string | undefined }) {
    let sources: SummarySources = [];
    let batches: Batches = [];
    let disclosed: ReadonlySet<string> = new Set();
    let covers: ReadonlyMap<string, SummaryCoverState> = new Map();
    let emptyActivation: SummaryActivation | undefined;
    const exact: {
      witness: Awaited<ReturnType<typeof readSummaryWitness>>;
      region: Awaited<ReturnType<typeof summaryPositionRegion>>;
    } = { witness: { status: 'dependent-source' }, region: null };
    const summaries = await readSummaryBatch(
      ports,
      deps,
      originals,
      selectedLanguages,
      async (observed, selected, visible, states, client, onlyOriginals, activation) => {
        sources = observed;
        batches = selected;
        disclosed = visible;
        covers = states;
        emptyActivation = activation;
        if (!exactSubjectCurrentness) return;
        if (previous) exact.region = await summaryPositionRegion(client, previous.sources, sources, originals);
        if (onlyOriginals && batches[0]!.every((id) => disclosed.has(id))) {
          exact.witness = await readSummaryWitness(client, deps, batches[0]!, previous?.at);
        }
      },
      labels,
      displayFallback,
    );
    return { sources, batches, disclosed, covers, summaries, emptyActivation, ...exact };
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
      // Prepare outside the snapshot. Decide again on the snapshot used to check source positions.
      const checks: AccessCheck[] = [];
      if (disclosed.size > 1 && canBatchSummaryDecisions(deps)) {
        const decide = await prepareSummaryDecisions(deps);
        const ids = [...disclosed];
        checks.push(async (client) => {
          const allowed = await decide(client, ids);
          return ids.every((id) => allowed.get(id) === true);
        });
      } else {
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
      }
      const mismatch = await withReadTransaction(
        deps.pool,
        async (client) => {
          const current = await readSnapshotPartitions(
            client,
            sources.map((source) => source.partition),
          );
          let advancedGlobalRelease: SummaryActivation | undefined;
          for (const source of sources) {
            const found = current.get(source.partition);
            if (!found) return 'source-missing' as const;
            if (found.epoch !== source.epoch) return 'source-epoch' as const;
            if (found.position === source.position) continue;
            if (source.partition !== 0 || found.position < source.position || !initial.emptyActivation)
              return 'source-position' as const;
            advancedGlobalRelease = initial.emptyActivation;
          }
          if (advancedGlobalRelease && !(await ports.emptySummaryCurrent?.(client, batches[0]!, advancedGlobalRelease)))
            return 'source-position' as const;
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

function displaySummary(
  release: Release,
  row: Pick<Row, 'id' | 'type' | 'labels'>,
  languages: readonly string[],
  original: string | null,
): DisplaySummary {
  const types = [...new Set([row.type, ...(release.types[row.type]?.bases ?? [])])];
  return {
    id: row.id,
    type: row.type,
    types,
    label: chooseLabel(row.labels, languages, original),
    creativeWork: types.includes('schema:CreativeWork'),
    cover: null,
  };
}

async function readSummaryBatch(
  ports: SubjectReadingPorts,
  deps: SummaryDependencies | SummaryReaderDependencies,
  ids: readonly string[],
  languages: readonly string[],
  observe?: ObserveSummaries,
  labelLanguages?: readonly string[],
  displayFallback = false,
  publicationDateFor?: ReadonlySet<string>,
  termWitness?: TermSummaryWitness,
): Promise<Map<string, DisplaySummary | null>> {
  if (!(deps.routeKey instanceof Uint8Array) || deps.routeKey.byteLength < 32)
    throw new TypeError('Subject summaries require the server route key');
  if (deps.deadline !== undefined) requireAccessDeadline(deps.deadline);
  if (ids.length > 256) throw new RangeError('Subject summaries accept at most 256 ids');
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
  if (termWitness?.disclose && !owned && 'release' in deps) {
    const allowed = await termWitness.disclose(termWitness);
    if (allowed === 'changed') termWitness = undefined;
    else if (allowed !== undefined) {
      if (allowed) results.set(termWitness.id, displaySummary(deps.release, termWitness, languages, null));
      return results;
    }
  }
  // An already-owned snapshot can use previously prepared checks, but must never
  // acquire preparation evidence through another same-pool checkout.
  if (owned && prepare) throw new AccessUnavailableError('contention');
  let plan: Map<string, string> | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    requireAccessDeadline(deadline);
    const planned = [...new Set(plan?.values() ?? [])].filter((id) => !results.has(id));
    const ready = prepare ? await prepare([[...results.keys()], planned]) : authorize;
    try {
      return await withReadTransaction(
        deps.pool,
        async (client) => {
          const active = 'access' in deps ? await ports.readActiveRelease(client) : null;
          if ('access' in deps && !active) {
            await partitionReadClient(client, 0);
            // A composed shelf must distinguish failed preparation from an
            // authentic empty/withheld source observation.
            if (observe) throw new AccessUnavailableError('contention');
            return results;
          }
          const release = 'access' in deps ? active!.release : deps.release;
          if (termWitness) {
            const { id, component } = termWitness;
            const { partition } = await partitionReadClientObservation(client, component.partition);
            if (partition.epoch === component.epoch && partition.position === component.position) {
              if (await ready(client, id, ids)) results.set(id, displaySummary(release, termWitness, languages, null));
              return results;
            }
          }
          return projectSummaries(
            ports,
            {
              pool: deps.pool,
              routeKey: deps.routeKey,
              ...(deps.maySeeCover ? { maySeeCover: deps.maySeeCover } : {}),
              client,
              release,
              ...(active?.head === undefined ? {} : { activation: { digest: active.digest, head: active.head } }),
              authorize: ready,
              deadline,
            },
            [...results.keys()],
            languages,
            plan,
            Boolean(prepare),
            'access' in deps,
            observe,
            labelLanguages,
            displayFallback,
            publicationDateFor,
          );
        },
        deadline,
        // Each requested resource drives the same bounded key/range probes. Reuse their plan at every batch size.
        { genericPlans: true },
      );
    } catch (error) {
      if (!(error instanceof SummaryPlanChanged) || owned) throw error;
      plan = error.representatives;
    }
  }
  throw new AccessUnavailableError('contention');
}

/** Keep composed presentation reads to a fixed set of exact language keys.
 * Include bounded RFC 4647 fallbacks and English; the owner adds the source
 * language separately, so a reader never materializes every label language.
 */
function boundedLabelLanguages(languages: readonly string[]): string[] {
  const selected = new Set<string>(['en']);
  for (const language of languages.slice(0, 16)) {
    const parts = language.toLowerCase().split('-');
    while (parts.length && selected.size < 64) {
      selected.add(parts.join('-'));
      parts.pop();
      if (parts.at(-1)?.length === 1) parts.pop();
    }
  }
  return [...selected].slice(0, 64);
}

async function projectSummaries(
  ports: SubjectReadingPorts,
  storage: SummaryDependencies & { deadline: number; activation?: SummaryActivation },
  ids: readonly string[],
  languages: readonly string[],
  expectedPlan: Map<string, string> | undefined,
  needsPreparation: boolean,
  releaseHome: boolean,
  observe?: ObserveSummaries,
  labelLanguages?: readonly string[],
  displayFallback = false,
  publicationDateFor?: ReadonlySet<string>,
): Promise<Map<string, DisplaySummary | null>> {
  const deps = storage;
  const results = new Map<string, DisplaySummary | null>(ids.map((id) => [id, null]));
  const partitions = new Set<number>(releaseHome ? [0] : []);
  const dateProperty = deps.release.properties[PUBLICATION_DATE];
  let sawVisibleSubject = false;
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
  async function read(batch: readonly string[]): Promise<Map<string, Row>> {
    const subjects = [];
    for (const id of new Set(batch)) {
      const route = routeOf(id);
      if (route === null) continue;
      const partition_no = partitionOf(route);
      partitions.add(partition_no);
      subjects.push({ route, partition_no, id });
    }
    const rows = new Map<string, Row>();
    if (!subjects.length) return rows;
    const transport = preparedStatementClient(
      deps.client,
      readSummaries['~standard'].query.text,
      'semantic_summary_v2',
    );
    const found = (await readSummaries.run(transport, {
      context_id: GLOBAL_SUBJECT_CONTEXT,
      subjects: subjects.map((key) => ({
        ...key,
        image: slotId(key.id, 'schema:image'),
        original: slotId(key.id, 'schema:inLanguage'),
        publication_date: dateTypes.length && publicationDateFor?.has(key.id) ? slotId(key.id, PUBLICATION_DATE) : null,
      })),
      bounded_labels: labelLanguages !== undefined,
      label_languages: [...(labelLanguages ?? [])],
      display_fallback: displayFallback,
      publication_date_types: dateTypes,
    })) as Row[];
    if (found.length) sawVisibleSubject = true;
    const byId = new Map(found.map((row) => [row.id, row]));
    for (const { id } of subjects) {
      const row = byId.get(id);
      if (row && (await deps.authorize(deps.client, id, batch))) rows.set(id, row);
    }
    return rows;
  }
  const subjects = await read([...results.keys()]);
  const covers = new Map<string, string>();
  const representatives = new Map<string, string>();
  for (const row of subjects.values()) {
    const summary = displaySummary(deps.release, row, languages, row.original);
    const { label, creativeWork } = summary;
    results.set(row.id, summary);
    const own = image(row);
    if (own) {
      covers.set(row.id, own);
      continue;
    }
    if (!creativeWork) continue;
    const editions = row.choices
      .filter((choice) => choice.property === 'rezics:representativeEdition')
      .map((choice) => choice.statement);
    const language = (statement: StoredStatement) =>
      statement.qualifiers?.find((part) => part.property === 'schema:inLanguage');
    const selected =
      editions.find((statement) => {
        const qualifier = language(statement);
        return label !== null && qualifier?.value.type === 'value' && qualifier.value.content === label.language;
      }) ??
      editions.find((statement) => !language(statement)) ??
      editions[0];
    if (selected) {
      const edition = content(selected);
      if (edition) representatives.set(row.id, edition);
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
  const dated = [...subjects.values()].flatMap((row) => {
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
  const mediaIds = [
    ...new Set(
      [...covers].filter(([subject, media]) => deps.maySeeCover?.(media, subject) !== false).map(([, media]) => media),
    ),
  ];
  for (const partition of new Set(
    mediaIds.flatMap((id) => {
      const route = routeOf(id);
      return route === null ? [] : [partitionOf(route)];
    }),
  ))
    partitions.add(partition);
  const lifecycle = ports;
  const media: ReadonlyMap<string, ContentCoverRef | null> = mediaIds.length
    ? await lifecycle.checkCovers(deps.client, mediaIds)
    : new Map<string, ContentCoverRef | null>();
  // Read each exact selected source tuple once, in independently anchored homes.
  // Media custody and source fences are facts, not permission or disclosure caches.
  const tuples = new Map<string, SubjectFenceTuple>();
  for (const reference of media.values()) {
    if (!reference) continue;
    const { source, external_id, field_group } = reference.source;
    const tuple = {
      route: lifecycle.importedTupleRoute(deps.routeKey, source, external_id),
      source,
      external_id,
      field_group,
    };
    tuples.set(fenceKey(tuple), tuple);
  }
  const homes = new Map<number, SubjectFenceTuple[]>();
  for (const tuple of tuples.values()) {
    const partition = partitionOf(tuple.route);
    const group = homes.get(partition) ?? [];
    group.push(tuple);
    homes.set(partition, group);
  }
  // Verify every addressed home, including empty subject probes, on the same
  // snapshot before returning results. Each fact probe uses its own route and home.
  const anchors = await readSnapshotPartitions(deps.client, [...partitions, ...homes.keys()]);
  const unfenced = new Set<string>();
  const deadline = deps.deadline;
  for (const group of homes.values()) {
    for (let offset = 0; offset < group.length; offset += 100) {
      requireAccessDeadline(deadline);
      const fences = await ports.readCoverFences(deps.client, group.slice(offset, offset + 100));
      requireAccessDeadline(deadline);
      for (const fence of fences) if (!fence.takenDown) unfenced.add(fenceKey(fence));
    }
  }
  requireAccessDeadline(deadline);
  const coverStates = new Map<string, SummaryCoverState>(
    ids.map((id) => [id, subjects.has(id) ? 'absent' : 'concealed']),
  );
  for (const [id, mediaId] of covers) {
    if (deps.maySeeCover?.(mediaId, id) === false) continue;
    const reference = media.get(mediaId);
    const summary = results.get(id);
    if (
      !summary ||
      !reference?.width ||
      !reference.height ||
      !reference.placeholder ||
      !reference.variants ||
      !reference.credit
    )
      continue;
    const { source, external_id, field_group } = reference.source;
    const tuple = {
      route: lifecycle.importedTupleRoute(deps.routeKey, source, external_id),
      source,
      external_id,
      field_group,
    };
    if (!unfenced.has(fenceKey(tuple))) continue;
    summary.cover = {
      media: mediaId,
      width: reference.width,
      height: reference.height,
      placeholder: reference.placeholder,
      variants: reference.variants.map((variant) => ({ ...variant })),
      focalPoint: reference.focalPoint ?? null,
      credit: reference.credit,
    };
    if (results.has(id)) coverStates.set(id, 'available');
  }
  for (const id of ids) if (covers.has(id) && coverStates.get(id) !== 'available') coverStates.set(id, 'concealed');
  if (observe) {
    await observe(
      [...anchors.values()].map((home) => ({
        partition: home.partitionNo,
        epoch: home.epoch,
        position: home.position,
      })),
      [[...results.keys()], [...new Set(representatives.values())].filter((id) => !subjects.has(id))],
      new Set([...subjects.keys(), ...editions.keys()]),
      coverStates,
      deps.client,
      representatives.size === 0 && covers.size === 0,
      // Access may withhold a physically visible Subject. That omission needs its full native guard.
      !sawVisibleSubject &&
      ids.length > 0 &&
      ids.every((id) => {
        const route = routeOf(id);
        return route !== null && partitionOf(route) !== 0;
      })
        ? deps.activation
        : undefined,
    );
  }
  return results;
}

// Native Subject projection and related identity reads moved behind the supplied-port application.
export type SubjectReadRow = {
  has_global_properties: boolean | null;
  has_relation_links: boolean | null;
  has_private_links: boolean;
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

/** Exact immutable revision locators for the final terms and selected statements only. */
async function supportedFacts(
  client: PoolClient,
  routeKey: Uint8Array | undefined,
  subject: string,
  facts: FactRow[],
  nativeRevisions?: ReadonlySet<number>,
): Promise<SupportedFact[]> {
  const revisions = [
    ...new Set(
      facts.flatMap(({ fact_revision }) =>
        fact_revision != null && !nativeRevisions?.has(fact_revision) ? [fact_revision] : [],
      ),
    ),
  ];
  const sources = new Map<number, CandidateSource | null>();
  if (revisions.length) {
    const rows = listed(
      (await readHiddenStatement.run(client, { route: routeOf(subject)!, subject_id: subject, revisions })) as
        | { revision: number; source: CandidateSource | null }[]
        | { revision: number; source: CandidateSource | null }
        | null,
    );
    for (const row of rows) sources.set(row.revision, row.source);
  }
  for (const revision of nativeRevisions ?? []) sources.set(revision, null);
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

/** Foreign item snaks need current original and terminal disclosure as well as the holder's permission. */
async function disclosedTargets(
  pool: Pool,
  release: Release,
  supported: SupportedFact[],
  authorize: SummaryDependencies['authorize'] | undefined,
  prepareSummaryBatch: (() => Promise<SubjectSummaryBatchAuthorizer>) | undefined,
  deadline: number,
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
  const pending = [...new Set(supported.flatMap((row) => targets(row.fact)))];
  // The Subject transport already accepts at most 256 related identities. Enforce
  // that boundary before preparing Access evidence at any of their homes.
  if (pending.length > BATCH_LIMIT) throw new TypeError('A related read accepts at most 256 ids');
  if (!pending.length) return supported;
  if (prepareSummaryBatch) {
    const decide = await prepareSummaryBatch();
    return withReadTransaction(
      pool,
      async (client) => {
        const states = await readRelatedVisibility(client, pending);
        const visible = pending.filter((id) => states.get(id)?.visibility === 'visible');
        const redirectIds = [
          ...new Set(
            visible.flatMap((id) => {
              const target = states.get(id)?.redirect;
              return target ? [target] : [];
            }),
          ),
        ];
        const redirectStates = redirectIds.length ? await readRelatedVisibility(client, redirectIds) : new Map();
        const authorized = [
          ...new Set([
            ...visible,
            ...redirectIds.filter((id) => routeOf(id) !== null && redirectStates.get(id)?.visibility === 'visible'),
          ]),
        ];
        const decisions = authorized.length ? await decide(client, authorized) : new Map<string, boolean>();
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
        return supported.filter((row) => targets(row.fact).every((id) => allowed.get(id) === true));
      },
      deadline,
    );
  }
  // No owner is checked out while Access prepares evidence, including on a max-one pool.
  const client = { query: pool.query.bind(pool) };
  const allowed = new Map<string, boolean>();
  const visiting = new Set<string>();
  const check = async (id: string): Promise<boolean> => {
    if (allowed.has(id)) return allowed.get(id)!;
    if (visiting.has(id)) return false;
    visiting.add(id);
    const state = (await readRelatedVisibility(client, [id])).get(id);
    const visible =
      state?.visibility === 'visible' &&
      (!authorize || (await authorize(client, id, [id]))) &&
      (!state.redirect || (await check(state.redirect)));
    visiting.delete(id);
    allowed.set(id, !!visible);
    return !!visible;
  };
  for (const id of pending) await check(id);
  return supported.filter((row) => targets(row.fact).every((id) => allowed.get(id)));
}

async function readSubjectNative(
  ports: SubjectReadingPorts,
  readSummaries: SubjectSummaryReader<SummaryReadOptions & { termWitness?: TermSummaryWitness }>,
  pool: Pool,
  id: string,
  authorize: (client: PoolClient) => Promise<boolean>,
  context = GLOBAL_SUBJECT_CONTEXT,
  routeKey: Uint8Array,
  summaries: SubjectReadOptions = {},
): Promise<SubjectReadResult | null> {
  const route = routeOf(id);
  if (route === null) return null;
  const contextRecord = context === GLOBAL_SUBJECT_CONTEXT ? null : await ports.readContextSnapshot(pool, context);
  if (context !== GLOBAL_SUBJECT_CONTEXT && !contextRecord) return null;
  const defaults = contextRecord?.defaults ?? {};
  const deadline = summaries.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const readSnapshot = async (subjectId: string, terminal?: string) => {
    const route = routeOf(subjectId)!;
    if (
      summaries.termSnapshot &&
      !terminal &&
      !summaries.reviewIdentity &&
      context === GLOBAL_SUBJECT_CONTEXT &&
      !currentReadSnapshot(pool)
    ) {
      const observed = await summaries.termSnapshot(subjectId, summaries.seen ?? []);
      if (observed) {
        const { rows, release, component } = observed;
        return {
          rows,
          release,
          component,
          active: { release, digest: rows[0]!.release },
          layerDigest: rows[0]!.release,
          supported: currentTerms(asFacts(rows)).map((fact) => ({ fact, source: null })),
          reviewedIdentity: null,
          reuseLabels: true,
          members: [],
          resolution: {},
          relationCounts: {},
        };
      }
    }
    const readOriginal = async () => {
      const prepare = () =>
        summaries.prepareAuthorize
          ? summaries.prepareAuthorize(subjectId)
          : summaries.prepareAuthorization
            ? summaries.prepareAuthorization()
            : Promise.resolve(authorize);
      if (!summaries.readAs) await refreshStatementReaderAuthorization();
      const initialAuthorize = await prepare();
      const preflight = await withReadTransaction(
        pool,
        async (client) => {
          const identity = await readAuthorizedSubjectIdentity(pool, client, route, subjectId, initialAuthorize);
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
          let reason: SubjectLinkWaitReason = 'checkpoint-deadline';
          let covered: boolean;
          try {
            covered = await withReadTransaction(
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
                ),
              waitUntil,
            );
          } catch (error) {
            if (!(error instanceof AccessUnavailableError && error.reason === 'deadline')) throw error;
            requireAccessDeadline(deadline);
            throw new SubjectProjectionPreparingError(terminal ? 'merged-member' : 'subject', 'initial', reason);
          }
          // Identity, permission, coverage and body all belong to this one native snapshot.
          if (covered) {
            const snapshot = await readCurrentOn(
              client,
              initialAuthorize,
              identity.revision,
              securityRevision,
              component,
            );
            if (!snapshot?.freshnessRetry) return { covered: true as const, snapshot };
          }
          return { covered: false as const, component, revision: identity.revision, securityRevision, waitUntil };
        },
        deadline,
      );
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
        coveredComponent?: SubjectComponent,
      ) {
        const partition = coveredComponent ? undefined : await readPartition(client, partitionOf(route));
        const component =
          coveredComponent ??
          (partition && { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position });
        if (!component) return null;
        const rows = listed(
          (await readSubjectStatement.run(
            preparedStatementClient(client, readSubjectStatement['~standard'].query.text, 'semantic_subject_detail_v3'),
            {
              route,
              subject_id: subjectId,
              probe_global_properties: context === GLOBAL_SUBJECT_CONTEXT,
            },
          )) as SubjectReadRow[] | SubjectReadRow | null,
        );
        if (!rows.length) {
          return null;
        }
        const allowed = coveredComponent !== undefined || (await check(client));
        if (!allowed) return null;
        if (rows[0]!.redirect && rows[0]!.redirect !== terminal)
          throw new SubjectRedirectError(subjectId, rows[0]!.redirect);
        const securityRevision = BigInt(rows[0]!.security_revision);
        if (rows[0]!.revision !== expectedRevision || securityRevision !== expectedSecurityRevision)
          return {
            freshnessRetry: true as const,
            component,
            revision: rows[0]!.revision,
            securityRevision,
          };
        // The primary page needs the current display release. Its native activation also proves that digest exists.
        const active = terminal ? null : await ports.readActiveRelease(client);
        const stored =
          active?.digest === rows[0]!.release ? active.release : await ports.readRelease(client, rows[0]!.release);
        if (!stored) throw new Error('Subject revision release is missing');
        // The Context's own relation types show with the subject's release; reads never register the digest.
        const layer = await ports.layerRelease(client, { digest: rows[0]!.release, release: stored }, context);
        const release = layer.release;
        let statementFacts: FactRow[] = [];
        const resolution: Record<string, 'unresolved' | 'suppressed'> = {};
        const relationCounts: Record<string, number> = {};
        const properties = release.types[rows[0]!.type]!.properties;
        // The same detail snapshot witnesses every private outgoing link. A signed reader
        // only needs the per-property audience lookup while at least one such row exists.
        const privateLinksPossible = rows[0]!.has_private_links && readsPrivateStatements();
        if (properties.length > 0 && (rows[0]!.has_global_properties !== false || privateLinksPossible)) {
          const relations = properties.filter((property) => isRelationProperty(release, property));
          const scalarViews = await propertySlotViews(
            client,
            subjectId,
            properties.filter((property) => !isRelationProperty(release, property)),
            context,
            defaults,
          );
          const globalRows =
            relations.length && rows[0]!.has_relation_links !== false
              ? await globalLinkPreviews.run(client, {
                  route,
                  subject_id: subjectId,
                  properties: relations,
                  page_limit: context === GLOBAL_SUBJECT_CONTEXT ? 13 : 12,
                })
              : [];
          const globalPages = Map.groupBy(globalRows, (entry) => entry.property);
          for (const property of properties) {
            const view = scalarViews.get(property);
            if (view) {
              statementFacts.push(...view.facts);
              if (view.resolution) resolution[property] = view.resolution;
              continue;
            }
            const globalPreview = globalPages.get(property) ?? [];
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
                    page_limit: 13,
                  })) as {
                    slot: string;
                    statement: string;
                    target: string | null;
                    external: string | null;
                    value: 'value' | 'somevalue' | 'novalue';
                    order_key: string;
                  }[]);
            // Resolution describes omitted Global slots too. Keep that diagnostic at
            // the same bounded Global preview it used before Context projection rows.
            if (context !== GLOBAL_SUBJECT_CONTEXT) {
              for (const entry of globalPreview) {
                const view = await slotView(client, subjectId, property, context, defaults, entry.slot);
                if (view.resolution) resolution[property] = view.resolution;
              }
            }
            const privateEntries = privateLinksPossible
              ? (await privateLinks(client, { subject: subjectId, property, limit: 13 })).entries
              : [];
            const privatePreview = privateEntries.map((row) => ({
              slot: row.slot_id,
              statement: row.candidate_id,
              target: row.target_id,
              external: null,
              value: 'value' as const,
              order_key: row.order_key,
            }));
            const combined = [...preview, ...privatePreview].sort((a, b) =>
              a.order_key < b.order_key
                ? -1
                : a.order_key > b.order_key
                  ? 1
                  : (a.target ?? NIL_UUID) < (b.target ?? NIL_UUID)
                    ? -1
                    : (a.target ?? NIL_UUID) > (b.target ?? NIL_UUID)
                      ? 1
                      : a.statement.localeCompare(b.statement),
            );
            const selected = combined.slice(0, 12);
            const filterProperties = release.properties[property]?.relation?.filter;
            const current = await currentRelationFacts(
              client,
              routeKey,
              selected.map((entry) => ({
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
              })),
            );
            for (const entry of selected) {
              const fact = current.get(
                currentRelationKey({ subject: subjectId, property, candidate: entry.statement }),
              );
              if (fact) statementFacts.push(fact);
              else {
                const view = await slotView(client, subjectId, property, context, defaults, entry.slot);
                if (view.resolution) resolution[property] = view.resolution;
              }
            }
          }
        }
        if (!allowed) return null;
        return {
          freshnessRetry: false as const,
          active,
          reviewedIdentity:
            summaries.reviewIdentity && subjectId === id && !terminal
              ? await observeReviewedPersonIdentity(client, subjectId, summaries.reviewIdentity, routeKey, release)
              : null,
          rows,
          // Without statements, merged originals or imported provenance, the displayed native labels
          // are also the complete summary inputs. The later summary must still authorize this Subject.
          reuseLabels:
            !terminal &&
            context === GLOBAL_SUBJECT_CONTEXT &&
            !privateLinksPossible &&
            rows[0]!.has_global_properties === false &&
            !rows[0]!.has_members &&
            rows.every((row) => row.slot_id === null || row.native_revision === true),
          supported: await supportedFacts(
            client,
            routeKey,
            subjectId,
            [...currentTerms(asFacts(rows)), ...statementFacts],
            new Set(
              rows.flatMap((row) => (row.native_revision && row.fact_revision !== null ? [row.fact_revision] : [])),
            ),
          ),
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
  const { rows, component, release, layerDigest, resolution, relationCounts, active } = snapshot;
  const supported = await disclosedTargets(
    pool,
    release,
    snapshot.supported,
    summaries.authorize,
    summaries.prepareSummaryBatch,
    deadline,
  );
  // Membership is current identity state, never revision/candidate history. Each admitted original
  // contributes only live displayed terms and selected slots, with fresh original Access and fences.
  const termKeys = new Map<string, unknown>();
  const mergedStatements = snapshot.members.length
    ? { keys: new Set<string>(), counts: new Map<FactRow['property'], number>() }
    : undefined;
  const displayed: FactRow[] = [];
  const proof: SupportedFact[] = [];
  const key = (fact: FactRow) => {
    if (fact.kind !== 'statement')
      return JSON.stringify([fact.kind, fact.language, fact.kind === 'alias' ? fact.body : null]);
    const body = fact.body as Record<string, unknown>;
    return JSON.stringify([fact.property, body.value, body.qualifiers, body.references]);
  };
  const add = (entries: SupportedFact[], original = false) => {
    for (const entry of entries) {
      const fact = entry.fact;
      if (fact.kind !== 'statement') {
        const identity = key(fact);
        if (termKeys.has(identity) && termKeys.get(identity) !== fact.body) continue;
        if (!termKeys.has(identity)) {
          termKeys.set(identity, fact.body);
          displayed.push(fact);
        }
      } else if (!mergedStatements) {
        displayed.push(fact);
      } else {
        const identity = key(fact);
        if (!original || !mergedStatements.keys.has(identity)) {
          const count = mergedStatements.counts.get(fact.property) ?? 0;
          if (original && count >= (isRelationProperty(release, fact.property!) ? 12 : 32)) continue;
          mergedStatements.keys.add(identity);
          mergedStatements.counts.set(fact.property, count + 1);
          displayed.push(fact);
        }
      }
      proof.push(entry);
    }
  };
  add(supported);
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
  if (routeKey)
    subject.sourceRecords = await readSourceRecords(
      pool,
      routeKey,
      proof.flatMap((row) =>
        row.source && 'source' in row.source && typeof row.source.source === 'string' ? [row.source] : [],
      ),
    );
  const summary = active
    ? ((
        await readSummaries(
          {
            client: { query: pool.query.bind(pool) },
            pool,
            routeKey,
            deadline,
            release: active.release,
            authorize:
              summaries.authorize ??
              (async (connection, subject) => subject === id && authorize(connection as PoolClient)),
          },
          [id],
          {
            languages: summaries.languages ?? [],
            ...(snapshot.reuseLabels
              ? {
                  termWitness: {
                    id,
                    component,
                    type: subject.type,
                    labels: subject.labels,
                    revision: rows[0]!.revision,
                    securityRevision: rows[0]!.security_revision,
                    ...(summaries.termDisclosure ? { disclose: summaries.termDisclosure } : {}),
                  },
                }
              : {}),
          },
        )
      ).get(id) ?? null)
    : null;
  // The display projection is independent of the fenced statement view. Recheck
  // its selected media's exact source home before disclosing the cover metadata.
  if (summary?.cover && routeKey) {
    const lifecycle = ports;
    const media = await lifecycle.checkCover({ query: pool.query.bind(pool) }, summary.cover.media);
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
  summaries.onRelease?.(release);
  return {
    ...(selectedSynopsis ? { selectedSynopsis } : {}),
    ...(summaries.reviewIdentity ? { reviewedIdentity: snapshot.reviewedIdentity } : {}),
    account: rows[0]!.account === null ? null : { id: rows[0]!.account },
    summary,
    subject,
    component,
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
  readSubjectSummaryObservation: (
    deps: SummaryReaderDependencies,
    ids: readonly string[],
    options?: SummaryObservationOptions,
  ) => Promise<SubjectSummaryObservation>;
  readSubjectCorrectionActions(input: SubjectCorrectionActionsInput): Promise<SubjectCorrectionActions>;
  readRelated(db: Pool | PoolClient, ids: readonly string[]): ReturnType<typeof readRelatedNative>;
  loadRelated(client: object, ids: readonly string[]): ReturnType<typeof loadRelated>;
  readPage(input: SubjectReadingPageRequest): Promise<SubjectReadingPageResult>;
}>;

/** Build one read application from explicit Semantic and current Content capabilities. */
export function createSubjectReadingApplication(ports: SubjectReadingPorts): SubjectReadingApplication {
  let application: SubjectReadingApplication;
  application = Object.freeze({
    readSubject: (pool, id, authorize, context, routeKey, options = {}) =>
      readSubjectNative(
        ports,
        (deps, ids, summaryOptions) => application.readSubjectSummaries(deps, ids, summaryOptions),
        pool,
        id,
        authorize,
        context,
        routeKey,
        options,
      ),
    readSubjectSummaries: (deps, ids, options = {}) => readSubjectSummaries(ports, deps, ids, options),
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
  const { runtime } = input;
  const { pool, routeKey, actor, access, deadline } = runtime;
  let observedRelease: Release | undefined;
  const authorizeSummary = summaryAuthorization(async (id, batch) => {
    if (routeOf(id) === null) return async () => false;
    return input.authorization.prepareSummary(id, batch);
  }, input.authorization.prepareSummaryBatch);
  const synopsisAnchors: SubjectComponent[] = [];
  const result = await input
    .runNative((yieldAdmission) =>
      application.readSubject(pool, input.subject, async () => false, input.context, routeKey, {
        languages: input.languages,
        ...(input.reviewIdentity ? { reviewIdentity: input.reviewIdentity } : {}),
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
        onRelease: (release) => {
          observedRelease = release;
        },
        ...(!runtime.work && input.authorization.termSnapshot
          ? { termSnapshot: input.authorization.termSnapshot }
          : {}),
        ...(!runtime.work && input.authorization.termDisclosure
          ? { termDisclosure: input.authorization.termDisclosure }
          : {}),
        seen: input.seen,
        ...(input.observeMissingCheckpoint ? { observeMissingCheckpoint: true } : {}),
        ...(yieldAdmission ? { yieldAdmission } : {}),
        deadline,
        prepareSummaryBatch: input.authorization.prepareSummaryBatch,
        // Permission preparation has its own admission stage. Release the reader's permit
        // while it runs, then reacquire before opening the next subject snapshot.
        prepareAuthorize: yieldAdmission
          ? (id) => yieldAdmission(() => input.authorization.prepareDetail(id))
          : input.authorization.prepareDetail,
        readAs: input.readAs,
      }),
    )
    .catch((error: unknown) => {
      if (error instanceof SubjectRedirectError) return { redirect: error } as const;
      throw error;
    });
  if (result && 'redirect' in result) return { kind: 'redirect', from: result.redirect.from, to: result.redirect.to };
  if (!result) return { kind: 'not-found' };

  const release = observedRelease ?? (await ports.readRelease(pool, result.subject.release));
  if (!release) throw new Error('Subject revision release is missing');
  const { propertyIds, subjectIds } = relatedIds(result.subject);
  const related: SubjectReadingPageAnswer['related'] = {};
  for (const property of propertyIds) {
    const definition = release.properties[property];
    if (definition) related[property] = { labels: definition.labels };
  }
  const relatedList = [...subjectIds];
  if (relatedList.length > 256) throw new TypeError('A related read accepts at most 256 ids');
  const readableIds = relatedList.filter((id) => routeOf(id) !== null);
  let references: Awaited<ReturnType<typeof readRelatedNative>> = {};
  if (readableIds.length) {
    const decideRelated = await input.authorization.prepareSummaryBatch();
    references = await input.runNative(() =>
      withReadTransaction(
        pool,
        async (client) => {
          const decisions = await decideRelated(client, readableIds);
          return application.readRelated(
            client,
            readableIds.filter((id) => decisions.get(id) === true),
          );
        },
        deadline,
      ),
    );
  }
  const referencedIds = Object.entries(references).map(([id, value]) => value.redirect ?? id);
  const active = input.includeViewerActions || referencedIds.length ? await ports.readActiveRelease(pool) : null;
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
    active && referencedIds.length
      ? await application.readSubjectSummaries(
          {
            client: { query: pool.query.bind(pool) },
            pool,
            routeKey,
            deadline,
            release: active.release,
            authorize: authorizeSummary,
          },
          referencedIds,
          { languages: input.languages },
        )
      : new Map<string, SubjectSummary | null>();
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
  const answer: SubjectReadingPageAnswer = {
    subject: result.subject,
    ...(result.selectedSynopsis ? { selectedSynopsis: result.selectedSynopsis } : {}),
    ...(input.reviewIdentity ? { reviewedIdentity: result.reviewedIdentity ?? null } : {}),
    account: result.account,
    summary: result.summary,
    related,
    ...(documentRead ? { documents: documentRead.documents } : {}),
    ...(currentViewerActions ? { viewerActions: currentViewerActions } : {}),
  };
  return {
    kind: 'answer',
    answer,
    revision: result.subject.revision,
    anchors,
    private: Boolean(input.includeViewerActions || documentRead || input.reviewIdentity || input.selectedSynopsis),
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
