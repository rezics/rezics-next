import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { MAX_PAGE_COST, MAX_PAGE_READS } from '@rezics/composition';
import { BoundedReadDeadlineError, withBoundedReadConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { publicFilterCoverageKeys, PUBLIC_FILTER_CATALOGUE_TEXT_KEYS } from './public-filter-coverage-pending.ts';
import { hasPublicFilterMeaningShape } from './public-filter-source-contract.ts';
import { PUBLIC_FILTER_ACCOUNT_DOMAIN } from './public-filter-coverage-maintenance.ts';
import type { PublicCanonicalCaptureInput } from '../search/index.ts';
import type {
  PrivacyReductionObservation,
  PrivacyReductionObservationRequest,
  PublicFilterCost,
  PublicFilterDependencyKey,
  PrivacyReductionStart,
} from './public-filter-source-contract.ts';
import type {
  PublicFilterAccessBindingPort,
  PublicFilterSearchBindingPort,
  SourceBindingCustodyExecution as CustodyExecution,
  SourceBindingRetainedDefinition as CustodyRetainedDefinition,
} from './source-binding-port.ts';

import { readBookRole } from './public-filter-book-role.ts';

const statement = readFileSync(new URL('./public-filter-coverage-population.sql', import.meta.url), 'utf8');
// The native registration must match the bound physical target. Plan only its
// proof family, while keeping the family predicate inside each native statement.
const attachedCoverage = /\/\* semantic\.attached-coverage \*\/[\s\S]*?\/\* semantic\.end-attached-coverage \*\//;
const discoveryStatement = statement.replace(
  attachedCoverage,
  () => `SELECT proof.* FROM semantic.public_filter_mixed_coverage(
      r.physical_target,t.incarnation,b.read_definition,b.coverage_publication,r.consumer
    ) proof WHERE b.coverage_publication IS NOT NULL AND r.physical_target ~ 'discovery-g[1-9][0-9]*$'`,
);
// A START has no execution or retained children. Its current population checks and
// original durable enrollment still run together in the same statement.
function populationRoles(statement: string) {
  const start = statement.replace(
    /\/\* semantic\.own-window \*\/[\s\S]*?\/\* semantic\.end-own-window \*\//,
    `, checked AS MATERIALIZED (
       SELECT b.*,NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
         AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,'[]'::jsonb AS page_children,
         0 AS own_homes,0 AS own_subjects,0 AS own_births
       FROM binding b WHERE b.execution_id IS NULL AND EXISTS(SELECT 1 FROM population)
     )`,
  );
  return { start, final: statement };
}
const subjectRoles = populationRoles(statement);
const discoveryRoles = populationRoles(discoveryStatement);
// A sealed publication owns its coverage. The bootstrap constraint excludes a
// serving attachment when publication_job is set, and prepared cuts have no
// PIT withdrawals or own window. Keep the common binding and current probes.
const publicationStatement =
  statement
    .split('/* semantic.own-window */')[0]!
    .replace(
      attachedCoverage,
      `SELECT NULL::uuid AS job,NULL::uuid AS bootstrap,NULL::text AS registration,
        NULL::uuid AS definition,NULL::text AS consumer,NULL::bigint AS generation,
        NULL::bigint AS covered_generation,NULL::text AS coverage_root,NULL::text[] AS coverage_keys
      WHERE false`,
    )
    .replace(
      /\/\* semantic\.book-withdrawals \*\/[\s\S]*?\/\* semantic\.end-book-withdrawals \*\//,
      'AND scope.book_withdrawals IS NULL',
    ) +
  `\nSELECT b.*,EXISTS(SELECT 1 FROM pending) AS pending,EXISTS(SELECT 1 FROM fenced) AS fenced,
    coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM heads h),'[]'::jsonb) AS heads,
    NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
      AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,
    0 AS own_homes,0 AS own_subjects,0 AS own_births,
    NULL::text AS inserted_start,NULL::text AS started_page,NULL::text AS finished_page,
    '[]'::jsonb AS page_children
  FROM binding b WHERE EXISTS (SELECT 1 FROM population)`;
// A historical publication may name a real, finished serving page. Its original
// lease has been released. Bind the complete seal AND this exact population start,
// then run the normal child, window, owner and current privacy checks.
const publishedPageStatement = statement
  .replace(
    "AND b.snapshot_kind='prepared' AND e.page_id IS NULL AND e.consumer_window IS NULL",
    `AND b.snapshot_kind='prepared' AND e.page_id=pg.id AND e.consumer_window IS NOT NULL
      AND (st.id,st.registration,st.observation,st.bootstrap,st.read_definition,st.consumer,st.covered_generation,st.owner_epoch)=
          (pg.id,o.registration,o.observation,b.bootstrap,b.read_definition,r.consumer,b.coverage_generation,p.epoch)`,
  )
  .replace('AND f.token IS NOT NULL', "AND i.publication_job IS NOT NULL AND pg.state='finished'")
  // A changed head is reported separately. The historical reader still needs
  // every original child to verify the finished page before it can report it.
  .replace(/children AS MATERIALIZED \([\s\S]*?\), decoded AS MATERIALIZED/, (children) =>
    children.replaceAll(' AND NOT EXISTS(SELECT 1 FROM heads)', ''),
  );
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function nativePopulationStartId(locator: string): string {
  if (!locator.startsWith('population:') || !uuid.test(locator.slice(11)))
    throw new TypeError('Invalid native population start');
  return locator.slice(11);
}
type Cost = { -readonly [K in keyof PublicFilterCost]: PublicFilterCost[K] } & {
  statements: number;
  rows: number;
  bytes: number;
};
type Head = {
  phase: 'pending' | 'changed';
  source_home: number;
  source_epoch: number;
  current_epoch: number | null;
  position: string | null;
  population_fenced: boolean | null;
};
export type PopulationRequest = Extract<PrivacyReductionObservationRequest, { kind: 'population' }>;
export type PopulationBinding = {
  slot: number;
  observation: string;
  registration: string;
  queried: string;
  covered: string;
  consumer: string;
  definition: string;
  bootstrap: string;
  read_definition: string;
  bootstrap_consumer: string;
  snapshot_kind: string;
  book_withdrawals: unknown;
  covered_generation: string;
  source_id: string;
  configuration: string;
  owner_epoch: number;
  release_digest: string;
  capture: string;
  dependency_keys: PublicFilterDependencyKey[];
  coverage_keys: string[];
  start_generation: string | null;
  page_id: string | null;
  page_state: string | null;
  page_rounds: number | null;
  page_charged: number | null;
  page_ceiling: number | null;
  page_tail: string | null;
  tail_consumed: number | null;
  boundary: string | null;
  boundary_consumed: number | null;
  boundary_window: string | null;
  page_children: {
    id: string;
    execution: string;
    consumer_window: string | null;
    page_ordinal: number | null;
    page_parent: string | null;
    page_consumed: number | null;
    page_size: number | null;
    page_raw: number | null;
    page_status: string | null;
  }[];
};
type Row = PopulationBinding & {
  coverage_generation: string;
  incarnation: string;
  coverage_root: string;
  route_digest: string;
  execution: string | null;
  consumer_window: string | null;
  start_id: string | null;
  start_deadline: string | null;
  pending: boolean;
  fenced: boolean;
  admitted: boolean;
  inserted_start: string | null;
  started_page: string | null;
  finished_page: string | null;
  heads: Head[];
  own_homes: number;
  own_subjects: number;
  own_births: number;
};
export type PopulationProof = Pick<Row, 'pending' | 'fenced' | 'heads'>;
export type PopulationCost = Cost;
type PublicationPopulation = Readonly<{
  job: string;
  bootstrap: string;
  terminal: Readonly<{ step: string; root: string }>;
}>;

type DefinitionFields = Pick<
  PopulationBinding,
  | 'definition'
  | 'capture'
  | 'read_definition'
  | 'source_id'
  | 'owner_epoch'
  | 'configuration'
  | 'release_digest'
  | 'dependency_keys'
  | 'coverage_keys'
>;
type CheckedDefinition = Readonly<{ mixed: boolean; book: boolean; initialBoundary: string }>;
type DefinitionReceipt = { capture: string; binding: string; value: CheckedDefinition; bytes: number };
const definitionCacheBytes = 2 * 1024 * 1024;
const checkedDefinitions = new WeakMap<
  PublicFilterSearchBindingPort,
  { entries: Map<string, DefinitionReceipt>; bytes: number }
>();

/** Reuse verification of the exact immutable definition bytes only. Each current SQL row still supplies the
 * full definition, capture, Source and compiler dependencies. Page leases, settlements, heads and windows
 * are verified independently for every START and FINAL. */
function readPopulationDefinition(
  row: DefinitionFields,
  search: PublicFilterSearchBindingPort,
): CheckedDefinition | undefined {
  const binding = JSON.stringify([
    row.read_definition,
    row.source_id,
    row.owner_epoch,
    row.configuration,
    row.release_digest,
    row.dependency_keys,
    row.coverage_keys,
  ]);
  let cache = checkedDefinitions.get(search);
  const earlier = cache?.entries.get(row.definition);
  if (cache && earlier && earlier.capture === row.capture && earlier.binding === binding) {
    cache.entries.delete(row.definition);
    cache.entries.set(row.definition, earlier);
    return earlier.value;
  }
  const retained = search.decodeState<{ digest: string; data: CustodyRetainedDefinition }>(row.definition);
  const definition = retained.data;
  const capture = search.decodeState<PublicCanonicalCaptureInput>(row.capture);
  const mixed = 'representation' in capture;
  const expectedKeys = [
    ...publicFilterCoverageKeys(
      row.dependency_keys,
      'catalogueCoverage' in capture && capture.catalogueCoverage === true,
    ),
    ...(mixed ? [PUBLIC_FILTER_ACCOUNT_DOMAIN] : []),
  ].sort();
  if (
    !hasPublicFilterMeaningShape(definition.meaning) ||
    (!('authority' in definition.meaning.release) && Object.keys(definition.meaning.release.types).length === 0) ||
    retained.digest !== createHash('sha256').update(search.encodeState(definition)).digest('hex') ||
    definition.readDefinition !== row.read_definition ||
    !isDeepStrictEqual(definition.source, {
      id: row.source_id,
      partition: 0,
      epoch: row.owner_epoch,
      configuration: row.configuration,
    }) ||
    definition.meaning.digest !== row.release_digest ||
    !isDeepStrictEqual(definition.capture, capture) ||
    !isDeepStrictEqual(definition.dependencyKeys, row.dependency_keys) ||
    !isDeepStrictEqual(expectedKeys, row.coverage_keys)
  )
    return undefined;
  const value = Object.freeze({
    mixed,
    book: 'bookTypeList' in capture && capture.bookTypeList === true,
    initialBoundary: search.encodeState(capture.after),
  });
  const bytes =
    Buffer.byteLength(row.definition) +
    Buffer.byteLength(row.capture) +
    Buffer.byteLength(binding) +
    Buffer.byteLength(value.initialBoundary ?? '');
  if (bytes <= definitionCacheBytes) {
    if (!cache) {
      cache = { entries: new Map(), bytes: 0 };
      checkedDefinitions.set(search, cache);
    }
    if (earlier) {
      cache.entries.delete(row.definition);
      cache.bytes -= earlier.bytes;
    }
    cache.entries.set(row.definition, { binding, capture: row.capture, value, bytes });
    cache.bytes += bytes;
    while (cache.entries.size > 64 || cache.bytes > definitionCacheBytes) {
      const oldest = cache.entries.entries().next().value!;
      cache.entries.delete(oldest[0]);
      cache.bytes -= oldest[1].bytes;
    }
  }
  return value;
}

type EncodedPopulationMember = { queried: string; consumer: string };
function validBindings(
  row: PopulationBinding,
  request: PopulationRequest,
  search: PublicFilterSearchBindingPort,
  encoded: EncodedPopulationMember,
  completed?: Row,
  publication?: PublicationPopulation,
) {
  const q = request.queried;
  const definition = readPopulationDefinition(row, search);
  if (!definition) return false;
  search.catalogue(q.consumer, definition.mixed);
  const covered = search.decodeState<{ observation: string }>(row.covered);
  if (
    (row.bootstrap_consumer !== encoded.consumer &&
      !isDeepStrictEqual(search.decodeState(row.bootstrap_consumer), q.consumer)) ||
    covered.observation !== `0:${row.bootstrap}` ||
    (row.book_withdrawals !== null && (q.snapshot.kind !== 'pit' || !definition.book)) ||
    row.snapshot_kind !== q.snapshot.kind ||
    row.queried !== encoded.queried ||
    row.consumer !== encoded.consumer ||
    q.consumer.meaningDigest !== row.release_digest ||
    q.consumer.readDefinition !== row.read_definition
  )
    return false;
  if (publication && request.start?.observation === `0:${publication.bootstrap}`) {
    if (!completed || completed.execution === null || completed.consumer_window !== null || row.page_id !== null)
      return false;
    const execution = search.decodeState<CustodyExecution>(completed.execution);
    return (
      execution.id === request.execution &&
      isDeepStrictEqual(execution.start, request.start) &&
      Array.isArray(execution.ownRows) &&
      execution.ownRows.length === 0
    );
  }
  if (request.start !== null) {
    // Known relevant change is already sufficient to block; no own/child scan
    // is dispatched after this indexed fail-fast result.
    if (!publication && completed?.heads.length) return true;
    if (row.page_id !== null) {
      if (
        row.page_children.length !== row.page_rounds ||
        row.page_children.length < 1 ||
        row.page_children.length > 3 ||
        row.page_id !== nativePopulationStartId(request.start.observation) ||
        row.page_tail !== request.execution ||
        (row.page_state === 'sealed'
          ? completed !== undefined && completed.finished_page !== row.page_id
          : row.page_state !== 'finished')
      )
        return false;
      let parent = row.boundary;
      let previous = row.boundary_window === null ? null : search.decodeState<NativeWindow>(row.boundary_window);
      let charged = 0;
      for (const [index, child] of row.page_children.entries()) {
        if (
          !child.consumer_window ||
          child.page_ordinal !== index + 1 ||
          child.page_status !== 'complete' ||
          child.page_parent !== parent ||
          child.page_consumed === null ||
          child.page_size === null
        )
          return false;
        const execution = search.decodeState<CustodyExecution>(child.execution);
        const window = search.decodeState<NativeWindow>(child.consumer_window);
        const consumed = child.page_consumed;
        if (
          !validWindow(execution, window, request.start, definition.mixed) ||
          execution.id !== child.id ||
          window.parent !== parent ||
          consumed < 0 ||
          consumed > (previous?.raw.length ?? 0) ||
          window.rounds !== index + 1 ||
          window.raw.length > child.page_size ||
          window.raw.length !== child.page_raw ||
          window.consumed !== (previous?.consumed ?? 0) + consumed ||
          (index === 0 && consumed !== row.boundary_consumed) ||
          (previous === null
            ? search.encodeState(window.before) !== definition.initialBoundary
            : !isDeepStrictEqual(window.before, consumed === 0 ? previous.before : previous.raw[consumed - 1]!.sort))
        )
          return false;
        charged += window.raw.length;
        if (window.charged !== charged) return false;
        parent = child.id;
        previous = window;
      }
      return (
        parent === request.execution &&
        charged === row.page_charged &&
        charged <= row.page_ceiling! &&
        row.tail_consumed !== null &&
        row.tail_consumed >= 0 &&
        row.tail_consumed <= previous!.raw.length
      );
    }
    if (!completed || completed.execution === null || completed.consumer_window === null) return false;
    const execution = search.decodeState<CustodyExecution>(completed.execution);
    const window = search.decodeState<NativeWindow>(completed.consumer_window);
    if (
      execution.id !== request.execution ||
      !validWindow(execution, window, request.start, definition.mixed) ||
      !Number.isInteger(window.rounds) ||
      window.rounds < 1 ||
      window.rounds > 3
    )
      return false;
  }
  return true;
}

type NativeWindow = {
  raw: (
    | { id: string; sort: unknown }
    | { key: { id: string; owner: string; kind: string; route: number }; sort: unknown }
  )[];
  parent: string | null;
  consumed: number;
  before: unknown;
  rounds: number;
  charged: number;
};
function validWindow(execution: CustodyExecution, window: NativeWindow, start: PrivacyReductionStart, mixed: boolean) {
  return (
    isDeepStrictEqual(execution.start, start) &&
    Array.isArray(window.raw) &&
    window.raw.length <= 200 &&
    Array.isArray(execution.ownRows) &&
    execution.ownRows.length === window.raw.length &&
    execution.ownRows.every((own, index) => {
      const raw = window.raw[index]!;
      if (!uuid.test(own.original) || !uuid.test(own.terminal)) return false;
      if (!('key' in raw)) return !mixed && !own.metadataKind && raw.id === own.original;
      const key = raw.key;
      if (!mixed || key.id !== own.original) return false;
      if (key.owner === 'semantic') return own.metadataKind === undefined;
      if (own.terminal !== own.original) return false;
      if (key.owner === 'accounts') return key.kind === 'account' && own.metadataKind === undefined;
      return (
        own.metadataKind === key.kind &&
        routeOf(key.id) === key.route &&
        ((key.owner === 'commerce' && key.kind === 'collection') ||
          (key.owner === 'content' && (key.kind === 'review' || key.kind === 'space')))
      );
    })
  );
}

function reservePopulationRole(final: boolean): Cost {
  return {
    inputKeys: 64,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: 32,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: final ? 0 : 1,
    frontierWrites: 0,
    statements: 0,
    rows: 32,
    bytes: 0,
  };
}

function populationResult(
  row: Row,
  request: PopulationRequest,
  cost: Cost,
  start: string | null,
  pageId: string | null,
  search: PublicFilterSearchBindingPort,
  encoded: EncodedPopulationMember,
  publication?: PublicationPopulation,
): PrivacyReductionObservation {
  // The single population CTE checks the common withdrawals and reads the head
  // once. Births, keyed home controls and own Subjects are per retained window.
  const withdrawals = row.slot === 0 && Array.isArray(row.book_withdrawals) ? row.book_withdrawals.length : 0;
  const headsRead = row.slot === 0 ? row.heads.length : 0;
  cost.inputKeys += 4 * withdrawals + 4 * row.own_births;
  cost.dependencyPoints += 3 * withdrawals + 2 * row.own_births;
  cost.rows += 3 * withdrawals + 2 * row.own_births;
  const receiverHomes = row.own_homes > 0 && !/discovery-g[1-9][0-9]*$/.test(request.queried.consumer.physicalTarget);
  const homeKeys = receiverHomes ? 12 + 3 * row.own_homes : row.own_homes ? 3 + 2 * row.own_homes : 0;
  cost.inputKeys += row.coverage_keys.length + homeKeys + 2 * row.own_subjects;
  const homePoints = (receiverHomes ? 6 : 0) + 2 * row.own_homes;
  cost.dependencyPoints += 2 * headsRead + homePoints + row.own_subjects;
  cost.rows += 2 * headsRead + homePoints + row.own_subjects;
  const final = request.start !== null;
  if (
    cost.inputKeys > 1000 ||
    cost.bytes > 4 * 1024 * 1024 ||
    !validBindings(row, request, search, encoded, row, publication) ||
    row.pending ||
    row.fenced ||
    row.heads.some(
      (head) =>
        head.current_epoch === null ||
        head.position === null ||
        head.population_fenced ||
        head.current_epoch !== head.source_epoch,
    ) ||
    (!final && row.heads.length > 0) ||
    (row.heads.length === 0 &&
      (!row.admitted || (!final && (row.inserted_start !== start || (pageId !== null && row.started_page !== pageId)))))
  )
    return { status: 'unready', reason: 'metadata_missing', cost };
  const heads = row.heads.map((head) => ({
    phase: head.phase,
    head: { partition: head.source_home, epoch: head.current_epoch!, position: BigInt(head.position!) },
  }));
  return {
    status: 'observed',
    coverage: 'all_native_homes',
    start: publication ? request.start! : { observation: `population:${start}` },
    routingComplete: true,
    unacknowledged: heads.filter((head) => head.phase === 'pending').map((head) => head.head),
    changed: heads.filter((head) => head.phase === 'changed').map((head) => head.head),
    blocking: heads.map((head) => ({ ...head, scope: 'filter_or_order' })),
    cost,
  };
}

/** Each role reads its own current snapshot. Grouped Book pages bind every
 * original plan before sharing publication and keyed owner probes.
 */
async function readPopulations(
  pool: Pool,
  routeKey: Uint8Array,
  requests: readonly PopulationRequest[],
  search: PublicFilterSearchBindingPort,
  access: PublicFilterAccessBindingPort,
  publication?: PublicationPopulation,
  bookPage = true,
): Promise<PrivacyReductionObservation[]> {
  if (!requests.length || requests.length > MAX_PAGE_READS) throw new RangeError('Invalid population page width');
  const final = requests[0]!.start !== null;
  const maintenanceStart =
    publication !== undefined && requests[0]!.start?.observation === `0:${publication.bootstrap}`;
  const costs = requests.map((request) => reservePopulationRole(request.start !== null));
  const unready = () =>
    costs.map((cost) => ({ status: 'unready' as const, reason: 'metadata_missing' as const, cost }));
  let dispatched = false;
  let accounted = false;
  let deadlineSelected = false;
  const deadline = Math.min(...requests.map((request) => request.context.deadline));
  const requireDeadline = () => {
    try {
      access.requireDeadline(deadline);
    } catch (error) {
      deadlineSelected = true;
      throw error;
    }
  };
  try {
    requireDeadline();
    if (publication && bookPage) return unready();
    const admitted = requests.map((request) => structuredClone(request));
    const members = admitted.map((request, slot) => {
      const q = request.queried;
      if (
        !Number.isSafeInteger(request.context.deadline) ||
        (request.start !== null) !== final ||
        (final ? typeof request.execution !== 'string' || !request.execution : request.execution !== undefined) ||
        !q ||
        !/^0:/.test(q.snapshot.observation)
      )
        throw new TypeError('Invalid native population role');
      if (
        publication &&
        (request.start === null ||
          q.snapshot.kind !== 'prepared' ||
          q.snapshot.build !== `0:${publication.bootstrap}` ||
          !uuid.test(publication.job) ||
          !uuid.test(publication.bootstrap) ||
          !uuid.test(publication.terminal.step) ||
          !/^[0-9a-f]{64}$/.test(publication.terminal.root))
      )
        throw new TypeError('Invalid publication population');
      const pageId = final ? null : search.coverageStart(requests[slot]!.context);
      if (bookPage && (q.snapshot.kind !== 'pit' || (!final && pageId === null)))
        throw new TypeError('A composed population requires native pages');
      const start = maintenanceStart
        ? null
        : final
          ? nativePopulationStartId(request.start!.observation)
          : (pageId ?? randomUUID());
      if (pageId !== null || final) costs[slot]!.resultWrites++;
      return {
        slot,
        observation: q.snapshot.observation,
        queried: search.encodeState(q),
        consumer: search.encodeConsumer(q.consumer),
        physical_target: q.consumer.physicalTarget,
        incarnation: q.consumer.incarnation,
        execution_id: request.execution ?? null,
        start_id: start,
        deadline: request.context.deadline,
        page_id: pageId,
        publication_job: publication?.job,
        publication_bootstrap: publication?.bootstrap,
        terminal_step: publication?.terminal.step,
        terminal_root: publication?.terminal.root,
      };
    });
    if (
      new Set(members.map((m) => m.observation)).size !== members.length ||
      new Set(members.map((m) => m.start_id)).size !== members.length
    )
      return unready();
    if (bookPage) {
      for (const cost of costs) {
        cost.inputKeys = cost.dependencyPoints = cost.rows = cost.resultWrites = 0;
      }
      dispatched = true;
      const observations = await withRequestDeadline(deadline, () =>
        withBoundedReadConnection(
          pool,
          deadline,
          (client) =>
            readBookRole(
              client,
              admitted,
              members,
              costs,
              createHash('sha256').update(routeKey).digest('hex'),
              deadline,
              search,
              (row, request) => validBindings(row, request, search, members[row.slot]!),
            ),
          { isUncertainSettledQueryError: () => true },
        ),
      );
      accounted = true;
      requireDeadline();
      return observations;
    }
    // The publication seal binds one prepared execution with no page or window.
    // validBindings still decodes it and demands the exact start and empty own rows.
    const discovery = /discovery-g[1-9][0-9]*$/.test(members[0]!.physical_target);
    if (discovery) {
      // Original-cut validation reads four Account addition lanes. A serving START or
      // FINAL reader also crosses the database receipt trigger guarding older consumers.
      const keys = publication ? 4 : final && !members[0]!.page_id ? 4 : final ? 11 : 10;
      costs[0]!.inputKeys += keys;
      costs[0]!.dependencyPoints += keys;
      costs[0]!.rows += keys;
    }
    const role = final ? 'final' : 'start';
    const sql = (
      publication
        ? maintenanceStart
          ? publicationStatement
          : publishedPageStatement
        : (discovery ? discoveryRoles : subjectRoles)[role]
    ).replace('semantic.privacy-role', `semantic.privacy-${role}`);
    const values = [
      JSON.stringify(members),
      Date.now(),
      createHash('sha256').update(routeKey).digest('hex'),
      [...PUBLIC_FILTER_CATALOGUE_TEXT_KEYS],
      members.length,
      MAX_PAGE_COST,
    ];
    const shared = costs[0]!;
    shared.statements++;
    shared.bytes = Buffer.byteLength(sql) + search.encodedStateByteLength(values);
    dispatched = true;
    const query = {
      name: publication
        ? maintenanceStart
          ? 'semantic_privacy_publication_final_v3'
          : 'semantic_privacy_published_page_final_v2'
        : `semantic_privacy_${discovery ? 'discovery' : 'subjects'}_${role}_v${final ? 5 : 4}`,
      text: sql,
      values,
      query_timeout: Math.max(1, deadline - Date.now()),
    };
    // The bound page and its current role may commit together. READ COMMITTED
    // gives this authority a fresh snapshot after the preceding guarded transition.
    const client = publication ? undefined : search.coverageRoleClient?.(requests[0]!.context, pool);
    const result = await withRequestDeadline(deadline, () =>
      client
        ? client.query<Row>(query)
        : withBoundedReadConnection(pool, deadline, (db) => db.query<Row>(query), {
            isUncertainSettledQueryError: () => true,
          }),
    );
    shared.bytes += search.encodedStateByteLength(result.rows);
    if (!result.rows.length) {
      accounted = true;
      requireDeadline();
      return unready();
    }
    if (result.rows.length !== 1 || result.rows[0]!.slot !== 0)
      throw new TypeError('Incomplete native population binding');
    const observations = result.rows.map((row, slot) => {
      const member = members[slot]!;
      return populationResult(
        row,
        admitted[slot]!,
        costs[slot]!,
        member.start_id,
        member.page_id,
        search,
        member,
        publication,
      );
    });
    accounted = true;
    requireDeadline();
    return observations;
  } catch (error) {
    if (dispatched && !accounted) {
      // Unknown work on any submitted member keeps the full original reservation.
      for (const cost of costs) {
        if (bookPage) cost.resultWrites = Math.max(cost.resultWrites, final ? 1 : 2);
        cost.inputKeys = Math.max(cost.inputKeys, 1000);
        cost.dependencyPoints = Math.max(cost.dependencyPoints, 32 + 468 + 4);
        cost.rows = Math.max(cost.rows, 32 + 468 + 4);
      }
    }
    if (error instanceof TypeError || error instanceof RangeError || error instanceof SyntaxError) return unready();
    if (
      error instanceof BoundedReadDeadlineError ||
      access.classifyUnavailability(error) !== undefined ||
      (error && typeof error === 'object' && 'code' in error)
    )
      return costs.map((cost) => ({
        status: 'unavailable',
        reason: deadlineSelected || error instanceof BoundedReadDeadlineError ? 'deadline' : 'dependency_unavailable',
        cost,
      }));
    throw error;
  }
}

export function readPublicFilterPagePopulations(
  pool: Pool,
  routeKey: Uint8Array,
  requests: readonly PopulationRequest[],
  search: PublicFilterSearchBindingPort,
  access: PublicFilterAccessBindingPort,
) {
  return readPopulations(pool, routeKey, requests, search, access);
}

export async function readPublicFilterPopulation(
  pool: Pool,
  routeKey: Uint8Array,
  request: PopulationRequest,
  search: PublicFilterSearchBindingPort,
  access: PublicFilterAccessBindingPort,
  publication?: PublicationPopulation,
): Promise<PrivacyReductionObservation> {
  const [result] = await readPopulations(pool, routeKey, [request], search, access, publication, false);
  return result!;
}
