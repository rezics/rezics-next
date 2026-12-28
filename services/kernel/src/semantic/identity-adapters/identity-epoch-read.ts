import { memoizedValue } from '../../memoized.ts';
import { bindSqlOperands, correlateSql } from '../../database/pg-parameters.ts';
import {
  IDENTITY_RATING_REVIEW_MAX_CONTROL_LOCATORS,
  IDENTITY_RATING_REVIEW_MAX_KEYS,
} from '../identity-core/rating-review-bounds.ts';
import {
  classifyIdentityMappings,
  classifyIdentityRatingReviewEvidence as classifyRatingReview,
  comparableIdentityEvidence,
  identityRatingReviewEvidence,
  type IdentityMappingEvidence,
  type IdentityOwnerEvidence,
  type IdentitySourceEvidence,
  type IdentityPendingEvidence,
  type IdentityControlEvidence,
  type IdentityMappingRequest,
  type IdentityRatingControlLocator,
  type IdentityRatingNativeEvidence,
  type IdentityRatingReviewOperand,
  type IdentityRatingReviewResult,
  type IdentityRatingReviewUnavailableReason,
  type IdentityRatingSubjectDisclosure,
} from '../identity-core/index.ts';
import type { Pool, PoolClient } from 'pg';
import { partitionOf, routeOf } from '../../route/route.ts';
import { CommandUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../../access/unavailable.ts';
import { withRequestDeadline } from '../../request/deadline.ts';
import type { CommandTransaction } from '../../command/command.ts';
import type { Partition } from '../../partition/partition.ts';
import { nativeIdentityCapabilities } from '../identity-adapter-bind.ts';
import type { IdentityNativeReaders, NativeIdentityCapabilities } from '../identity-adapter-port.ts';
import type { IdentityIntent, IdentityJobRef, IdentityMapping } from './identity-epoch-contract.ts';
import { createIdentityBasisObserver } from './home-birth-basis.ts';
import selectRemainder from '../identity-epoch-mapping-remainder.sql';
import owners from '../identity-epoch-read-owners.sql';
import sources from '../identity-epoch-read-sources.sql';
import pending from '../identity-epoch-read-pending.sql';
import current from '../identity-terminal-closure-current.sql';
import homeMappings from '../identity-epoch-home-mappings.sql';
import pageMappings from '../identity-epoch-page-mappings.sql';
import mappingPrefix from '../identity-epoch-mapping-prefix.sql';
import {
  identityScopeGroup,
  identityScopeSubjects,
  type IdentityScopeGroup,
  type IdentityScopeSubject,
} from '../identity-subject-scope-queries.ts';
import disclosure from '../identity-epoch-read-review-disclosure.sql';
import { identitySourceSupportJob } from '../identity-source-support-scope.ts';

export type {
  IdentityRatingControlLocator,
  IdentityRatingReviewOperand,
  IdentityRatingReviewResult,
  IdentityRatingReviewUnavailableReason,
  IdentityRatingNativeEvidence,
};
type SubjectDisclosure = IdentityRatingSubjectDisclosure;

type Queryable = Readonly<{
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
}>;

function sortedEvidence(value: IdentityMappingEvidence): IdentityMappingEvidence {
  return {
    sourceOwners: [...value.sourceOwners].sort((left, right) => left.partition_no - right.partition_no),
    sourceRows: [...value.sourceRows].sort((left, right) => left.subject_id.localeCompare(right.subject_id)),
    controlOwners: [...value.controlOwners].sort((left, right) => left.partition_no - right.partition_no),
    pendingRows: [...value.pendingRows].sort(
      (left, right) => left.partition_no - right.partition_no || left.terminal.localeCompare(right.terminal),
    ),
    currentRows: [...value.currentRows].sort(
      (left, right) =>
        left.partition_no - right.partition_no ||
        left.terminal.localeCompare(right.terminal) ||
        left.requested_original.localeCompare(right.requested_original),
    ),
  };
}

function controlLocatorsOf(sourceRows: readonly IdentitySourceEvidence[]): IdentityRatingControlLocator[] {
  const ordered = sourceRows
    .filter((row) => row.control_partition !== null && row.control_group !== null)
    .map((row) => ({ partition: row.control_partition!, group: row.control_group! }))
    .sort((left, right) => left.partition - right.partition || left.group.localeCompare(right.group));
  const result: IdentityRatingControlLocator[] = [];
  for (const locator of ordered) {
    const prior = result.at(-1);
    if (!prior || prior.partition !== locator.partition || prior.group !== locator.group) result.push(locator);
  }
  return result;
}

function selectedPendingEvidence(row: Record<string, unknown>): IdentityPendingEvidence {
  return {
    partition_no: row.partition_no as number,
    terminal: row.terminal as string,
    pending_job: row.pending_job == null ? null : String(row.pending_job),
    pending_epoch: row.pending_epoch == null ? null : String(row.pending_epoch),
  };
}

// Pending claims have their own keyed entry in the persisted evidence format.
function selectedControlEvidence({
  pending_job: _job,
  pending_epoch: _epoch,
  ...row
}: Record<string, unknown>): IdentityControlEvidence {
  return row as IdentityControlEvidence;
}

function selectedSourceEvidence(row: Record<string, unknown>): IdentitySourceEvidence {
  return {
    subject_id: row.subject_id as string,
    original: row.original as string | null,
    control_partition: row.control_partition as number | null,
    control_group: row.control_group as string | null,
    epoch: row.epoch as string | number | bigint,
    owner_epoch: row.owner_epoch as number,
    dirty_revision: row.dirty_revision as string | number | bigint,
    captured_revision: row.captured_revision as string | number | bigint,
    terminal: row.terminal as string,
    closure_state: row.closure_state as string,
    closure_immediate: row.closure_immediate as string | null,
    current_target: row.current_target as string | null,
    source_revision: row.source_revision as string | number | bigint,
    closure_enrollment: row.closure_enrollment as string | null,
    closure_generation: row.closure_generation as string | null,
    closure_incarnation: row.closure_incarnation as string | null,
    closure_install_transaction: row.closure_install_transaction as string | null,
    closure_registration_transaction: row.closure_registration_transaction as string | null,
    closure_export_transaction: row.closure_export_transaction as string | null,
  };
}

function sortSubjects(rows: readonly SubjectDisclosure[]): SubjectDisclosure[] {
  return [...rows].sort((left, right) => left.subject_id.localeCompare(right.subject_id));
}

export { identityRatingReviewEvidence };

function requestsFor(sourceIdentities: readonly string[], routes: readonly number[]): IdentityMappingRequest[] {
  return sourceIdentities.map((original, index) => ({ original, sourceHome: partitionOf(routes[index]!) }));
}

async function sourcePhase(
  client: Queryable,
  sourceIdentities: readonly string[],
  routes: readonly number[],
  home: number,
) {
  const indices = routes.flatMap((route, index) => (partitionOf(route) === home ? [index] : []));
  const ownerResult = await client.query(owners.sql, [[home]]);
  const sourceResult = await client.query(sources.sql, [
    indices.map((index) => sourceIdentities[index]),
    indices.map((index) => routes[index]),
  ]);
  const disclosureResult = await client.query(disclosure.sql, [
    indices.map((index) => sourceIdentities[index]),
    indices.map((index) => routes[index]),
  ]);
  return {
    owners: ownerResult.rows as unknown as IdentityOwnerEvidence[],
    sources: sourceResult.rows.map(selectedSourceEvidence),
    subjects: disclosureResult.rows as unknown as SubjectDisclosure[],
  };
}

async function controlPhase(
  client: Queryable,
  locators: readonly IdentityRatingControlLocator[],
  sourceRows: readonly IdentitySourceEvidence[],
  snapshotOwners?: readonly IdentityOwnerEvidence[],
) {
  if (!locators.length) return { owners: [], pending: [], current: [] };
  const homes = [...new Set(locators.map((row) => row.partition))].sort((a, b) => a - b);
  const ownersRows: IdentityOwnerEvidence[] = [];
  const pendingRows: IdentityPendingEvidence[] = [];
  const currentRows: IdentityControlEvidence[] = [];
  for (const home of homes) {
    const controlKeys = locators.filter((row) => row.partition === home);
    const pairs = sourceRows
      .filter((row) => row.control_partition === home && row.control_group !== null && row.original !== null)
      .map((row) => ({ partition: home, terminal: row.control_group!, original: row.original! }))
      .sort(
        (left, right) => left.terminal.localeCompare(right.terminal) || left.original.localeCompare(right.original),
      );
    const homeOwners = snapshotOwners
      ? snapshotOwners.filter((owner) => owner.partition_no === home)
      : ((await client.query(owners.sql, [[home]])).rows as unknown as IdentityOwnerEvidence[]);
    const pendingResult = await client.query(pending.sql, [
      controlKeys.map(() => home),
      controlKeys.map((row) => row.group),
    ]);
    const currentResult = await client.query(current.sql, [
      pairs.map((row) => row.partition),
      pairs.map((row) => row.terminal),
      pairs.map((row) => row.original),
    ]);
    ownersRows.push(...homeOwners);
    pendingRows.push(...pendingResult.rows.map(selectedPendingEvidence));
    currentRows.push(...currentResult.rows.map(selectedControlEvidence));
  }
  return { owners: ownersRows, pending: pendingRows, current: currentRows };
}

function assembleEvidence(
  source: Awaited<ReturnType<typeof sourcePhase>>,
  control: Awaited<ReturnType<typeof controlPhase>>,
): IdentityRatingNativeEvidence {
  const mapping = sortedEvidence({
    sourceOwners: source.owners,
    sourceRows: source.sources,
    controlOwners: control.owners,
    pendingRows: control.pending,
    currentRows: control.current,
  });
  return { mapping, subjects: sortSubjects(source.subjects), controlLocators: controlLocatorsOf(source.sources) };
}

function identityReviewFromEvidence(
  requestedOriginalId: string,
  canonicalTerminalId: string,
  sourceIdentities: readonly string[],
  sourceHomes: readonly number[],
  evidence: IdentityRatingNativeEvidence,
): IdentityRatingReviewResult {
  return classifyRatingReview(
    requestedOriginalId,
    canonicalTerminalId,
    sourceIdentities,
    sourceHomes,
    evidence,
    requestsFor(
      sourceIdentities,
      sourceIdentities.map((id) => routeOf(id)!),
    ),
  );
}

async function readIdentityRatingReviewWith(
  capabilities: NativeIdentityCapabilities,
  pool: Pool,
  input: Readonly<{ requestedOriginalId: string; canonicalTerminalId: string; deadline: number }>,
): Promise<IdentityRatingReviewResult> {
  const sourceIdentities =
    input.requestedOriginalId === input.canonicalTerminalId
      ? [input.requestedOriginalId]
      : [input.requestedOriginalId, input.canonicalTerminalId];
  if (sourceIdentities.length > IDENTITY_RATING_REVIEW_MAX_KEYS)
    return { state: 'unavailable', reason: 'control-limit' };
  const routes = sourceIdentities.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Rating identity review requires native routed identities');
    return route;
  });
  const sourceHomes = [...new Set(routes.map(partitionOf))].sort((a, b) => a - b);
  if (sourceHomes.length > IDENTITY_RATING_REVIEW_MAX_KEYS) return { state: 'unavailable', reason: 'control-limit' };
  async function collect(): Promise<IdentityRatingNativeEvidence> {
    const source = {
      owners: [] as IdentityOwnerEvidence[],
      sources: [] as IdentitySourceEvidence[],
      subjects: [] as SubjectDisclosure[],
    };
    for (const home of sourceHomes) {
      const part = await capabilities.read.withReadTransaction(
        pool,
        (client) => sourcePhase(client, sourceIdentities, routes, home),
        input.deadline,
      );
      source.owners.push(...part.owners);
      source.sources.push(...part.sources);
      source.subjects.push(...part.subjects);
    }
    const locators = controlLocatorsOf(source.sources);
    if (locators.length > IDENTITY_RATING_REVIEW_MAX_CONTROL_LOCATORS)
      return assembleEvidence(source, { owners: [], pending: [], current: [] });
    const controls = {
      owners: [] as IdentityOwnerEvidence[],
      pending: [] as IdentityPendingEvidence[],
      current: [] as IdentityControlEvidence[],
    };
    for (const home of [...new Set(locators.map((row) => row.partition))].sort((a, b) => a - b)) {
      const part = await capabilities.read.withReadTransaction(
        pool,
        (client) =>
          controlPhase(
            client,
            locators.filter((row) => row.partition === home),
            source.sources,
          ),
        input.deadline,
      );
      controls.owners.push(...part.owners);
      controls.pending.push(...part.pending);
      controls.current.push(...part.current);
    }
    return assembleEvidence(source, controls);
  }
  const first = await collect();
  const last = await collect();
  if (identityRatingReviewEvidence(first) !== identityRatingReviewEvidence(last))
    return { state: 'unavailable', reason: 'changed-during-read' };
  return identityReviewFromEvidence(
    input.requestedOriginalId,
    input.canonicalTerminalId,
    sourceIdentities,
    sourceHomes,
    last,
  );
}

/** One bounded reread on the caller's original command connection after its native home lock. */
export async function readIdentityRatingEvidenceInTransaction(
  client: Queryable,
  input: Readonly<{ sourceIdentities: readonly string[]; commandHome: number }>,
): Promise<
  Readonly<{ state: 'ready'; evidence: IdentityRatingNativeEvidence }> | Readonly<{ state: 'foreign-control' }>
> {
  const sourceIdentities = [...input.sourceIdentities];
  if (sourceIdentities.length < 1 || sourceIdentities.length > IDENTITY_RATING_REVIEW_MAX_KEYS)
    throw new RangeError('Identity rating review must contain one or two exact source keys');
  const routes = sourceIdentities.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Rating identity review requires native routed identities');
    if (partitionOf(route) !== input.commandHome) return null;
    return route;
  });
  if (routes.some((route) => route === null)) return { state: 'foreign-control' };
  const exactRoutes = routes as number[];
  const sourceHomes = [...new Set(exactRoutes.map(partitionOf))];
  if (sourceHomes.length !== 1 || sourceHomes[0] !== input.commandHome) return { state: 'foreign-control' };
  const source = await sourcePhase(client, sourceIdentities, exactRoutes, input.commandHome);
  const locators = controlLocatorsOf(source.sources);
  if (
    locators.length > IDENTITY_RATING_REVIEW_MAX_CONTROL_LOCATORS ||
    locators.some((row) => row.partition !== input.commandHome)
  )
    return { state: 'foreign-control' };
  const control = await controlPhase(client, locators, source.sources);
  return { state: 'ready', evidence: assembleEvidence(source, control) };
}

export const IDENTITY_RATING_REPAIR_MAX_ORIGINALS = 64;

export type IdentityRepairEvidence =
  | Readonly<{ state: 'empty' }>
  | Readonly<{ state: 'ready'; requests: IdentityMappingRequest[]; evidence: IdentityMappingEvidence }>
  | Readonly<{
      state: 'split';
      foreignHomes: readonly number[];
      local: Readonly<{ requests: IdentityMappingRequest[]; evidence: IdentityMappingEvidence }> | null;
    }>;

/** Repair evidence on the caller's locked command connection. Up to 64 originals. */
export async function readIdentityRepairEvidenceInTransaction(
  client: Queryable,
  input: Readonly<{ originals: readonly string[]; commandHome: number }>,
): Promise<IdentityRepairEvidence> {
  const originals = [...input.originals];
  if (originals.length > IDENTITY_RATING_REPAIR_MAX_ORIGINALS)
    throw new RangeError('Identity rating repair page must contain at most 64 originals');
  if (!originals.length) return { state: 'empty' };
  const localOriginals: string[] = [];
  const localRoutes: number[] = [];
  const foreignHomes: number[] = [];
  for (const original of originals) {
    const route = routeOf(original);
    if (route === null) throw new TypeError('Identity rating repair requires native routed identities');
    const home = partitionOf(route);
    if (home !== input.commandHome) foreignHomes.push(home);
    else {
      localOriginals.push(original);
      localRoutes.push(route);
    }
  }
  const uniqueForeign = [...new Set(foreignHomes)].sort((left, right) => left - right);
  if (!localOriginals.length)
    return uniqueForeign.length ? { state: 'split', foreignHomes: uniqueForeign, local: null } : { state: 'empty' };
  const ownerResult = await client.query(owners.sql, [[input.commandHome]]);
  const sourceRows = (await client.query(sources.sql, [localOriginals, localRoutes])).rows.map(selectedSourceEvidence);
  const locators = controlLocatorsOf(sourceRows);
  const foreignControls = locators
    .filter((locator) => locator.partition !== input.commandHome)
    .map((row) => row.partition);
  const localLocators = locators.filter((locator) => locator.partition === input.commandHome);
  const control = await controlPhase(client, localLocators, sourceRows);
  const evidence = sortedEvidence({
    sourceOwners: ownerResult.rows as unknown as IdentityOwnerEvidence[],
    sourceRows,
    controlOwners: control.owners,
    pendingRows: control.pending,
    currentRows: control.current,
  });
  const requests = localOriginals.map((original) => ({ original, sourceHome: input.commandHome }));
  const homes = [...new Set([...uniqueForeign, ...foreignControls])].sort((left, right) => left - right);
  if (!homes.length && control.owners.every((owner) => owner.partition_no === input.commandHome))
    return { state: 'ready', requests, evidence };
  return { state: 'split', foreignHomes: homes, local: { requests, evidence } };
}

/** Pure classifier reused by the transaction participant after it has acquired the native owner fence. */
export function classifyIdentityRatingReviewEvidence(
  requestedOriginalId: string,
  canonicalTerminalId: string,
  sourceIdentities: readonly string[],
  sourceHomes: readonly number[],
  evidence: IdentityRatingNativeEvidence,
): IdentityRatingReviewResult {
  return identityReviewFromEvidence(requestedOriginalId, canonicalTerminalId, sourceIdentities, sourceHomes, evidence);
}

/** The caller owns a physical pool serving all source and control homes for this read. */
export type IdentityMappingReadOptions = Readonly<{ coLocatedHomes?: boolean }>;

function mappingRoutes(originals: readonly string[]) {
  if (originals.length > 100) throw new RangeError('Identity page must contain at most 100 originals');
  return originals.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Identity original must be a native routed ID');
    return route;
  });
}

function physicalMappingPage(
  originals: readonly string[],
  sourceHomes: ReadonlySet<number>,
  job: IdentityJobRef | undefined,
  singleStatement: boolean,
  capture?: (evidence: IdentityMappingEvidence) => void,
  selfPrefix?: number,
) {
  const keys = [...new Set(originals)];
  const exactRoutes = keys.map((id) => routeOf(id)!);
  return async (client: Pick<PoolClient, 'query'>) => {
    const page =
      singleStatement && !job
        ? await readReleasedMappingPage(client, keys, exactRoutes, sourceHomes, false, selfPrefix)
        : await readIdentityMappingsInSnapshot(client, keys, job);
    if (singleStatement && !job) capture?.(page.evidence);
    // The prefix reader only accepts distinct inputs in their exact result order.
    if (selfPrefix !== undefined) return { basis: comparableIdentityEvidence(page.evidence), mappings: page.mappings };
    const mapped = new Map(keys.map((key, i) => [key, page.mappings[i]!]));
    return { basis: comparableIdentityEvidence(page.evidence), mappings: originals.map((id) => mapped.get(id)!) };
  };
}

function physicalMappingReader(
  capabilities: NativeIdentityCapabilities,
  pool: Pool,
  originals: readonly string[],
  sourceHomes: ReadonlySet<number>,
  deadline: number,
  singleHome = false,
  selfPrefix?: number,
) {
  const physicalSnapshot = capabilities.read.withPhysicalReadSnapshot;
  if (!physicalSnapshot || !sourceHomes.size || (!singleHome && sourceHomes.size === 1)) return;
  const job = identitySourceSupportJob();
  const statement = !job && capabilities.read.withReadStatement;
  const read = physicalMappingPage(originals, sourceHomes, job, Boolean(statement), undefined, selfPrefix);
  return () => (statement || physicalSnapshot)(pool, read, deadline);
}

/** The list owner has one physical read-only snapshot for these original and control homes. */
export async function observeListIdentityMappingsInSnapshot(
  client: Pick<PoolClient, 'query'>,
  originals: readonly string[],
  capture?: (evidence: IdentityMappingEvidence) => void,
) {
  const routes = mappingRoutes(originals);
  if (!routes.length) return { basis: null, mappings: [] as IdentityMapping[] };
  return physicalMappingPage(
    originals,
    new Set(routes.map(partitionOf)),
    identitySourceSupportJob(),
    true,
    capture,
  )(client);
}

/** Read the union once and return the same evidence each original group would have observed. */
export async function observeListIdentityMappingGroupsInSnapshot(
  client: Pick<PoolClient, 'query'>,
  groups: readonly (readonly string[])[],
) {
  if (identitySourceSupportJob()) return;
  const combined = [...new Set(groups.flat())];
  if (!combined.length) return groups.map(() => ({ basis: null, mappings: [] as IdentityMapping[] }));
  let evidence: IdentityMappingEvidence | undefined;
  const all = await observeListIdentityMappingsInSnapshot(client, combined, (value) => {
    evidence = value;
  });
  if (!evidence) return;
  const captured = evidence;
  const byId = new Map(combined.map((id, index) => [id, all.mappings[index]!]));
  return groups.map((ids) => {
    if (!ids.length) return { basis: null, mappings: [] as IdentityMapping[] };
    const requested = new Set(ids);
    const sourceHomes = new Set(ids.map((id) => partitionOf(routeOf(id)!)));
    const sourceRows = captured.sourceRows.filter(({ subject_id }) => requested.has(subject_id));
    const controlHomes = new Set(
      sourceRows.flatMap(({ original, control_partition, control_group }) =>
        original && control_group && control_partition !== null ? [control_partition] : [],
      ),
    );
    // The Source lookup matches mapping.original to subject_id. Group points
    // retain that exact original even when several keys share one terminal.
    const currentRows = captured.currentRows.filter(({ requested_original }) => requested.has(requested_original));
    const bindings = new Set(currentRows.map(({ partition_no, terminal }) => `${partition_no}/${terminal}`));
    const basis = comparableIdentityEvidence({
      sourceOwners: captured.sourceOwners.filter(({ partition_no }) => sourceHomes.has(partition_no)),
      sourceRows,
      controlOwners: captured.controlOwners.filter(({ partition_no }) => controlHomes.has(partition_no)),
      pendingRows: captured.pendingRows.filter(({ partition_no, terminal }) =>
        bindings.has(`${partition_no}/${terminal}`),
      ),
      currentRows,
    });
    return { basis, mappings: ids.map((id) => byId.get(id)!) };
  });
}

/** One observation for a caller that compares complete native evidence again before publication. */
export async function observeIdentityMappingsForRecheck(pool: Pool, originals: readonly string[]) {
  const capabilities = nativeIdentityCapabilities();
  const routes = mappingRoutes(originals);
  const observe = physicalMappingReader(
    capabilities,
    pool,
    originals,
    new Set(routes.map(partitionOf)),
    capabilities.read.requestDeadline(),
    true,
  );
  if (observe) return observe();
  return { basis: null, mappings: await readIdentityMappingsWith(capabilities, pool, originals) };
}

/** Seek a page and its lookahead. Redirects require the whole window, including later terminals. */
export async function readIdentityMappingWindow(pool: Pool, originals: readonly string[], width: number) {
  if (
    !Number.isInteger(width) ||
    width < 1 ||
    width >= originals.length ||
    new Set(originals).size !== originals.length
  )
    throw new RangeError('An identity prefix requires distinct originals and a retained suffix');
  return readIdentityMappingsWith(nativeIdentityCapabilities(), pool, originals, { coLocatedHomes: true }, width);
}

async function readIdentityMappingsWith(
  capabilities: NativeIdentityCapabilities,
  pool: Pool,
  originals: readonly string[],
  options?: IdentityMappingReadOptions,
  selfPrefix?: number,
): Promise<IdentityMapping[]> {
  const routes = mappingRoutes(originals);
  if (!routes.length) return [];
  const deadline = capabilities.read.requestDeadline();
  const sourceHomes = new Set(routes.map(partitionOf));
  const observe =
    options?.coLocatedHomes &&
    physicalMappingReader(capabilities, pool, originals, sourceHomes, deadline, false, selfPrefix);
  if (observe) {
    const first = await observe();
    const last = await observe();
    if (first.mappings.length !== last.mappings.length || first.basis !== last.basis)
      return originals.map(() => ({ state: 'unavailable', reason: 'bootstrap' }));
    return last.mappings;
  }
  async function collect() {
    const sourceOwners: IdentityOwnerEvidence[] = [],
      sourceRows: IdentitySourceEvidence[] = [];
    const controlOwners: IdentityOwnerEvidence[] = [],
      pendingRows: IdentityPendingEvidence[] = [],
      currentRows: IdentityControlEvidence[] = [];
    const localStatement = capabilities.read.withReadStatement;
    let foreignControl = false;
    for (const home of sourceHomes) {
      const indices = routes.flatMap((route, index) => (partitionOf(route) === home ? [index] : []));
      if (localStatement) {
        const localKeys = new Map(indices.map((index) => [originals[index]!, routes[index]!]));
        const result = await localStatement(
          pool,
          (tx) =>
            tx.query({
              name: 'semantic_identity_home_mappings_v2',
              text: homeMappings.sql,
              values: [home, [...localKeys.keys()], [...localKeys.values()]],
            }),
          deadline,
        );
        const first = result.rows[0];
        if (!first) throw new Error('Missing native identity home observation');
        const owner =
          first.native_home === null
            ? undefined
            : {
                partition_no: first.native_home,
                epoch: first.native_epoch,
                position: first.native_position,
                write_state: first.native_state,
              };
        if (owner) sourceOwners.push(owner);
        let localControl = false;
        const localClaims = new Map<string, IdentityPendingEvidence>();
        for (const {
          native_home,
          native_epoch,
          native_position,
          native_state,
          native_current,
          ...source
        } of result.rows) {
          if (!source.subject_id) continue;
          sourceRows.push(source as IdentitySourceEvidence);
          if (!source.original || source.control_partition === null || !source.control_group) continue;
          if (source.control_partition !== home) {
            foreignControl = true;
            continue;
          }
          localControl = true;
          if (native_current) {
            currentRows.push(selectedControlEvidence(native_current));
            localClaims.set(source.control_group, selectedPendingEvidence(native_current));
          }
        }
        if (localControl && owner) controlOwners.push(owner);
        pendingRows.push(...localClaims.values());
        continue;
      }
      const local = await capabilities.read.withReadTransaction(
        pool,
        async (tx) => {
          sourceOwners.push(...(await tx.query(owners.sql, [[home]])).rows);
          sourceRows.push(
            ...(
              await tx.query(sources.sql, [
                indices.map((index) => originals[index]),
                indices.map((index) => routes[index]),
              ])
            ).rows,
          );
          if (sourceHomes.size !== 1) return null;
          const locators = controlLocatorsOf(sourceRows);
          if (locators.some((key) => key.partition !== home)) return null;
          // All evidence, including any missing owner or pending claim, comes
          // from this one RR snapshot. No home was released between reads.
          return controlPhase(tx, locators, sourceRows, sourceOwners);
        },
        deadline,
      );
      if (local)
        return {
          singleSnapshot: true,
          evidence: {
            sourceOwners,
            sourceRows,
            controlOwners: local.owners,
            pendingRows: local.pending,
            currentRows: local.current,
          },
        };
    }
    if (localStatement && !foreignControl)
      return {
        singleSnapshot: sourceHomes.size === 1,
        evidence: { sourceOwners, sourceRows, controlOwners, pendingRows, currentRows },
      };
    // A foreign mapping may share a group with another original. Reread each control at its own
    // home in the original phase order, including every local control, before double collection.
    controlOwners.length = 0;
    pendingRows.length = 0;
    currentRows.length = 0;
    const available = sourceRows.filter((row) => row.original && row.control_partition !== null && row.control_group);
    for (const home of new Set(available.map((row) => row.control_partition!))) {
      const group = available.filter((row) => row.control_partition === home);
      const control = await capabilities.read.withReadTransaction(
        pool,
        (tx) => controlPhase(tx, controlLocatorsOf(group), group),
        deadline,
      );
      controlOwners.push(...control.owners);
      pendingRows.push(...control.pending);
      currentRows.push(...control.current);
    }
    return { singleSnapshot: false, evidence: { sourceOwners, sourceRows, controlOwners, pendingRows, currentRows } };
  }
  let collected = await collect();
  if (!collected.singleSnapshot) {
    const first = collected.evidence;
    collected = await collect();
    if (comparableIdentityEvidence(first) !== comparableIdentityEvidence(collected.evidence))
      return originals.map(() => ({ state: 'unavailable', reason: 'bootstrap' }));
  }
  return classifyIdentityMappings(requestsFor(originals, routes), collected.evidence, identitySourceSupportJob());
}

/** The caller owns one repeatable-read snapshot of the physical pool. Read the
 * same full native keys as ordinary mapping without opening another checkout
 * or admitting a pending job's unpublished mappings. Observed owners must have
 * been read in this same snapshot. */
export async function readReleasedIdentityMappingsInSnapshot(
  client: Queryable,
  originals: readonly string[],
  observedOwners?: ReadonlyMap<number, Partition>,
) {
  return readIdentityMappingsInSnapshot(client, originals, undefined, observedOwners);
}

/** The caller owns one snapshot of the physical pool that serves the source and control homes. */
export async function readReleasedIdentityMappingPointInSnapshot(
  client: Pick<PoolClient, 'query'>,
  original: string,
  withDirectScope = false,
) {
  const routes = mappingRoutes([original]);
  return readReleasedMappingPage(client, [original], routes, new Set(routes.map(partitionOf)), withDirectScope);
}

/** Recheck the exact admitted job on the caller's same-Pool support snapshot. */
export async function readIdentitySupportMappingsInSnapshot(
  client: Queryable,
  originals: readonly string[],
  job: IdentityJobRef,
  observedOwners?: ReadonlyMap<number, Partition>,
) {
  return (await readIdentityMappingsInSnapshot(client, originals, job, observedOwners)).mappings;
}

async function readIdentityMappingsInSnapshot(
  client: Queryable,
  originals: readonly string[],
  job?: IdentityJobRef,
  observedOwners?: ReadonlyMap<number, Partition>,
) {
  if (originals.length > 100) throw new RangeError('Identity page must contain at most 100 originals');
  const routes = originals.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Identity original must be a native routed ID');
    return route;
  });
  const sourceRows = (await client.query(sources.sql, [[...originals], routes])).rows.map(selectedSourceEvidence);
  const controlRows = sourceRows.filter((row) => row.original && row.control_partition !== null && row.control_group);
  const sourceHomes = new Set(routes.map(partitionOf));
  const controlHomes = new Set(controlRows.map((row) => row.control_partition!));
  const nativeOwners: IdentityOwnerEvidence[] = [];
  const missing: number[] = [];
  for (const partition of new Set([...sourceHomes, ...controlHomes])) {
    const owner = observedOwners?.get(partition);
    if (owner?.partitionNo !== partition) missing.push(partition);
    else
      nativeOwners.push({
        partition_no: partition,
        epoch: owner.epoch,
        position: owner.position.toString(),
        write_state: owner.writeState,
      });
  }
  if (missing.length) {
    const { rows } = await client.query(owners.sql, [missing]);
    nativeOwners.push(...(rows as IdentityOwnerEvidence[]));
  }
  // Job support admits a separately metered claim lookup. Released reads can
  // take the same claim from the group already selected for each original.
  const locators = job ? controlLocatorsOf(controlRows) : [];
  const jobClaims = locators.length
    ? (await client.query(pending.sql, [locators.map((key) => key.partition), locators.map((key) => key.group)])).rows
    : undefined;
  const groups = controlRows.length
    ? (
        await client.query(current.sql, [
          controlRows.map((row) => row.control_partition),
          controlRows.map((row) => row.control_group),
          controlRows.map((row) => row.original),
        ])
      ).rows
    : [];
  const evidence = mappingPageEvidence(sourceRows, sourceHomes, controlHomes, nativeOwners, groups, jobClaims);
  return {
    mappings: classifyIdentityMappings(requestsFor(originals, routes), evidence, job),
    evidence,
  };
}

function directIdentityScopePage() {
  // A point always has one original, one route and one source home. Keep
  // that cardinality visible when a caller prepares the whole disclosure.
  // A redirect can still add an independently proved control home.
  const point = ['ARRAY[$1::uuid]', 'ARRAY[$2::integer]', 'ARRAY[$3::integer]'] as const;
  const mapping = bindSqlOperands(pageMappings.sql.trim().replace(/;$/, ''), point);
  const subjects = identityScopeSubjects(point[0], point[1]);
  const group = identityScopeGroup('source.control_partition', 'source.terminal', 'source.epoch::bigint', point[0]);
  return `WITH mapping AS MATERIALIZED (${mapping})
    SELECT mapping.*, (SELECT json_build_object(
      'subjects', (SELECT COALESCE(json_agg(s ORDER BY s.id),'[]'::json) FROM (${subjects}) s),
      'group', (SELECT row_to_json(g) FROM (${group}) g)
    )
    FROM json_to_recordset(mapping.sources) AS source(original uuid,terminal uuid,control_partition integer,epoch text)
    WHERE source.original=$1::uuid AND source.terminal=source.original AND source.control_partition IS NOT NULL
    LIMIT 1) AS direct_scope FROM mapping`;
}

function directScopeSql() {
  return memoizedValue(directScopeSql, directIdentityScopePage);
}

// Replace only the ordered Source input. Reuse the exact owner, dirty, directory,
// pending and redirect evidence projection of the complete page.
function identityWindowQuery() {
  const source = correlateSql(mappingPrefix, { originals: '$1', routes: '$2', width: '$4' });
  const full = pageMappings.sql.trim().replace(/;$/, '');
  const evidence = full.replace(
    /semantic\.identity_epoch_mapping_sources\(\$1::uuid\[\],\s*\$2::integer\[\]\)/,
    'requested',
  );
  if (evidence === full) throw new Error('Missing native identity source');
  return `WITH requested AS MATERIALIZED (${source}), evidence AS (${evidence})
    SELECT evidence.*,(SELECT checked FROM requested LIMIT 1) AS checked FROM evidence`;
}

function windowSql() {
  return memoizedValue(windowSql, identityWindowQuery);
}

function directScopeQuery(original: string, route: number) {
  return { text: directScopeSql(), values: [original, route, partitionOf(route)] };
}

type ReleasedIdentityMappingRow = {
  checked?: number | null;
  sources: Record<string, unknown>[];
  owners: IdentityOwnerEvidence[];
  groups: Record<string, unknown>[];
  direct_scope?: { subjects: IdentityScopeSubject[]; group: IdentityScopeGroup | null } | null;
};

/** Embed the same native point evidence in another read on the owner's snapshot. */
export function prepareReleasedIdentityScopePoint(original: string) {
  const keys = [original];
  const routes = mappingRoutes(keys);
  const sourceHomes = new Set(routes.map(partitionOf));
  return {
    ...directScopeQuery(original, routes[0]!),
    decode: (row: ReleasedIdentityMappingRow) => releasedMappingObservation(row, keys, routes, sourceHomes),
  };
}

/** Each invocation observes one independent, bounded PostgreSQL statement snapshot. */
async function readReleasedMappingPage(
  client: Pick<PoolClient, 'query'>,
  keys: string[],
  exactRoutes: number[],
  sourceHomes: ReadonlySet<number>,
  withDirectScope = false,
  selfPrefix?: number,
) {
  if (withDirectScope && (keys.length !== 1 || exactRoutes.length !== 1))
    throw new TypeError('A direct identity scope requires one original');
  const {
    rows: [row],
  } = await client.query<ReleasedIdentityMappingRow>({
    ...(withDirectScope
      ? { name: 'semantic_identity_subject_scope_point_v1', ...directScopeQuery(keys[0]!, exactRoutes[0]!) }
      : selfPrefix !== undefined
        ? {
            name: 'semantic_identity_window_v1',
            text: windowSql(),
            values: [keys, exactRoutes, [...sourceHomes], selfPrefix],
          }
        : {
            name: 'semantic_identity_page_mappings_v3',
            text: pageMappings.sql,
            values: [keys, exactRoutes, [...sourceHomes]],
          }),
  });
  if (!row) throw new Error('Missing native identity page observation');
  if (selfPrefix !== undefined && row.checked === selfPrefix)
    return releasedMappingObservation(row, keys.slice(0, selfPrefix), exactRoutes, sourceHomes);
  return releasedMappingObservation(row, keys, exactRoutes, sourceHomes);
}

function releasedMappingObservation(
  row: ReleasedIdentityMappingRow,
  keys: string[],
  exactRoutes: number[],
  sourceHomes: ReadonlySet<number>,
) {
  const sourceRows = row.sources.map(selectedSourceEvidence);
  const controlHomes = new Set(
    sourceRows.flatMap((value) =>
      value.original && value.control_group && value.control_partition !== null ? [value.control_partition] : [],
    ),
  );
  const evidence = mappingPageEvidence(sourceRows, sourceHomes, controlHomes, row.owners, row.groups);
  return {
    evidence,
    mappings: classifyIdentityMappings(requestsFor(keys, exactRoutes), evidence),
    ...(row.direct_scope && { directScope: row.direct_scope }),
  };
}

function mappingPageEvidence(
  sourceRows: IdentitySourceEvidence[],
  sourceHomes: ReadonlySet<number>,
  controlHomes: ReadonlySet<number>,
  nativeOwners: IdentityOwnerEvidence[],
  groups: Record<string, unknown>[],
  claimsFrom = groups,
): IdentityMappingEvidence {
  const currentRows = groups.map(selectedControlEvidence);
  const claims = new Map<string, IdentityPendingEvidence>();
  for (const row of claimsFrom) {
    const claim = selectedPendingEvidence(row);
    claims.set(`${claim.partition_no}/${claim.terminal}`, claim);
  }
  const pendingRows = [...claims.values()];
  return sortedEvidence({
    sourceOwners: nativeOwners.filter((row) => sourceHomes.has(row.partition_no)),
    sourceRows,
    controlOwners: nativeOwners.filter((row) => controlHomes.has(row.partition_no)),
    pendingRows,
    currentRows,
  });
}

/** One keyed selection in the captured generation, independent of presentation visibility. */
export async function selectIdentityEpochRemainder(
  tx: CommandTransaction,
  intent: IdentityIntent,
  input: { partition_no: number; terminal: string; generation: string },
): Promise<string | null> {
  if (intent.kind === 'merge' || input.terminal !== intent.original) return null;
  return (
    (await tx.query(selectRemainder.sql, [input.partition_no, input.generation, intent.original])).rows[0]?.original ??
    null
  );
}

/** Native structural tuple. Generation/pending remain Semantic's identity authority. */
export type HomeIdentity = Readonly<{
  partition: number;
  epoch: number;
  home: string;
  generation: bigint;
  pending: bigint;
}>;
export type IdentityBasis = Readonly<{ digest: string }>;
export type BasisRead = { state: 'ready'; basis: IdentityBasis } | { state: 'not_ready' };

type HomeRow = {
  partition_no: number;
  epoch: number;
  node: string;
  write_state: string;
  moved_to: string | null;
  generation: string;
  pending: string;
};

function homeFrom(row: HomeRow | undefined, partition: number): HomeIdentity {
  if (row?.write_state === 'moved') throw new CommandUnavailableError('moved', partition, row.moved_to);
  if (row?.write_state === 'fenced') throw new CommandUnavailableError('fenced', partition);
  if (!row || row.write_state !== 'active') throw new CommandUnavailableError('deadline', partition);
  return {
    partition,
    epoch: row.epoch,
    home: row.node,
    generation: BigInt(row.generation),
    pending: BigInt(row.pending),
  };
}

export async function readIdentityHome(client: PoolClient, partition: number): Promise<HomeIdentity> {
  if (!Number.isInteger(partition) || partition < 0 || partition >= 4096) throw new RangeError('Invalid identity home');
  const result = await client.query<HomeRow>(
    `SELECT partition_no,epoch,node,write_state,moved_to,(generation+birth_revision)::text AS generation,pending::text
     FROM semantic.identity_home WHERE partition_no=$1 AND (write_state<>'active' OR control_epoch IS NOT NULL)`,
    [partition],
  );
  return homeFrom(result.rows[0], partition);
}

export type IdentityBasisReadOptions = { deadline: number; freshSearch?: boolean };

async function readIdentityBasisWith(
  capabilities: NativeIdentityCapabilities,
  collect: ReturnType<typeof createIdentityBasisObserver>,
  pool: Pool,
  options: IdentityBasisReadOptions,
): Promise<BasisRead> {
  const { deadline } = options;
  // Each ordered vector comes from a single statement snapshot. Keep the two observations independent.
  const observe = capabilities.read.withReadStatement ?? capabilities.read.withReadTransaction;
  try {
    requireAccessDeadline(deadline);
    const read = (client: PoolClient) => collect(pool, client);
    const first = await withRequestDeadline(deadline, () => observe(pool, read, deadline));
    requireAccessDeadline(deadline);
    const second = await withRequestDeadline(deadline, () => observe(pool, read, deadline));
    requireAccessDeadline(deadline);
    if (!first || !second) return { state: 'not_ready' };
    const witness = options.freshSearch ? 'structural' : 'basis';
    if (first[witness] !== second[witness]) return { state: 'not_ready' };
    return { state: 'ready', basis: { digest: second.basis } };
  } catch (error) {
    // Cleanup can outlast the deadline after the transaction has already selected its failure.
    throwAccessUnavailable(error);
    throw error;
  }
}

const readersByCapabilities = new WeakMap<NativeIdentityCapabilities, IdentityNativeReaders>();

/** Mapping, rating-review and basis readers closed over one native read capability. */
export function createIdentityReaders(capabilities: NativeIdentityCapabilities): IdentityNativeReaders {
  const cached = readersByCapabilities.get(capabilities);
  if (cached) return cached;
  const collect = createIdentityBasisObserver();
  const readers: IdentityNativeReaders = Object.freeze({
    readIdentityMappings: (pool: Pool, originals: readonly string[], options?: IdentityMappingReadOptions) =>
      readIdentityMappingsWith(capabilities, pool, originals, options),
    readIdentityRatingReview: (
      pool: Pool,
      input: Readonly<{ requestedOriginalId: string; canonicalTerminalId: string; deadline: number }>,
    ) => readIdentityRatingReviewWith(capabilities, pool, input),
    readIdentityRatingEvidenceInTransaction,
    readIdentityRepairEvidenceInTransaction,
    readIdentityBasis: (pool: Pool, options: IdentityBasisReadOptions) =>
      readIdentityBasisWith(capabilities, collect, pool, options),
    readIdentityHome,
  });
  readersByCapabilities.set(capabilities, readers);
  return readers;
}

function defaultReaders() {
  return createIdentityReaders(nativeIdentityCapabilities());
}

export async function readIdentityRatingReview(
  pool: Pool,
  input: Readonly<{ requestedOriginalId: string; canonicalTerminalId: string; deadline: number }>,
): Promise<IdentityRatingReviewResult> {
  return defaultReaders().readIdentityRatingReview(pool, input);
}

export async function readIdentityMappings(
  pool: Pool,
  originals: readonly string[],
  options?: IdentityMappingReadOptions,
): Promise<IdentityMapping[]> {
  return defaultReaders().readIdentityMappings(pool, originals, options);
}

export async function readIdentityBasis(pool: Pool, options: IdentityBasisReadOptions): Promise<BasisRead> {
  return defaultReaders().readIdentityBasis(pool, options);
}

/** One original through the same bounded producer and current native capability set. */
export async function readIdentityMapping(pool: Pool, original: string): Promise<IdentityMapping> {
  return (await readIdentityMappings(pool, [original]))[0]!;
}
