import {
  confirmPublishedFactProofs,
  publicationFingerprint,
  publishedFactHomeMatches,
  type PublishedFactProof,
} from './book-list-fact-proof.ts';
import { readScalarBookClose, selectedAccounts, type ListAccount as Account } from './book-list-scalar-close.ts';
import { readUnaffectingProjectionSuffixes, type ProjectionSuffix } from '../events/log.ts';
import { linksUnaffected } from './link-projection-inputs.ts';
import type { Release } from '@rezics/definitions';
import { BOOK_TAG_LIMIT } from '@rezics/filter';
import type { Source } from '@rezics/definitions/bulk';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { accessRoot } from '../access/derived-access.ts';
import {
  anonymousSubjectRead,
  type AnonymousSubjectDecision,
  type AnonymousSubjectReadObservation,
} from '../access/subject-read-observation.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readFencesInSnapshot, type SourceFence, type SourceFenceTuple } from '../content/source-fences.ts';
import { hasQueryAccounting, withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions } from '../partition/partition.ts';
import { accessCheck, type AccessClient, type ReadDecisions } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type {
  CopyWorkIndexedStatement,
  CopyWorkListFact,
  CopyWorkListNativeClose,
  CopyWorkListOpening,
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkListPresentationResult,
  CopyWorkListPresentationVisit,
  CopyWorkSearchEvidencePort,
  SubjectIntroduction,
} from './copy-work-reader-port.ts';
import {
  bookCountFact,
  createListWorkPlanner,
  prepareListWorkContext,
  listWorkTargets,
  finishListWorkContext,
  subjectIntroduction,
  type WorkTarget,
} from './list-presentation-work-context.ts';
import { activeRelease, verifiedBaseRelease } from './definition-release-read.ts';
import { prepareSubjectReadDecisions, subjectReadEligibility, subjectRevisionEligibility } from './eligibility.ts';
import { fenceKey, sourceTuple } from './fences.ts';
import {
  observeIdentityMappingsForRecheck,
  observeListIdentityMappingGroupsInSnapshot,
  observeListIdentityMappingsInSnapshot,
  readIdentityMappings,
} from './identity-adapters/identity-epoch-read.ts';
import { identitySourceSupportJob } from './identity-source-support-scope.ts';
import {
  makeMappingGuard,
  readGuardedListHomes,
  type ListHome,
  type HomeReader,
  type MappingGuard,
} from './list-presentation-identity.ts';
import { isRelationProperty, relationSlotId, type FactRow } from './item.ts';
import { matchesTarget } from './targets.ts';
import { BOOK_CARD_WINDOW, BOOK_TOPIC_SAMPLE_SIZE, disclosedBookLink } from './book-topics.ts';
import { indexedStatement } from './scope-leaf-selection.ts';
import { effectiveGlobalSlotFactsBatch, readListPagePacket, type ListPageHeads } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';
import { readLabels } from './public-subject-facts.ts';
import { currentReadSnapshot } from './read.ts';
import { currentBookSummaryListOpening } from './book-summary-list-opening.ts';
import readFloors from './public-filter-identity-floors.sql';
import { readOpeningListInput, readGuardedListInput, type ListInputHeader as Header } from './list-input-page.ts';
import openingFloorsSQL from './list-presentation-opening-floors.sql';
import subjectsSQL from './list-presentation-subjects.sql';
import relationsSQL from './list-presentation-relations.sql';
import relationCheckpointHoldersSQL from './list-relation-checkpoint-holders.sql';
import pristineBooksSQL from './list-pristine-books.sql';
import provenanceSQL from './list-presentation-provenance.sql';

type Dependencies = CopyWorkListPresentationDependencies;
type Origin = {
  id: string;
  candidate: string;
  source: Source | null;
  author: string | null;
  principal_kind: string | null;
  consent_account: string | null;
  disclosed: boolean | null;
  retracted: boolean;
};
type ListRelationLocator = {
  id: string;
  property: string;
  slot: string;
  candidate: string;
  order_key: string;
  source_revision: number;
  source_security_revision: string;
};
type ListRelationCheckpoint = { partition_no: number; epoch: number | null; position: string };
type ListRelationCheckpointHolder =
  | (ListRelationCheckpoint & { section: 0 })
  | { section: 1; route: number; id: string; has_present: boolean };
type Selected = { id: string; property: string; fact: FactRow; origin: Origin };
type SlotInput = { property: string; locators: ListRelationLocator[]; slots: (string | undefined)[] };
type SubjectObservation = {
  header: Header;
  slotInputs: SlotInput[];
  selected: Selected[];
  basis: unknown[];
  withheld: string[];
  labels?: Record<string, string>;
};
type PublishedFacts = {
  proofs: ReadonlyMap<string, PublishedFactProof>;
  scalar?: {
    accounts: string[];
    guardMatches(): boolean;
    accept(states: Map<string, Account>): void;
  };
  onConfirmed(ids: ReadonlySet<string>): void;
};

function unready(): never {
  throw new ProblemError('semantic_not_ready');
}
const identityPageSize = 100;
function* pages<T>(values: T[]) {
  for (let offset = 0; offset < values.length; offset += identityPageSize)
    yield values.slice(offset, offset + identityPageSize);
}
function routedIds(ids: readonly string[]) {
  return [...new Set(ids)].filter((id) => routeOf(id) !== null);
}
const json = (value: unknown) =>
  JSON.stringify(value, (_key, entry) => (typeof entry === 'bigint' ? entry.toString() : entry));
const equal = (a: unknown, b: unknown) => json(a) === json(b);
const entries = <T>(map: Map<string, T>) => [...map].sort(([a], [b]) => a.localeCompare(b));

const readOptions = {
  deadlineError: () => new AccessUnavailableError('deadline'),
  mapError(error: unknown) {
    try {
      throwAccessUnavailable(error);
    } catch (mapped) {
      return mapped;
    }
    return error;
  },
  // The primitive exempts settled server errors; other native failures leave reuse uncertain.
  isUncertainSettledQueryError: () => true,
};

function withListPresentationRead<T>(deadline: number, read: () => Promise<T>): Promise<T> {
  return withRequestDeadline(deadline, () =>
    withPublicStatementReader(async () => {
      requireAccessDeadline(deadline);
      try {
        const value = await read();
        requireAccessDeadline(deadline);
        return value;
      } catch (error) {
        throwAccessUnavailable(error);
        throw error;
      }
    }),
  );
}

/** Bind all covered logical homes on one physical snapshot, released before any foreign preparation. */
async function snapshot<T>(
  deps: Dependencies,
  homes: number[],
  work: (
    client: AccessClient,
    partitions: ReadonlyMap<number, ListHome>,
    decide?: AnonymousSubjectDecision,
  ) => Promise<T>,
  readHomes: HomeReader = readPartitions,
  existing?: AccessClient,
  readInputs?: (
    client: AccessClient,
    close: (rows: readonly ListHome[], decide?: AnonymousSubjectDecision) => Promise<T>,
  ) => Promise<T>,
) {
  const observe = async (client: AccessClient) => {
    const close = async (rows: readonly ListHome[], decide?: AnonymousSubjectDecision) => {
      const partitions = new Map(rows.map((row) => [row.partitionNo, row]));
      if (homes.some((home) => partitions.get(home)?.writeState !== 'active')) unready();
      const value = await work(client, partitions, decide);
      requireAccessDeadline(deps.deadline);
      return value;
    };
    return readInputs ? readInputs(client, close) : close(await readHomes(client, homes));
  };
  return existing ? observe(existing) : withBoundedReadOnlyTransaction(deps.pool, deps.deadline, observe, readOptions);
}

async function readListReleasePointer(client: AccessClient) {
  const {
    rows: [pointer],
  } = await client.query<{ digest: string | null; head: number | null }>({
    name: 'semantic_list_active_home_release_v1',
    text: `SELECT a.digest, a.head FROM core.partition p
       LEFT JOIN LATERAL (SELECT digest, head FROM semantic.definition_activation
         WHERE route=0 ORDER BY head DESC LIMIT 1) a ON true
       WHERE p.partition_no=0 AND p.write_state='active'`,
  });
  if (!pointer) unready();
  return pointer;
}

async function observeListRelease(deps: Dependencies) {
  if (deps.coLocatedHomes) {
    const pointer = await withBoundedReadConnection(deps.pool, deps.deadline, readListReleasePointer, readOptions);
    if (pointer.digest === null || pointer.head === null) return null;
    const release = verifiedBaseRelease(pointer.digest);
    if (release) return { digest: pointer.digest, head: pointer.head, release };
  }
  // A cold release must prove its body and the active pointer together.
  return snapshot(deps, [0], (client) => activeRelease(client));
}

async function observeListOpening(deps: Dependencies, ids: string[]) {
  const rows = await withBoundedReadConnection(
    deps.pool,
    deps.deadline,
    (client) =>
      nativeSourceQuery(
        client,
        openingFloorsSQL,
        { routes: ids.map((id) => routeOf(id)!), ids },
        {
          name: 'semantic_list_opening_release_floors_v1',
        },
      ),
    readOptions,
  );
  const pointer = rows[0];
  if (!pointer || pointer.digest === null || pointer.head === null) unready();
  const release = verifiedBaseRelease(pointer.digest);
  // On a cold body the authoritative pointer may change while the body is read.
  if (!release) return { active: await snapshot(deps, [0], (client) => activeRelease(client)) };
  const floors = new Map<string, string>();
  for (const { id, revision } of rows) {
    if (id !== null && revision !== null) floors.set(id, revision);
  }
  return { active: { digest: pointer.digest, head: pointer.head, release }, floors };
}

type PreparedListSubjectAccess = Readonly<{ decisions: ReadDecisions; floors: ReadonlyMap<string, string> }>;
type NativeListClose = PreparedListSubjectAccess & Readonly<{ client: AccessClient }>;

async function prepareListSubjectAccess(
  deps: Dependencies,
  ids: string[],
  floors?: ReadonlyMap<string, string>,
  prepared: Promise<ReadDecisions> = prepareSubjectReadDecisions(deps),
): Promise<PreparedListSubjectAccess> {
  const decisions = await prepared;
  const captured =
    floors ??
    (await withBoundedReadConnection(
      deps.pool,
      deps.deadline,
      async (client) => {
        const rows = await nativeSourceQuery(client, readFloors, { routes: ids.map((id) => routeOf(id)!), ids });
        return new Map(rows.filter((row) => row.visible).map((row) => [row.id, row.revision]));
      },
      readOptions,
    ));
  return { decisions, floors: captured };
}

/** An exact shelf predicate reserves one of the four fact fields even when absent from the card design. */
function cardFieldsFor(release: Release, type: string, exactGenre?: string) {
  const definition = release.types[type]!;
  const ordinary = definition.listPresentation?.keyFacts ?? [];
  if (exactGenre === undefined) return ordinary;
  const genre = 'schema:genre';
  if (
    !definition.properties.includes(genre) ||
    !isRelationProperty(release, genre) ||
    release.properties[genre]?.relation?.slotKey !== undefined
  )
    return [];
  return [genre, ...ordinary.filter((key) => key !== genre)].slice(0, 4);
}

async function observeSubjects(
  deps: Dependencies,
  ids: readonly string[],
  release: Release,
  facts: boolean | ReadonlySet<string>,
  options: {
    labels?: boolean | ReadonlySet<string>;
    exactGenre?: string | undefined;
    openingFloors?: ReadonlyMap<string, string> | undefined;
    workPlan?: ReturnType<typeof createListWorkPlanner> | undefined;
    readHomes?: HomeReader;
    readInput?: (
      client: AccessClient,
      homes: number[],
      routes: number[],
      ids: string[],
      databaseDeadline?: string,
    ) => Promise<{
      homes: readonly ListHome[];
      headers: Header[] | undefined;
      observation?: AnonymousSubjectReadObservation;
    }>;
    beforeHeaders?: (client: AccessClient) => Promise<void>;
    afterAdmission?: (
      client: AccessClient,
      admitted: string[],
      partitions: ReadonlyMap<number, ListHome>,
    ) => Promise<void>;
    reuseFacts?: () => ReadonlyMap<string, SubjectObservation | null> | undefined;
    publishedFacts?: PublishedFacts;
    native?: NativeListClose | undefined;
    summaryOpening?: NonNullable<ReturnType<typeof currentBookSummaryListOpening>>;
  } = {},
) {
  const { labels = false, workPlan } = options;
  const needsFacts = (id: string) => (typeof facts === 'boolean' ? facts : facts.has(id));
  const results = new Map<string, SubjectObservation | null>();
  for (const list of pages(routedIds(ids))) {
    const routes = list.map((id) => routeOf(id)!);
    const homes = routes.map(partitionOf);
    const context = { pool: deps.pool, deadline: deps.deadline };
    // A derived point adapter can impose additional resource policy.
    const prepared = options.summaryOpening
      ? undefined
      : (options.native ??
        (deps.access?.prepareReadDecisions && accessRoot(deps.access) === deps.access
          ? await prepareListSubjectAccess(deps, list, options.openingFloors)
          : undefined));
    // Prepare actual Access evidence with no source checkout. Never retain a verdict across reads.
    const checks = new Map<string, Awaited<ReturnType<typeof accessCheck>>>();
    if (!prepared && !options.summaryOpening)
      for (const id of list) {
        const route = routeOf(id)!;
        checks.set(
          id,
          await accessCheck(
            deps.access,
            deps.actor,
            'subject:read',
            {
              route,
              id,
              eligibility: subjectReadEligibility({ route, id }),
            },
            context,
          ),
        );
      }
    let pageHeaders: Header[] | undefined;
    const readInput = options.readInput;
    const native = prepared && options.native && readInput && anonymousSubjectRead(prepared.decisions);
    const observed = await snapshot(
      deps,
      homes,
      async (client, partitions, decide) => {
        if (options.beforeHeaders) await options.beforeHeaders(client);
        const rows =
          pageHeaders ??
          (
            await client.query<Header>({
              name: 'semantic_list_presentation_subjects_v1',
              text: subjectsSQL.sql,
              values: [routes, list],
            })
          ).rows;
        const revisions = new Map(
          rows.filter((row) => row.visibility === 'visible').map((row) => [row.id, row.security]),
        );
        const embedded =
          decide && prepared && revisions.size
            ? decide(
                list,
                new Set(
                  [...revisions].filter(([id, revision]) => prepared.floors.get(id) === revision).map(([id]) => id),
                ),
              )
            : undefined;
        const allowed =
          !embedded && prepared && revisions.size
            ? await prepared.decisions.decide(client, {
                action: 'subject:read',
                resourceType: 'semantic.subject',
                ids: [...revisions.keys()],
                eligibility: subjectRevisionEligibility(prepared.floors, revisions),
              })
            : undefined;
        const found = new Map(rows.map((row) => [row.id, row]));
        const visible = new Map<string, SubjectObservation>();
        for (const id of list) {
          const row = found.get(id);
          if (!row && needsFacts(id)) unready();
          if (row?.visibility !== 'visible') continue;
          const readable = options.summaryOpening
            ? options.summaryOpening.allowed.has(id)
            : embedded
              ? embedded.get(id) === true
              : allowed
                ? allowed[id]?.allowed
                : await checks.get(id)!(client);
          if (!readable) continue;
          if (row.revision === null || row.release === null) unready();
          visible.set(id, { header: row, slotInputs: [], selected: [], basis: [], withheld: [] });
        }
        if (options.afterAdmission) await options.afterAdmission(client, [...visible.keys()], partitions);
        if (labels && visible.size) {
          const forLabels = [...visible.keys()].filter((id) => labels === true || labels.has(id));
          const values = await readLabels(client, forLabels, deps.coLocatedHomes ? partitions : undefined);
          for (const id of forLabels) visible.get(id)!.labels = values.get(id) ?? {};
        }
        if (!facts) return visible;
        const requested = [...visible.values()].flatMap(({ header }) => {
          if (header.redirect || !needsFacts(header.id)) return [];
          const type = release.types[header.type];
          if (!type) unready();
          const properties =
            workPlan?.(header.type).properties ?? cardFieldsFor(release, header.type, options.exactGenre);
          return properties.map((property) => ({
            route: routeOf(header.id)!,
            id: header.id,
            property,
            exactSlot:
              options.exactGenre && property === 'schema:genre'
                ? relationSlotId(header.id, property, options.exactGenre)
                : undefined,
          }));
        });
        const relations = requested.filter(
          ({ property, exactSlot }) => !exactSlot && isRelationProperty(release, property),
        );
        const publishedFacts = options.publishedFacts;
        const currentProofs =
          publishedFacts &&
          new Map(
            [...publishedFacts.proofs].filter(([, proof]) =>
              publishedFactHomeMatches(proof, partitions.get(proof.home)),
            ),
          );
        if (
          embedded &&
          publishedFacts?.scalar?.guardMatches() &&
          currentProofs?.size === list.length &&
          visible.size === list.length
        ) {
          const closed = await readScalarBookClose(
            client,
            currentProofs,
            partitions,
            visible,
            requested,
            relations,
            publishedFacts.scalar.accounts,
          );
          if (closed) {
            publishedFacts.scalar.accept(closed.states);
            publishedFacts.onConfirmed(closed.confirmed);
            return visible;
          }
        }
        let preparedHeads: ListPageHeads | undefined;
        let locators: ListRelationLocator[] = [];
        const workLookahead = 4;
        if (relations.length) {
          const locatorLimit = workPlan?.bookCardDetails
            ? workPlan.bookCardDetails.kind === 'results'
              ? BOOK_TAG_LIMIT
              : 1
            : workPlan
              ? workLookahead
              : 3;
          const relationHomes = [...new Set(relations.map(({ route }) => partitionOf(route)))];
          const holders = new Map(relations.map(({ route, id }) => [id, route]));
          // The published proof reads current locators. Scalar heads are only useful on reconstruction.
          const scalarSlots = requested
            .filter(({ id, property }) => !currentProofs?.has(id) && !isRelationProperty(release, property))
            .map(({ id, property }) => ({ subject: id, property }));
          const packet = await readListPagePacket<ListRelationCheckpointHolder>(
            client,
            relationCheckpointHoldersSQL.sql,
            [relationHomes, 'semantic_links', [...holders.values()], [...holders.keys()]],
            scalarSlots.length ? scalarSlots : undefined,
            relations,
            locatorLimit,
          );
          const byHome = new Map<number, ListRelationCheckpoint>();
          const seen = new Set<string>();
          const absent = new Set<string>();
          for (const row of packet.rows) {
            if (row.section === 0) {
              byHome.set(row.partition_no, row);
              continue;
            }
            // Only one exact false bit may suppress a locator. Missing or ambiguous bits keep stock lookup.
            if (row.section !== 1 || !holders.has(row.id)) continue;
            if (seen.has(row.id)) {
              absent.delete(row.id);
              continue;
            }
            seen.add(row.id);
            if (holders.get(row.id) === row.route && row.has_present === false) absent.add(row.id);
          }
          const covered = relations.filter(({ id }) => !absent.has(id));
          if (!covered.length) preparedHeads = packet.prepared;
          if (covered.length && packet.locators) {
            locators = packet.locators;
          } else if (covered.length) {
            locators = (await client.query<ListRelationLocator>(relationsSQL.sql, [json(covered), locatorLimit])).rows;
          }
          // An empty range needs the same proof as a populated one. Observe each authorized
          // Subject's write position, and verify any uncovered suffix once per home on this snapshot.
          const relationSubjects = new Set(relations.map(({ id }) => id));
          const behind = new Map<number, ProjectionSuffix>();
          const unbased: string[] = [];
          for (const { header } of visible.values()) {
            if (!relationSubjects.has(header.id)) continue;
            const home = partitionOf(routeOf(header.id)!);
            const epoch = partitions.get(home)!.epoch;
            const checkpoint = byHome.get(home);
            if (!checkpoint || checkpoint.epoch !== epoch) unready();
            if (header.source_epoch === null && header.source_position === null) {
              if (header.type !== 'schema:Book' || header.revision !== 1 || !absent.has(header.id)) unready();
              unbased.push(header.id);
              continue;
            }
            if (header.source_epoch !== epoch || header.source_position === null) unready();
            const after = BigInt(checkpoint.position);
            const through = BigInt(header.source_position);
            if (through > (behind.get(home)?.through ?? after))
              behind.set(home, { partition: home, epoch, after, through });
          }
          if (unbased.length) {
            const verified = await nativeSourceQuery(client, pristineBooksSQL, {
              routes: unbased.map((id) => routeOf(id)!),
              ids: unbased,
            });
            const pristine = new Set(verified.map(({ id }) => id));
            if (unbased.some((id) => !pristine.has(id))) unready();
          }
          if (behind.size) preparedHeads = undefined;
          if (behind.size && !(await readUnaffectingProjectionSuffixes(client, [...behind.values()], linksUnaffected)))
            unready();
          for (const locator of locators) {
            const header = visible.get(locator.id)!.header;
            // The projection writes deltas. Once the checkpoint covers the Subject revision,
            // an unchanged link can retain its older revision. Read the current slot below.
            if (
              header.revision === null ||
              locator.source_revision > header.revision ||
              locator.source_security_revision !== header.security
            )
              unready();
          }
        }
        // Four candidate locators per category prove at most three disclosed entries plus lookahead.
        // Generic facts retain their independent three-per-property prefix.
        const locatorsByProperty = Map.groupBy(locators, (row) => `${row.id}/${row.property}`);
        const workCandidates = new Set<string>();
        if (workPlan)
          for (const [id, subjectLocators] of Map.groupBy(locators, (row) => row.id)) {
            const plan = workPlan(visible.get(id)!.header.type).work;
            if (!plan) continue;
            for (const group of ['creators', 'relations'] as const) {
              const rows = subjectLocators.filter((row) => plan[group].includes(row.property));
              for (const row of rows.slice(0, workLookahead)) workCandidates.add(`${id}/${row.candidate}`);
            }
          }
        const groups = requested.map((request) => {
          const observation = visible.get(request.id)!;
          const relation = isRelationProperty(release, request.property);
          const allLocators = locatorsByProperty.get(`${request.id}/${request.property}`) ?? [];
          const type = observation.header.type;
          // A publisher can fall beyond the work context's first four credits. Give each displayed
          // property its own bounded prefix within the same relation batch.
          const plan = workPlan?.(type);
          const cardFields = plan?.workEdition ? plan.bookFacts : release.types[type]!.listPresentation?.keyFacts;
          const generic = cardFields?.includes(request.property);
          // The preview and genre stop on the first raw locator. Search tags use a small independent prefix.
          const genre =
            workPlan?.bookChoices && request.property === 'schema:genre' && plan?.bookFacts?.includes(request.property);
          // Home's author lookahead takes precedence. Tags can use only unoccupied slots in that four-slot budget.
          const feedTags = workPlan?.feedWorks && request.property === 'schema:keywords';
          const authors = feedTags ? (locatorsByProperty.get(`${request.id}/schema:author`)?.length ?? 0) : 0;
          const tagLimit = feedTags
            ? Math.min(BOOK_TAG_LIMIT, Math.max(0, workLookahead - authors))
            : workPlan?.bookCardDetails?.kind === 'results' && !plan?.workEdition
              ? BOOK_TAG_LIMIT
              : 1;
          const chosenLocators =
            workPlan?.bookCardDetails || genre || feedTags
              ? allLocators.slice(0, tagLimit)
              : allLocators.filter(
                  (row, index) => (generic && index < 3) || workCandidates.has(`${request.id}/${row.candidate}`),
                );
          // A requested tag can sort after the prefix. Probe its exact target slot in the same batch.
          let preferred: Map<string, string> | undefined;
          if (
            workPlan?.bookCardDetails?.kind === 'results' &&
            request.property === 'schema:keywords' &&
            release.properties[request.property]?.relation?.slotKey === undefined
          ) {
            preferred = new Map<string, string>();
            for (const target of workPlan.bookCardDetails.preferred)
              preferred.set(relationSlotId(request.id, request.property, target), target);
          }
          const selectedSlots = chosenLocators.map((row) => row.slot);
          const slots = request.exactSlot
            ? [request.exactSlot]
            : relation
              ? [...new Set(preferred ? [...preferred.keys(), ...selectedSlots] : selectedSlots)]
              : [undefined];
          return { request, observation, relation, allLocators, chosenLocators, preferred, slots };
        });
        for (const { request, observation, allLocators, slots } of groups)
          observation.slotInputs.push({ property: request.property, locators: allLocators, slots });
        const selected: Omit<Selected, 'origin'>[] = [];
        const previousFacts = options.reuseFacts?.();
        const holders = [...visible].filter(([, observation]) => observation.slotInputs.length > 0);
        const confirmed = currentProofs?.size
          ? await confirmPublishedFactProofs(
              currentProofs,
              partitions,
              holders,
              async (keys) => (await client.query<Origin>(provenanceSQL.sql, [json(keys)])).rows,
            )
          : undefined;
        if (confirmed?.size) {
          publishedFacts?.onConfirmed(confirmed);
          if (confirmed.size === holders.length) return visible;
        }
        const unresolved = confirmed?.size ? holders.filter(([id]) => !confirmed.has(id)) : holders;
        const reuse =
          previousFacts &&
          unresolved.every(([id, current]) => {
            const previous = previousFacts.get(id);
            return previous && equal(current.header, previous.header) && equal(current.slotInputs, previous.slotInputs);
          });
        if (reuse) {
          // The clock covers slot bodies and public candidate disclosure. Provenance
          // still joins the selected rows to live editorial authors below.
          for (const [id, current] of unresolved) {
            const previous = previousFacts.get(id)!;
            current.basis = previous.basis;
            current.withheld = previous.withheld;
            for (const { property, fact } of previous.selected) selected.push({ id, property, fact });
          }
        } else {
          const unresolvedGroups = confirmed?.size
            ? groups.filter(({ request }) => !confirmed.has(request.id))
            : groups;
          const addresses = unresolvedGroups.flatMap(({ request, slots }) =>
            slots.map((slot) => ({
              subject: request.id,
              property: request.property,
              ...(slot === undefined ? {} : { slot }),
            })),
          );
          const views = addresses.length ? await effectiveGlobalSlotFactsBatch(client, addresses, preparedHeads) : [];
          let index = 0;
          for (const { request, observation, relation, chosenLocators, preferred, slots } of unresolvedGroups) {
            for (const slot of slots) {
              const view = views[index++]!;
              observation.basis.push(view);
              if (workPlan) {
                const basis = view.basis;
                const count = (Array.isArray(basis) ? basis : (basis?.selection ?? [])).filter(
                  (entry) => entry.rank !== 'deprecated',
                ).length;
                if (
                  count >
                    view.facts.filter((fact) =>
                      ['normal', 'preferred'].includes((fact.body as { rank?: string }).rank ?? ''),
                    ).length ||
                  (relation &&
                    chosenLocators
                      .filter((row) => row.slot === slot)
                      .some((row) => !view.facts.some((fact) => fact.statement_id === row.candidate)))
                )
                  observation.withheld.push(request.property);
              }
              const target = request.exactSlot ? options.exactGenre : slot && preferred?.get(slot);
              for (const fact of view.facts) {
                if (target) {
                  if (!disclosedBookLink(fact.body, target)) continue;
                } else if (relation && !chosenLocators.some((row) => row.candidate === fact.statement_id)) continue;
                selected.push({ id: request.id, property: request.property, fact });
              }
            }
          }
        }
        for (let offset = 0; offset < selected.length; offset += 256) {
          const page = selected.slice(offset, offset + 256);
          const origins = (
            await client.query<Origin>(provenanceSQL.sql, [
              json(
                page.map(({ id, fact }) => ({
                  route: routeOf(id)!,
                  id,
                  candidate: fact.statement_id,
                  revision: fact.fact_revision,
                })),
              ),
            ])
          ).rows;
          const byKey = new Map(origins.map((row) => [`${row.id}/${row.candidate}`, row]));
          for (const entry of page) {
            const origin = byKey.get(`${entry.id}/${entry.fact.statement_id}`);
            if (!origin || origin.principal_kind === null) unready();
            visible.get(entry.id)!.selected.push({ ...entry, origin });
          }
        }
        return visible;
      },
      readInput
        ? async (client, needed) => {
            const page = await readInput(client, needed, routes, list);
            pageHeaders = page.headers;
            return page.homes;
          }
        : options.readHomes,
      options.summaryOpening?.client ?? options.native?.client,
      native && readInput
        ? (client, close) =>
            native.read(
              client,
              async (bounded, databaseDeadline) => {
                const { observation, ...row } = await readInput(bounded, homes, routes, list, databaseDeadline);
                return { row, ...(observation && { observation }) };
              },
              async (row, decide) => {
                pageHeaders = row.headers;
                return close(row.homes, decide);
              },
            )
        : undefined,
    );
    for (const id of list) results.set(id, observed.get(id) ?? null);
  }
  return results;
}

async function readSelectionOwners(
  deps: Dependencies,
  ids: readonly string[],
  tuples: readonly SourceFenceTuple[],
  active?: { digest: string; head: number },
  existing?: AccessClient,
) {
  const states = new Map<string, Account>();
  const fences = new Map<string, SourceFence>();
  const uniqueTuples = new Map(tuples.map((tuple) => [fenceKey(tuple), tuple]));
  const accounts = routedIds(ids);
  const sourceTuples = [...uniqueTuples.values()];

  if (
    deps.coLocatedHomes &&
    deps.actor.kind === 'anonymous' &&
    !sourceTuples.length &&
    accounts.length &&
    accounts.length <= 100
  ) {
    const routes = accounts.map((id) => routeOf(id)!);
    const homes = [...new Set([...routes.map(partitionOf), ...(active ? [0] : [])])];
    const read = async (client: AccessClient) =>
      (
        await client.query<{ active_homes: boolean; release_matches: boolean | null; accounts: Account[] }>({
          name: 'semantic_list_account_observation_v1',
          text: `WITH homes AS (
              SELECT count(*)=cardinality($3::integer[]) AS active
              FROM core.partition WHERE partition_no=ANY($3) AND write_state='active'
            ), accounts AS (${selectedAccounts})
            SELECT active AS active_homes,
              CASE WHEN $4::text IS NOT NULL THEN EXISTS (
                SELECT FROM (SELECT digest,head FROM semantic.definition_activation
                  WHERE route=0 ORDER BY head DESC LIMIT 1) latest
                WHERE (latest.digest,latest.head)=($4,$5::bigint)
              ) END AS release_matches,
              CASE WHEN active THEN
                coalesce((SELECT jsonb_agg(accounts ORDER BY id) FROM accounts),'[]'::jsonb)
              ELSE '[]'::jsonb END AS accounts
            FROM homes`,
          values: [routes, accounts, homes, active?.digest ?? null, active?.head ?? null],
        })
      ).rows[0];
    const observation = existing
      ? await read(existing)
      : await withBoundedReadConnection(deps.pool, deps.deadline, read, readOptions);
    if (!observation?.active_homes) unready();
    for (const account of observation.accounts) states.set(account.id, account);
    return { states, fences, releaseMatches: observation.release_matches };
  }

  async function observe(accountPage: string[], tuplePage: SourceFenceTuple[]) {
    const routes = accountPage.map((id) => routeOf(id)!);
    const homes = [...routes, ...tuplePage.map((tuple) => tuple.route)].map(partitionOf);
    await snapshot(deps, homes, async (client) => {
      if (accountPage.length) {
        const result = await client.query<Account>(`${selectedAccounts} ORDER BY a.account_id`, [routes, accountPage]);
        for (const row of result.rows) states.set(row.id, row);
      }
      for (const row of await readFencesInSnapshot(client, tuplePage)) fences.set(fenceKey(row), row);
    });
  }

  if (deps.coLocatedHomes && accounts.length && sourceTuples.length && accounts.length + sourceTuples.length <= 100) {
    await observe(accounts, sourceTuples);
  } else {
    for (const page of pages(sourceTuples)) await observe([], page);
    for (const page of pages(accounts)) await observe(page, []);
  }
  if (fences.size !== uniqueTuples.size) unready();
  return { states, fences, releaseMatches: null };
}

function tupleFor(deps: Dependencies, source: Source | null): SourceFenceTuple | null {
  if (!source || !('field_group' in source)) return null;
  if (source.field_group !== 'facts') unready();
  try {
    return sourceTuple(deps.routeKey, source);
  } catch {
    return unready();
  }
}

/** Keep selected points and dates represented by the shared Search Fact formatter. */
function representable(fact: FactRow, release: Release): CopyWorkIndexedStatement | null {
  const body = fact.body as { rank?: string; value?: { type: string; content?: unknown } };
  if (!['normal', 'preferred'].includes(body.rank ?? '') || body.value?.type !== 'value') return null;
  const property = fact.property!;
  const selected = indexedStatement(
    {
      subject_id: '',
      property,
      rank: body.rank as 'normal' | 'preferred',
      body: fact.body,
      release: fact.fact_release!,
      ordinal: 0,
    },
    release,
  );
  if (!selected) return null;
  const { facet, ...statement } = selected;
  if (facet?.kind === 'quantity-unproven' || facet?.kind === 'time-unproven') return null;
  if (release.properties[property]?.datatype === 'quantity' && facet?.kind !== 'quantity') return null;
  return facet ? { ...statement, facet } : statement;
}

async function summaryListRelease(opening: NonNullable<ReturnType<typeof currentBookSummaryListOpening>>) {
  const { active, catalogueHead, client } = opening;
  if (catalogueHead !== undefined) return { ...active, head: catalogueHead };
  const pointer = await readListReleasePointer(client);
  return pointer.digest === active.digest && pointer.head !== null ? { ...active, head: pointer.head } : null;
}

async function readListOpening(
  deps: Dependencies,
  valid: string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
  summaryOpening?: NonNullable<ReturnType<typeof currentBookSummaryListOpening>>,
) {
  const sharedHeaders = Boolean(deps.access?.prepareReadDecisions && accessRoot(deps.access) === deps.access);
  const nativeSnapshot = Boolean(deps.coLocatedHomes && sharedHeaders);
  const { active, floors } = summaryOpening
    ? { active: await summaryListRelease(summaryOpening), floors: undefined }
    : nativeSnapshot && deps.actor.kind === 'anonymous' && !currentReadSnapshot(deps.pool)
      ? await observeListOpening(deps, valid)
      : { active: await observeListRelease(deps), floors: undefined };
  if (!active) unready();
  if (
    options.bookCardDetails &&
    (options.bookCardDetails.digest !== active.digest || options.bookCardDetails.head !== active.head)
  )
    unready();
  const workPlan =
    options.recommendation || options.workContext || options.bookCounts || options.bookCardDetails
      ? createListWorkPlanner(active.release, active.digest, evidence, options)
      : undefined;
  let observedMapping: Awaited<ReturnType<typeof observeListIdentityMappingsInSnapshot>> | undefined;
  let guard: MappingGuard | undefined;
  let openingLineage: string | null = null;
  const admittedTerminals = new Set<string>();
  // An admitted original can also be a terminal on this same physical snapshot. The
  // genuine released mapping determines which of these rows may supply terminal facts.
  const sources = await observeSubjects(deps, valid, active.release, nativeSnapshot ? admittedTerminals : false, {
    exactGenre: options.exactGenre,
    openingFloors: floors,
    ...(summaryOpening && { summaryOpening }),
    workPlan,
    ...(nativeSnapshot
      ? {
          readInput: async (client, homes, routes, ids) => {
            const page = await readOpeningListInput(client, homes, routes, ids);
            openingLineage = page.lineage;
            return page;
          },
          afterAdmission: async (client, keys, partitions) => {
            observedMapping = await observeListIdentityMappingsInSnapshot(client, keys, (evidence) => {
              guard = makeMappingGuard(evidence, partitions);
            });
            if (observedMapping.mappings.some((value) => value.state !== 'mapped')) guard = undefined;
            const visible = new Set(keys);
            for (const value of observedMapping.mappings) {
              if (value.state === 'pending' || value.state === 'unavailable') unready();
              if (value.state === 'mapped' && visible.has(value.terminal)) admittedTerminals.add(value.terminal);
            }
          },
        }
      : {}),
  });
  return {
    sharedHeaders,
    nativeSnapshot,
    active,
    workPlan,
    observedMapping,
    guard,
    openingLineage,
    admittedTerminals,
    sources,
  };
}

function selectionOwnerKeys(
  deps: Dependencies,
  sources: ReadonlyMap<string, SubjectObservation | null>,
  subjects: ReadonlyMap<string, SubjectObservation | null>,
) {
  const allSelected = [...subjects.values()].flatMap((value) => value?.selected ?? []);
  const sourceTuples = allSelected.flatMap(({ origin }) => {
    const tuple = tupleFor(deps, origin.source);
    return tuple ? [tuple] : [];
  });
  const accountIds = [
    ...new Set([
      ...[...sources.values(), ...subjects.values()].flatMap((value) =>
        value?.header.account ? [value.header.account] : [],
      ),
      ...allSelected.flatMap(({ origin }) =>
        [origin.author, origin.consent_account].filter((id): id is string => id !== null),
      ),
    ]),
  ];
  return { sourceTuples, accountIds };
}

type AccountOpening = {
  ids: readonly string[];
  observation: Awaited<ReturnType<typeof readSelectionOwners>>;
};

async function observeListMappings(deps: Dependencies, ids: readonly string[]) {
  return deps.coLocatedHomes
    ? observeIdentityMappingsForRecheck(deps.pool, ids)
    : { basis: null, mappings: await readIdentityMappings(deps.pool, ids) };
}

type ListMappingObservation = Awaited<ReturnType<typeof observeListMappings>>;

async function observeListRelatedMappings(deps: Dependencies, ids: string[]) {
  const observations: ListMappingObservation[] = [];
  for (const group of pages(ids)) observations.push(await observeListMappings(deps, group));
  return observations;
}

type ListCloseObservation = {
  valid: string[];
  admitted: string[];
  terminals: string[];
  relatedIds: string[];
  itemIds: string[];
  allFinalIds: string[];
  admittedTerminals: Set<string>;
  guard: MappingGuard | undefined;
  openingLineage: string | null;
  sharedHeaders: boolean;
  onePage: boolean;
  originalMapping: ListMappingObservation;
  itemObservations: ListMappingObservation[];
  sources: Map<string, SubjectObservation | null>;
  subjects: Map<string, SubjectObservation | null>;
  related: Map<string, SubjectObservation | null>;
  accountIds: string[];
  authorStates: Map<string, Account>;
  sourceTuples: SourceFenceTuple[];
  fences: Map<string, SourceFence>;
  result: CopyWorkListPresentationResult;
};

function sameListSubjects(
  subjects: Iterable<[string, SubjectObservation | null]>,
  current: ReadonlyMap<string, SubjectObservation | null>,
) {
  for (const [id, expected] of subjects) {
    const observed = current.get(id);
    if (expected && observed?.basis === expected.basis) {
      // The in-request reuse already compared the headers and slot inputs.
      // Provenance remains independent and comes from the closing snapshot.
      if (
        expected.selected.length !== observed.selected.length ||
        expected.selected.some(({ origin }, index) => !equal(origin, observed.selected[index]!.origin))
      )
        return false;
    } else if (!observed || observed.labels === undefined) {
      if (!equal(expected, observed)) return false;
    } else {
      const { labels: _labels, ...facts } = observed;
      if (!equal(expected, facts)) return false;
    }
  }
  return true;
}

function sameListHeaders(
  expected: Iterable<[string, SubjectObservation | null]>,
  current: ReadonlyMap<string, SubjectObservation | null>,
  compareLabels = false,
) {
  for (const [id, initial] of expected) {
    const observed = current.get(id);
    if (!equal(initial?.header ?? null, observed?.header ?? null)) return false;
    if (compareLabels && !equal(initial?.labels, observed?.labels)) return false;
  }
  return true;
}

function visitListPresentation(
  deps: Dependencies,
  active: { digest: string; head: number; release: Release },
  workPlan: ReturnType<typeof createListWorkPlanner> | undefined,
  observed: ListCloseObservation,
  canShareBookClose: boolean,
  exactGenre?: string,
): CopyWorkListPresentationVisit {
  const {
    valid,
    admitted,
    terminals,
    relatedIds,
    itemIds,
    allFinalIds,
    admittedTerminals,
    guard,
    openingLineage,
    sharedHeaders,
    onePage,
    originalMapping,
    itemObservations,
    sources,
    subjects,
    related,
    accountIds,
    authorStates,
    sourceTuples,
    fences,
    result,
  } = observed;
  const finish = (native?: NativeListClose) =>
    withListPresentationRead(deps.deadline, async () => {
      // Each role is compared to its original observation across the complete two collections.
      const closingGuard = guard && !identitySourceSupportJob() ? guard : undefined;
      let unchanged = false;
      let closingLineage: string | null = null;
      const coveredHomes = new Set(closingGuard?.homes.map(({ home }) => home));
      const terminalsReadAtOpen = terminals.every(
        (id) => admittedTerminals.has(id) && coveredHomes.has(partitionOf(routeOf(id)!)),
      );
      const changedMapping = Symbol('changed list identity mapping');
      if (!onePage && !equal(originalMapping, await observeListMappings(deps, admitted))) return null;
      // An original that is also a terminal has one native header and one subject:read
      // decision on this snapshot. Recheck it with its facts, including visibility and
      // security revision. Derived Access adapters retain their independent callbacks.
      const finalOriginals = sharedHeaders ? undefined : await observeSubjects(deps, valid, active.release, false);
      const finalSubjects = await observeSubjects(
        deps,
        onePage ? allFinalIds : sharedHeaders ? [...new Set([...valid, ...terminals])] : terminals,
        active.release,
        sharedHeaders ? new Set(terminals) : true,
        {
          exactGenre,
          workPlan,
          native,
          ...(onePage &&
            terminalsReadAtOpen && {
              reuseFacts: () =>
                unchanged && openingLineage !== null && openingLineage === closingLineage ? subjects : undefined,
            }),
          ...(onePage
            ? {
                ...(closingGuard
                  ? {
                      ...(itemIds.length === 0 || native !== undefined
                        ? {
                            readInput: async (
                              client: AccessClient,
                              homes: number[],
                              routes: number[],
                              ids: string[],
                            ) => {
                              const page = await readGuardedListInput(client, homes, routes, ids, closingGuard);
                              unchanged = page.same;
                              closingLineage = page.lineage;
                              return page;
                            },
                          }
                        : {
                            readHomes: async (client: AccessClient, homes: number[]) => {
                              const checked = await readGuardedListHomes(client, homes, closingGuard);
                              unchanged = checked.same;
                              closingLineage = checked.lineage;
                              return checked.rows;
                            },
                          }),
                    }
                  : {}),
                labels: new Set(relatedIds),
                beforeHeaders: async (client) => {
                  // Uncovered or changed source evidence and related item identities are read on this closing snapshot.
                  if (
                    !unchanged &&
                    !equal(originalMapping, await observeListIdentityMappingsInSnapshot(client, admitted))
                  )
                    throw changedMapping;
                  if (
                    itemIds.length &&
                    !equal(itemObservations[0], await observeListIdentityMappingsInSnapshot(client, itemIds))
                  )
                    throw changedMapping;
                },
              }
            : {}),
        },
      ).catch((error: unknown) => {
        if (error === changedMapping) return null;
        throw error;
      });
      if (!finalSubjects) return null;
      if (!sameListSubjects(subjects, finalSubjects) || !sameListHeaders(sources, finalOriginals ?? finalSubjects))
        return null;
      if (onePage) {
        if (!sameListHeaders(related, finalSubjects, true)) return null;
      } else if (
        !equal(itemObservations, await observeListRelatedMappings(deps, itemIds)) ||
        !equal([...related], [...(await observeSubjects(deps, relatedIds, active.release, false, { labels: true }))])
      )
        return null;
      // The account-only observation can read the active pointer on that same native cut.
      const current = await readSelectionOwners(deps, accountIds, sourceTuples, active, native?.client);
      if (!equal(entries(authorStates), entries(current.states)) || !equal([...fences], [...current.fences]))
        return null;
      if (current.releaseMatches === false) return null;
      if (current.releaseMatches === null) {
        const finalActive = native ? await readListReleasePointer(native.client) : await observeListRelease(deps);
        if (finalActive?.digest !== active.digest || finalActive.head !== active.head) return null;
      }
      return result;
    });
  return {
    async finish() {
      return structuredClone(await finish());
    },
    ...(canShareBookClose && {
      nativeClose() {
        return {
          provisional: structuredClone(result),
          async prepare() {
            const prepared = await prepareListSubjectAccess(deps, allFinalIds);
            return async (client: AccessClient) => (await finish({ ...prepared, client })) !== null;
          },
        };
      },
    }),
  };
}

export type BookListPublication = {
  format: 2;
  digest: string;
  head: number;
  languages: readonly string[];
  workContext: boolean;
  bookCounts?: readonly string[];
  observation: Omit<
    ListCloseObservation,
    | 'admittedTerminals'
    | 'guard'
    | 'sources'
    | 'subjects'
    | 'related'
    | 'authorStates'
    | 'sourceTuples'
    | 'fences'
    | 'result'
  > & {
    sources: [string, string][];
    subjects: [string, string][];
    related: [string, string][];
    authorStates: [string, string][];
    revisions: { id: string; revision: number }[];
    securityFloors?: [string, string][];
    factProof?: PublishedFactProof;
    originalMappingGuard?: MappingGuard;
    result: Parameters<CopyWorkListPresentationResult['set']>[];
  };
};
export type BookListPublicationBasis = Omit<BookListPublication, 'languages' | 'observation'> & {
  observation: Omit<BookListPublication['observation'], 'result'>;
};
export type BookListPublicationResult = BookListPublication['observation']['result'];

const bookListPublicationBytes = 256 * 1024;

/** Native subjects and account roles retained in an owned, trusted publication. */
export function bookListPublicationOwners({ observation }: BookListPublicationBasis) {
  return { subjects: observation.allFinalIds, accounts: observation.accountIds, revisions: observation.revisions };
}

function publicationSubject(value: SubjectObservation | null | undefined) {
  if (!value) return publicationFingerprint(null);
  const { labels: _labels, ...facts } = value;
  return publicationFingerprint(facts);
}

function publicationRelated(value: SubjectObservation | null | undefined) {
  return publicationFingerprint([value?.header, value?.labels]);
}

function sameListSecurityFloors(ids: readonly string[], floors: Iterable<readonly [string, string]>) {
  const revisions = new Map<string, string>();
  for (const [id, revision] of floors) {
    const previous = revisions.get(id);
    if (previous !== undefined && previous !== revision) return;
    revisions.set(id, revision);
  }
  if (ids.every((id) => revisions.has(id))) return revisions;
}

function publishedFactProof(observation: ListCloseObservation): PublishedFactProof | undefined {
  const { valid, terminals, admittedTerminals, subjects, sources, guard, openingLineage } = observation;
  const id = valid[0];
  if (
    !id ||
    valid.length !== 1 ||
    terminals.length !== 1 ||
    terminals[0] !== id ||
    !admittedTerminals.has(id) ||
    !openingLineage
  )
    return;
  const subject = subjects.get(id);
  // The mapping guard and original-as-terminal facts were captured on the same opening snapshot.
  const clock = guard?.homes.find(({ home }) => home === partitionOf(routeOf(id)!));
  if (
    !clock ||
    !subject ||
    subject !== sources.get(id) ||
    subject.header.type !== 'schema:Book' ||
    !subject.slotInputs.length ||
    subject.selected.length > 256
  )
    return;
  const selected: PublishedFactProof['selected'] = [];
  for (const { fact } of subject.selected) {
    if (!fact.statement_id || fact.fact_revision == null) return;
    selected.push({ candidate: fact.statement_id, revision: fact.fact_revision });
  }
  return {
    ...clock,
    subject: publicationSubject(subject),
    inputs: publicationFingerprint([subject.header, subject.slotInputs]),
    selected,
    origins: publicationFingerprint(subject.selected.map(({ origin }) => origin)),
  };
}

/** Prepare the full List result and its closing inputs for trusted Book publication storage. */
export async function prepareBookListPublication(
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
): Promise<string | undefined> {
  const prepared = await captureBookListPublications(deps, originals, options, evidence, []);
  if (!prepared || !(await prepared.finish())) return;
  const { languages, result } = prepared.variants[0]!;
  return serializeBookListPacket(bookListPublicationView(prepared.basis, languages, result), true);
}

export function bookListPublicationView(
  basis: BookListPublicationBasis,
  languages: readonly string[],
  result: BookListPublicationResult,
): BookListPublication {
  return { ...basis, languages, observation: { ...basis.observation, result } };
}

function serializeBookListPacket(packet: BookListPublicationBasis | BookListPublication, includeFactProof: boolean) {
  // Keep native mapping evidence in its observed field order through PostgreSQL JSONB.
  const { factProof, originalMappingGuard, ...observation } = packet.observation;
  const withFacts = includeFactProof && factProof ? { ...observation, factProof } : observation;
  const bounded = (body: typeof packet.observation) => {
    const payload = json({ ...packet, observation: body });
    return Buffer.byteLength(payload) <= bookListPublicationBytes ? payload : undefined;
  };
  return (
    (originalMappingGuard && bounded({ ...withFacts, originalMappingGuard })) ??
    bounded(withFacts) ??
    (withFacts !== observation ? bounded(observation) : undefined)
  );
}

export function serializedBookListBasis(basis: BookListPublicationBasis, includeFactProof = true) {
  return serializeBookListPacket(basis, includeFactProof);
}

export function readBookListPublicationBasis(payload: string): BookListPublicationBasis | undefined {
  if (Buffer.byteLength(payload) > bookListPublicationBytes) return;
  try {
    const value = JSON.parse(payload) as BookListPublicationBasis;
    if (value?.format === 2 && value.observation?.onePage) return value;
  } catch {}
}

/** Capture provisional List inputs for a caller that owns the current closing check. */
export async function captureBookListPublications(
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
  additionalProfiles: readonly (readonly string[])[],
) {
  if (options.bookCardDetails || options.bookChoices || deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes) return;
  let basis: BookListPublicationBasis | undefined;
  const variants: { languages: readonly string[]; result: BookListPublicationResult }[] = [];
  const visit = await prepareListPresentation(
    deps,
    originals,
    options,
    evidence,
    undefined,
    undefined,
    ({ digest, head }, languages, workContext, observation, render) => {
      const {
        admittedTerminals: _admittedTerminals,
        guard,
        sources,
        subjects,
        related,
        authorStates,
        sourceTuples,
        fences,
        result,
        ...rest
      } = observation;
      if (sourceTuples.length || fences.size) return;
      const factProof = publishedFactProof(observation);
      const securityFloors = sameListSecurityFloors(
        observation.allFinalIds,
        [sources, subjects, related].flatMap((group) =>
          [...group].flatMap(([id, value]) => (value ? [[id, value.header.security] as const] : [])),
        ),
      );
      const revisions = new Map<string, { id: string; revision: number }>();
      for (const [id, value] of subjects)
        for (const { fact } of value?.selected ?? [])
          if (fact.fact_revision != null)
            revisions.set(`${id}/${fact.fact_revision}`, { id, revision: fact.fact_revision });
      basis = {
        format: 2,
        digest,
        head,
        workContext,
        ...(options.bookCounts && { bookCounts: options.bookCounts }),
        observation: {
          ...rest,
          ...(securityFloors && { securityFloors: [...securityFloors] }),
          ...(factProof && { factProof }),
          ...(guard && { originalMappingGuard: guard }),
          sources: [...sources].map(([id, value]) => [id, publicationFingerprint(value?.header)]),
          subjects: [...subjects].map(([id, value]) => [id, publicationSubject(value)]),
          related: [...related].map(([id, value]) => [id, publicationRelated(value)]),
          authorStates: [...authorStates].map(([id, value]) => [id, publicationFingerprint(value)]),
          revisions: [...revisions.values()],
        },
      };
      variants.push({ languages, result: [...result] });
      for (const languages of additionalProfiles) variants.push({ languages, result: [...render(languages)] });
    },
  );
  if (basis && variants.length) return { basis, variants, finish: visit.finish };
}

function decodePublishedBookList(
  originals: readonly string[],
  languages: readonly string[],
  workContext: boolean,
  payload: string | BookListPublication,
) {
  let record = payload;
  if (typeof payload === 'string') {
    if (Buffer.byteLength(payload) > bookListPublicationBytes) return;
    try {
      record = JSON.parse(payload) as BookListPublication;
    } catch {
      return;
    }
  }
  if (
    typeof record !== 'string' &&
    record?.format === 2 &&
    Number.isSafeInteger(record.head) &&
    equal(record.observation?.valid, originals) &&
    record.observation.onePage &&
    record.observation.sharedHeaders &&
    record.observation.openingLineage &&
    equal(record.languages, languages) &&
    record.workContext === workContext
  )
    return record;
}

/** The caller retains the ordered originals and owns their final native snapshot. */
export function openPublishedBookListPage(
  deps: Dependencies,
  publications: readonly Readonly<{ originals: readonly string[]; payload: string | BookListPublication }>[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
) {
  if (
    options.bookCardDetails ||
    options.bookChoices ||
    deps.actor.kind !== 'anonymous' ||
    !deps.coLocatedHomes ||
    !deps.access?.prepareReadDecisions ||
    accessRoot(deps.access) !== deps.access ||
    identitySourceSupportJob()
  )
    return;
  const { languages = [] } = evidence.validateHitOptions(options);
  const workContext = options.workContext === true;
  const originalCount = publications.reduce((count, entry) => count + entry.originals.length, 0);
  if (!originalCount || originalCount > 100) return;
  const observations: BookListPublication['observation'][] = [];
  let pointer: { digest: string; head: number; lineage: string } | undefined;
  const provisional: CopyWorkListPresentationResult = new Map();
  for (const entry of publications) {
    const record = decodePublishedBookList(entry.originals, languages, workContext, entry.payload);
    if (!record || !equal(record.bookCounts, options.bookCounts)) return;
    const observation = record.observation;
    const version = { digest: record.digest, head: record.head, lineage: observation.openingLineage! };
    if (pointer && !equal(pointer, version)) return;
    pointer = version;
    for (const [id, value] of observation.result) {
      if (provisional.has(id)) return;
      provisional.set(id, value);
    }
    observations.push(observation);
  }
  if (!pointer || provisional.size !== originalCount) return;
  const { digest, head, lineage } = pointer;
  const release = verifiedBaseRelease(digest);
  if (!release) return;
  const active = { digest, head };
  const workPlan =
    workContext || options.bookCounts ? createListWorkPlanner(release, digest, evidence, options) : undefined;
  const ids = [...new Set(observations.flatMap((value) => value.allFinalIds))];
  const securityFloors = sameListSecurityFloors(
    ids,
    observations.flatMap((observation) => observation.securityFloors ?? []),
  );
  const terminals = new Set(observations.flatMap((value) => value.terminals));
  const labels = new Set(observations.flatMap((value) => value.relatedIds));
  const accounts = [...new Set(observations.flatMap((value) => value.accountIds))];
  const proofs = new Map<string, PublishedFactProof>();
  for (const { valid, terminals, subjects, factProof } of observations) {
    if (
      valid.length === 1 &&
      terminals.length === 1 &&
      valid[0] === terminals[0] &&
      factProof &&
      subjects.length === 1 &&
      subjects[0]![0] === valid[0] &&
      subjects[0]![1] === factProof.subject
    )
      proofs.set(valid[0]!, factProof);
  }
  const originalMappings = observations.map(({ admitted, originalMapping }) => ({
    ids: admitted,
    expected: originalMapping,
  }));
  const itemMappings = observations.flatMap(({ itemIds, itemObservations }) =>
    itemIds.length ? [{ ids: itemIds, expected: itemObservations[0] }] : [],
  );
  const guards = observations.flatMap(({ originalMappingGuard }) =>
    originalMappingGuard?.homes.length ? [originalMappingGuard] : [],
  );
  const mappingHomes = guards.flatMap(({ homes }) => homes);
  const mappingDirectories = guards.flatMap(({ directories }) => directories);
  const mappingGuard =
    guards.length === observations.length && mappingHomes.length <= 100 && mappingDirectories.length <= 100
      ? { homes: mappingHomes, directories: mappingDirectories }
      : undefined;
  if (ids.length > 100 || accounts.length > 100) return;
  return {
    provisional: structuredClone(provisional),
    async prepare(decisions?: Promise<ReadDecisions>) {
      // The stored positive floors are part of the publication's closing inputs.
      // The current List packet must still present those revisions and pass Access.
      const prepared = await prepareListSubjectAccess(deps, ids, securityFloors, decisions);
      // A composed Summary close can supply the active home-zero release on this client and snapshot.
      return (client: AccessClient, activation?: Readonly<typeof active>) =>
        withListPresentationRead(deps.deadline, async () => {
          if (activation && (activation.digest !== digest || activation.head !== head)) return false;
          const changed = Symbol('changed published Book List');
          const confirmedFacts = new Set<string>();
          let closedAccounts: Map<string, Account> | undefined;
          let confirmedOriginalMappings = false;
          const current = await observeSubjects(deps, ids, release, terminals, {
            workPlan,
            labels,
            ...(proofs.size && {
              publishedFacts: {
                proofs,
                ...(decisions &&
                  activation &&
                  !labels.size &&
                  !itemMappings.length &&
                  terminals.size === ids.length &&
                  !hasQueryAccounting(deps.pool) && {
                    scalar: {
                      accounts,
                      guardMatches: () => confirmedOriginalMappings,
                      accept(states: Map<string, Account>) {
                        closedAccounts = states;
                      },
                    },
                  }),
                onConfirmed(ids) {
                  for (const id of ids) confirmedFacts.add(id);
                },
              },
            }),
            native: { ...prepared, client },
            async readInput(native, homes, routes, ids, databaseDeadline) {
              const page = mappingGuard
                ? await readGuardedListInput(native, homes, routes, ids, mappingGuard, databaseDeadline)
                : await readOpeningListInput(native, homes, routes, ids, databaseDeadline);
              if (page.lineage !== lineage) throw changed;
              confirmedOriginalMappings = page.same;
              return page;
            },
            async beforeHeaders(native) {
              const mappings = confirmedOriginalMappings ? itemMappings : [...originalMappings, ...itemMappings];
              if (!mappings.length) return;
              const present = await observeListIdentityMappingGroupsInSnapshot(
                native,
                mappings.map((entry) => entry.ids),
              );
              if (!present || mappings.some(({ expected }, index) => !equal(expected, present[index]))) throw changed;
            },
          }).catch((error: unknown) => {
            if (error === changed || (error instanceof ProblemError && error.code === 'semantic_not_ready'))
              return null;
            throw error;
          });
          if (
            !current ||
            observations.some(
              ({ sources, subjects, related }) =>
                sources.some(([id, expected]) => publicationFingerprint(current.get(id)?.header) !== expected) ||
                subjects.some(
                  ([id, expected]) =>
                    (confirmedFacts.has(id) ? proofs.get(id)?.subject : publicationSubject(current.get(id))) !==
                    expected,
                ) ||
                related.some(([id, expected]) => publicationRelated(current.get(id)) !== expected),
            )
          )
            return false;
          const owners = closedAccounts
            ? { states: closedAccounts, releaseMatches: null }
            : await readSelectionOwners(deps, accounts, [], activation ? undefined : active, client);
          for (const observation of observations) {
            if (
              observation.authorStates.some(
                ([id, expected]) => publicationFingerprint(owners.states.get(id)) !== expected,
              )
            )
              return false;
          }
          if (activation) return true;
          if (owners.releaseMatches !== null) return owners.releaseMatches;
          const currentRelease = await readListReleasePointer(client);
          return currentRelease.digest === digest && currentRelease.head === head;
        });
    },
  };
}

export function openPublishedBookList(
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
  payload: string | BookListPublication,
): CopyWorkListNativeClose | undefined {
  return openPublishedBookListPage(deps, [{ originals, payload }], options, evidence);
}

/** One current original-keyed public batch. No Source snapshot, index document or permission verdict is authority. */
async function prepareListPresentation(
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
  preparedOpening?: Awaited<ReturnType<typeof readListOpening>>,
  accountOpening?: AccountOpening,
  retain?: (
    active: { digest: string; head: number },
    languages: readonly string[],
    workContext: boolean,
    observation: ListCloseObservation,
    render: (languages: readonly string[]) => CopyWorkListPresentationResult,
  ) => void,
): Promise<CopyWorkListPresentationVisit> {
  if (!Array.isArray(originals) || originals.length > 100 || originals.some((id) => typeof id !== 'string'))
    throw new RangeError('List presentation accepts at most 100 raw original IDs');
  if (!Number.isFinite(deps.deadline) || !(deps.routeKey instanceof Uint8Array) || deps.routeKey.length !== 32)
    throw new TypeError('List presentation requires the trusted route key and finite request deadline');
  const { languages } = evidence.validateHitOptions(options);
  const input = [...new Set(originals)];
  const emptyResult: CopyWorkListPresentationResult = new Map(input.map((id) => [id, null]));
  requireAccessDeadline(deps.deadline);
  const workContextRequested = options.workContext === true;
  const empty = {
    async finish() {
      requireAccessDeadline(deps.deadline);
      return new Map(emptyResult);
    },
  };
  if (!input.length) return empty;
  if (
    options.exactGenre !== undefined &&
    (routeOf(options.exactGenre) === null ||
      options.bookCardDetails ||
      options.bookChoices ||
      options.workContext ||
      options.bookCounts ||
      options.recommendation ||
      preparedOpening ||
      retain)
  )
    return empty;
  // Card details are independent, live observations. Never store them or reuse a composed visit.
  const topics = options.bookCardDetails;
  if (
    topics &&
    (originals.length > (topics.kind === 'results' ? BOOK_CARD_WINDOW : BOOK_TOPIC_SAMPLE_SIZE) ||
      (topics.kind === 'results' &&
        (topics.preferred.length > BOOK_TAG_LIMIT || topics.preferred.some((id) => routeOf(id) === null))) ||
      options.bookCounts ||
      options.bookChoices ||
      options.workContext ||
      options.recommendation ||
      preparedOpening ||
      retain ||
      (topics.kind === 'preview' && deps.actor.kind !== 'anonymous') ||
      !deps.coLocatedHomes ||
      !deps.access?.prepareReadDecisions ||
      accessRoot(deps.access) !== deps.access ||
      currentReadSnapshot(deps.pool) ||
      identitySourceSupportJob())
  )
    return empty;
  return withListPresentationRead(deps.deadline, async () => {
    const valid = input.filter((id) => routeOf(id) !== null);
    if (!valid.length) return empty;
    const {
      sharedHeaders,
      nativeSnapshot,
      active,
      workPlan,
      observedMapping,
      guard,
      openingLineage,
      admittedTerminals,
      sources,
    } = preparedOpening ?? (await readListOpening(deps, valid, options, evidence));
    const admitted = valid.filter((id) => sources.get(id) !== null);
    const originalMapping = observedMapping ?? (await observeListMappings(deps, admitted));
    const mapping = originalMapping.mappings;
    if (mapping.some((value) => value.state === 'pending' || value.state === 'unavailable')) unready();
    const terminals = [...new Set(mapping.flatMap((value) => (value.state === 'mapped' ? [value.terminal] : [])))];
    const otherTerminals = await observeSubjects(
      deps,
      terminals.filter((id) => !admittedTerminals.has(id)),
      active.release,
      true,
      { workPlan, exactGenre: options.exactGenre },
    );
    const subjects = new Map(
      terminals.map((id) => [id, (admittedTerminals.has(id) ? sources : otherTerminals).get(id)!]),
    );
    const { sourceTuples, accountIds } = selectionOwnerKeys(deps, sources, subjects);
    const { states: authorStates, fences } =
      accountOpening && !sourceTuples.length && equal(accountOpening.ids, accountIds)
        ? accountOpening.observation
        : await readSelectionOwners(deps, accountIds, sourceTuples);
    if (accountIds.some((id) => !authorStates.has(id))) unready();
    const liveAccount = (id: string | null) => id === null || authorStates.get(id)?.state !== 'deleted';
    const feedTag = (property: string) => workPlan?.feedWorks && property === 'schema:keywords';
    const introductions = new Map<string, SubjectIntroduction>();
    const workDrafts = new Map<string, ReturnType<typeof prepareListWorkContext>>();
    const workInputs = new Map<string, { allowed: FactRow[]; withheld: Set<string>; type: string }>();
    const projected = new Map(
      [...subjects].flatMap(([id, subject]) => {
        if (!subject) return [];
        const { bookFacts, workEdition: edition } = workPlan?.(subject.header.type) ?? {};
        const topic = (property: string) =>
          (options.bookCardDetails && !edition) ||
          feedTag(property) ||
          (options.bookChoices && property === 'schema:genre' && bookFacts?.includes(property));
        const allowed: FactRow[] = [];
        const withheld = new Set(subject.withheld);
        const statements = subject.selected.flatMap(({ fact, origin }) => {
          if (
            origin.retracted ||
            (origin.consent_account && (!origin.disclosed || !liveAccount(origin.consent_account)))
          ) {
            withheld.add(fact.property!);
            return [];
          }
          const tuple = tupleFor(deps, origin.source);
          if (tuple && fences.get(fenceKey(tuple))?.takenDown) {
            withheld.add(fact.property!);
            return [];
          }
          allowed.push(fact);
          if (options.recommendation && !feedTag(fact.property!)) return [];
          const value = representable(fact, active.release);
          if (topic(fact.property!) && (value?.facet?.kind !== 'item' || !disclosedBookLink(fact.body, value.value)))
            return [];
          if (
            edition &&
            value?.facet?.kind === 'item' &&
            bookFacts?.includes(value.property) &&
            !disclosedBookLink(
              fact.body,
              value.value,
              options.bookCardDetails ? [] : active.release.properties[value.property]!.qualifiers,
            )
          )
            return [];
          return value ? [value] : [];
        });
        if (options.recommendation === 'introductions') {
          if (sources.get(id) && !subject.header.redirect && liveAccount(subject.header.account)) {
            const pin = subjectIntroduction(allowed, withheld, languages);
            if (pin) introductions.set(id, pin);
          }
        } else if (workPlan && (workContextRequested || options.recommendation)) {
          if (retain) workInputs.set(id, { allowed, withheld, type: subject.header.type });
          workDrafts.set(
            id,
            prepareListWorkContext(
              id,
              subject.header.type,
              active.release,
              allowed,
              withheld,
              evidence,
              languages,
              workPlan,
            ),
          );
        }
        const pending = evidence.pendingFacts(
          { statements },
          bookFacts ?? cardFieldsFor(active.release, subject.header.type, options.exactGenre),
        );
        // The generic projection deduplicates values and omits unknowns. A count needs a single
        // current assertion before either step, including when another candidate is withheld.
        if (bookFacts)
          for (const property of bookFacts) {
            if (
              (edition || topic(property) || (options.bookChoices && property === 'schema:inLanguage')) &&
              withheld.has(property)
            )
              pending.delete(property);
            if (!bookCountFact(property)) continue;
            const count = pending.get(property)?.[0];
            if (
              withheld.has(property) ||
              allowed.filter(
                (row) => row.property === property && (row.body as { rank?: string }).rank !== 'deprecated',
              ).length !== 1 ||
              count?.kind !== 'quantity' ||
              count.unit !== '1' ||
              !/^\d+$/.test(count.amount)
            )
              pending.delete(property);
          }
        return [[id, pending] as const];
      }),
    );
    // Generic facts retain their independent availability. Work-only pending identities are explicit below.
    const genericItemIds = new Set(
      [...projected.values()].flatMap((properties) =>
        [...properties.values()].flatMap((values) =>
          values.flatMap((value) => (value.kind === 'item' ? [value.id] : [])),
        ),
      ),
    );
    const workIds = new Set([...workDrafts.values()].flatMap(listWorkTargets));
    const itemIds = [...new Set([...workIds, ...genericItemIds])];
    // A tag never opens another identity page. Keep all author and qualifier evidence, including lookahead.
    if (workPlan?.feedWorks) itemIds.splice(Math.max(identityPageSize, workIds.size));
    const itemObservations = await observeListRelatedMappings(deps, itemIds);
    const itemMapping = itemObservations.flatMap((page) => page.mappings);
    if (
      !workPlan?.feedWorks &&
      itemMapping.some(
        (value, index) =>
          genericItemIds.has(itemIds[index]!) && (value.state === 'pending' || value.state === 'unavailable'),
      )
    )
      unready();
    const essential = workPlan?.feedWorks ? [...workIds] : itemIds;
    const relatedKeys = new Set(essential);
    for (const value of itemMapping.slice(0, essential.length))
      if (value.state === 'mapped') relatedKeys.add(value.terminal);
    if (workPlan?.feedWorks) {
      // Only an original Concept can supply a badge. Reserve closing space for every Work and redirected credit.
      const page = new Set([...valid, ...terminals, ...relatedKeys]);
      for (let index = essential.length; index < itemIds.length && page.size < identityPageSize; index++) {
        const value = itemMapping[index]!;
        if (value.state !== 'mapped' || value.terminal !== itemIds[index]) continue;
        relatedKeys.add(value.terminal);
        page.add(value.terminal);
      }
    }
    const relatedIds = [...relatedKeys];
    const related = await observeSubjects(deps, relatedIds, active.release, false, { labels: true });
    const relatedAccounts = [
      ...new Set([...related.values()].flatMap((value) => (value?.header.account ? [value.header.account] : []))),
    ].filter((id) => !accountIds.includes(id));
    accountIds.push(...relatedAccounts);
    const extra = await readSelectionOwners(deps, relatedAccounts, []);
    for (const [id, state] of extra.states) authorStates.set(id, state);
    if (relatedAccounts.some((id) => !authorStates.has(id))) unready();

    const relatedTargets = new Map<string, WorkTarget | null>();
    for (const [index, id] of itemIds.entries()) {
      const identity = itemMapping[index];
      if (identity?.state === 'pending' || identity?.state === 'unavailable') {
        relatedTargets.set(id, { state: 'unavailable' });
        continue;
      }
      const original = related.get(id);
      const terminal = identity?.state === 'mapped' ? related.get(identity.terminal) : null;
      if (!original || !terminal || !liveAccount(original.header.account) || !liveAccount(terminal.header.account)) {
        relatedTargets.set(id, null);
        continue;
      }
      if (
        identity?.state !== 'mapped' ||
        original.header.redirect !== (id === identity.terminal ? null : identity.terminal) ||
        terminal.header.redirect
      )
        unready();
      relatedTargets.set(id, { id: identity.terminal, type: terminal.header.type, labels: terminal.labels ?? {} });
    }
    const render = (profile: readonly string[] | undefined) => {
      const result = new Map(emptyResult);
      for (const [index, original] of admitted.entries()) {
        const identity = mapping[index]!;
        if (identity.state !== 'mapped') continue;
        const source = sources.get(original),
          subject = subjects.get(identity.terminal);
        if (!source || !subject || !liveAccount(source.header.account) || !liveAccount(subject.header.account))
          continue;
        if (
          source.header.redirect !== (original === identity.terminal ? null : identity.terminal) ||
          subject.header.redirect
        )
          unready();
        const facts: Record<string, CopyWorkListFact[]> = {};
        const { bookFacts, workEdition: edition } = workPlan?.(subject.header.type) ?? {};
        for (const [property, values] of projected.get(identity.terminal)!) {
          const topic =
            (options.bookCardDetails && !edition) ||
            feedTag(property) ||
            ((options.bookChoices || options.exactGenre) && property === 'schema:genre');
          if (
            bookFacts &&
            original !== identity.terminal &&
            (edition || topic || (options.bookChoices && property === 'schema:inLanguage') || bookCountFact(property))
          )
            continue;
          if (bookFacts && Object.keys(facts).length === 4) break;
          const disclosed = values.flatMap((value): CopyWorkListFact[] => {
            if (value.kind !== 'item') return [value];
            const target = relatedTargets.get(value.id);
            if (!target) return [];
            if ('state' in target) return feedTag(property) ? [] : unready();
            if (topic && (target.type !== 'skos:Concept' || target.id !== value.id)) return [];
            if (
              edition &&
              (target.id !== value.id ||
                !matchesTarget(active.release, target.type, active.release.properties[property]?.targets ?? []))
            )
              return [];
            const labels = evidence.chooseTexts(
              Object.entries(target.labels).map(([language, value]) => ({ language, value })),
              profile,
              undefined,
            );
            if ((topic || edition) && !Object.values(labels).some((value) => value.trim())) return [];
            return [{ kind: 'item', id: target.id, labels }];
          });
          if (disclosed.length) facts[property] = disclosed;
        }
        const input = profile === languages ? undefined : workInputs.get(identity.terminal);
        const draft = input
          ? prepareListWorkContext(
              identity.terminal,
              input.type,
              active.release,
              input.allowed,
              input.withheld,
              evidence,
              profile,
              workPlan,
            )
          : workDrafts.get(identity.terminal);
        const workContext = finishListWorkContext(
          identity.terminal,
          draft,
          relatedTargets,
          active.release,
          evidence,
          profile,
        );
        result.set(original, { id: identity.terminal, facts, ...(workContext ? { workContext } : {}) });
      }
      return result;
    };
    const result = render(languages);
    const allFinalIds = [...new Set([...valid, ...terminals, ...relatedIds])];
    const onePage = nativeSnapshot && allFinalIds.length <= identityPageSize;
    const canShareBookClose =
      onePage &&
      deps.actor.kind === 'anonymous' &&
      terminals.length > 0 &&
      terminals.every((id) => subjects.get(id)?.header.type === 'schema:Book') &&
      sourceTuples.length === 0 &&
      accountIds.length <= 100;
    const observation: ListCloseObservation = {
      valid,
      admitted,
      terminals,
      relatedIds,
      itemIds,
      allFinalIds,
      admittedTerminals,
      guard,
      openingLineage,
      sharedHeaders,
      onePage,
      originalMapping,
      itemObservations,
      sources,
      subjects,
      related,
      accountIds,
      authorStates,
      sourceTuples,
      fences,
      result,
    };
    if (
      retain &&
      canShareBookClose &&
      guard &&
      openingLineage !== null &&
      input.every((id) => result.get(id)?.id === id)
    )
      retain(active, languages ?? [], workContextRequested, observation, render);
    const visit = visitListPresentation(deps, active, workPlan, observation, canShareBookClose, options.exactGenre);
    return introductions.size ? { ...visit, introductions } : visit;
  });
}

/** Retain the first list observation and release the summary checkout before resolving other owners. */
export async function openBookListPresentationOnSummary(
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
): Promise<CopyWorkListOpening | undefined> {
  const summary = currentBookSummaryListOpening(deps);
  if (
    !summary ||
    options.bookCardDetails ||
    options.recommendation ||
    !deps.coLocatedHomes ||
    deps.actor.kind !== 'anonymous' ||
    !originals.length ||
    originals.length > 100 ||
    new Set(originals).size !== originals.length ||
    originals.some((id) => !summary.allowed.has(id))
  )
    return;
  const ids = [...originals];
  const captured = structuredClone(options);
  try {
    const opened = await withListPresentationRead(deps.deadline, () =>
      readListOpening(deps, ids, captured, evidence, summary),
    );
    if (
      ids.some((id) => {
        const header = opened.sources.get(id)?.header;
        return header?.type !== 'schema:Book' || header.redirect !== null;
      })
    )
      return;
    let accountOpening: AccountOpening | undefined;
    const mappings = opened.observedMapping?.mappings;
    const selfMapped =
      mappings?.length === ids.length &&
      mappings.every(
        (mapping, index) =>
          mapping.state === 'mapped' &&
          mapping.terminal === ids[index] &&
          opened.admittedTerminals.has(mapping.terminal),
      );
    if (summary.catalogueHead !== undefined && (!opened.guard || !selfMapped)) return;
    if (selfMapped) {
      const { accountIds, sourceTuples } = selectionOwnerKeys(deps, opened.sources, opened.sources);
      // Only the colocated account statement can use the Summary lease.
      if (
        !sourceTuples.length &&
        accountIds.length &&
        accountIds.length <= 100 &&
        routedIds(accountIds).length === accountIds.length
      ) {
        accountOpening = {
          ids: accountIds,
          observation: await withListPresentationRead(deps.deadline, () =>
            readSelectionOwners(deps, accountIds, sourceTuples, undefined, summary.client),
          ),
        };
      }
    }
    return () => prepareListPresentation(deps, ids, captured, evidence, opened, accountOpening);
  } catch (error) {
    if (!(error instanceof ProblemError && error.code === 'semantic_not_ready')) throw error;
  }
}

export const prepareNativeListPresentationFacts = (
  deps: Dependencies,
  originals: readonly string[],
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
) => prepareListPresentation(deps, originals, options, evidence);

export async function readNativeListPresentationFacts(
  ...args: Parameters<typeof prepareNativeListPresentationFacts>
): Promise<CopyWorkListPresentationResult> {
  const visit = await prepareNativeListPresentationFacts(...args);
  return (await visit.finish()) ?? unready();
}

export { readListPresentationFacts } from './copy-work-application.ts';
