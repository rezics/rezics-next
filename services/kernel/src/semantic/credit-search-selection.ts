import { readBookIndexOpening } from './book-index-opening.ts';
import type { Release } from '@rezics/definitions';
import type { Pool, PoolClient } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery, preparedStatementClient } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { CreditSearchQualifier } from '../search/credit-search.ts';
import { BOOK_INDEX_COHORT_WIDTH } from '../search/contract/indexing.ts';
import { hasVerifiedReleaseDigest, readBaseReleases, readRelease } from './definition-release-read.ts';
import { withoutFencedEntries } from './fences.ts';
import { workCreditProperties, workDirections } from './list-presentation-work-context.ts';
import { semanticCopyWorkApplication } from './copy-work-application.ts';
import { indexedStatement } from './scope-leaf-selection.ts';
import { currentReadSnapshot, withReadStatement, withSingleStatementObservation } from './read.ts';
import {
  ZERO_UUID,
  emptySelectionObservationOf,
  installedLimits,
  isRecord,
  observationOf,
  sortQualifiers,
  type CreditCursor,
  type CreditSearchCeilings,
  type WorkCut,
  type WorkHeader,
} from './credit-search-cut.ts';
import { readPartition } from '../partition/partition.ts';
import { inSearchSnapshot, readSearchCanonicalGeneration, type SubjectRow } from './search-snapshot.ts';
import { readRelationHeadersOnSnapshot } from './search-relations.ts';
import readPosition from './search-source-position.sql';
import readSubjects from './search-source-subjects.sql';
import rebuildSelection from './search-selected-rebuild.sql';
import readCreditPage from './credit-search-page.sql';
import readNonemptyCreditKeys from './credit-search-empty-keys.sql';
import closeEmptyBookCredit from './credit-search-empty-book-close.sql';
import readCreditStatement from './credit-search-statement.sql';

export type SelectedCredit = {
  route: number;
  subject_id: string;
  slot_id: string;
  candidate_id: string;
  property: string;
  rank: 'normal' | 'preferred';
  ordinal: number;
  revision: number;
  body: unknown;
  release: string;
  source: unknown;
  relation: boolean;
  compact: boolean;
  eligible: boolean | null;
};

export type ParsedCredit = Readonly<{
  row: SelectedCredit;
  targetId: string;
  qualifiers: readonly CreditSearchQualifier[];
  itemQualifierIds: readonly string[];
  overflowQualifiers: boolean;
}>;

export type CreditPlan = {
  properties: readonly string[];
  releases: Map<string, Release>;
};

export async function loadReleases(
  client: PoolClient,
  digests: readonly string[],
  globalOnly?: ReadonlySet<string>,
): Promise<Map<string, Release>> {
  const base = await readBaseReleases(client, digests);
  const releases = new Map<string, Release>();
  for (const digest of new Set(digests)) {
    const release = base.has(digest)
      ? base.get(digest)
      : await readRelease(client, digest, globalOnly?.has(digest) ? { composed: 'global' } : {});
    if (release) releases.set(digest, release);
  }
  return releases;
}

export async function workCut(pool: Pool, workId: string): Promise<WorkCut | 'unavailable' | 'moved'> {
  const route = routeOf(workId);
  if (route === null) return 'unavailable';
  const partition = partitionOf(route);
  return inSearchSnapshot(pool, async (client) => {
    const home = await readPartition(client, partition);
    if (!home) return 'unavailable';
    if (home.writeState === 'moved') return 'moved';
    const generation = await readSearchCanonicalGeneration(client);
    const rows = await readSubjects.run(client, {
      partition_no: partition,
      routes: [route],
      subject_ids: [workId],
    });
    const work = rows[0];
    if (!work) return 'unavailable';
    return { work, epoch: home.epoch, generation, ready: work.selection_ready && work.current_revision !== null };
  });
}

type EmptyCreditSelection = { id: string; route: number; observation: string; properties: readonly string[] };
const nativeBookCreditOpenings = new WeakMap<object, EmptyCreditSelection & { pool: Pool }>();

function retainEmptyBookCredit(pool: Pool, selection: EmptyCreditSelection) {
  const opening = {};
  nativeBookCreditOpenings.set(opening, { pool, ...selection });
  return opening;
}

/** Prove the released credit selection on the same snapshot as the work header. */
export async function emptyBookCreditOpening(
  pool: Pool,
  client: PoolClient,
  work: WorkHeader,
  epoch: number,
  releases: ReadonlyMap<string, Release>,
  noActiveStatements: boolean,
) {
  if (currentReadSnapshot(pool) !== client) return;
  const cut = { work, epoch, ready: work.selection_ready && work.current_revision !== null };
  if (work.type !== 'schema:Book') return;
  const empty = await emptyCreditSelections(client, partitionOf(work.route), [cut], releases, noActiveStatements);
  const selection = empty.get(work.id);
  return selection && retainEmptyBookCredit(pool, selection);
}

// The first-revision reader enumerates *all* active keys before applying a
// property plan. Keep the same independent closing proof as an ordinary Book.
type OriginalOpening = NonNullable<Awaited<ReturnType<typeof readBookIndexOpening>>> & {
  credits: ReadonlyMap<string, object>;
};

export function withOriginalBookCreditOpenings<T>(
  pool: Pool,
  ids: readonly string[],
  deadline: number,
  prepare: (client: PoolClient, packet: OriginalOpening) => Promise<T>,
) {
  return withSingleStatementObservation(
    pool,
    async (client) => {
      const packet = await readBookIndexOpening(client, ids);
      if (!packet) return;
      const { runtime, rows } = packet;
      const properties = creditSearchProperties(runtime.release, 'schema:Book', runtime.digest);
      if (!properties.length) return;
      const credits = new Map<string, object>();
      for (const work of rows) {
        if (work.selected.some((row) => properties.includes(row.property))) continue;
        credits.set(
          work.id,
          retainEmptyBookCredit(pool, {
            id: work.id,
            route: work.route,
            properties,
            observation: emptySelectionObservationOf({ work, epoch: work.epoch }),
          }),
        );
      }
      if (credits.size) return prepare(client, { ...packet, credits });
    },
    deadline,
  );
}

/** Keep each Book's admitted property plan under the original Source snapshot. */
export async function emptyBookCreditCohortOpenings(
  pool: Pool,
  client: PoolClient,
  cuts: readonly Pick<WorkCut, 'work' | 'epoch' | 'ready'>[],
  releases: ReadonlyMap<string, Release>,
) {
  if (currentReadSnapshot(pool) !== client) return new Map<string, object>();
  const selected = await emptyCreditSelections(client, null, cuts, releases);
  return new Map([...selected].map(([id, proof]) => [id, retainEmptyBookCredit(pool, proof)]));
}

function readEmptyBookCreditClose(client: PoolClient, openings: readonly EmptyCreditSelection[]) {
  const books = openings.map(({ id, route, properties }) => ({ home: partitionOf(route), route, id, properties }));
  return nativeSourceQuery(
    client,
    closeEmptyBookCredit,
    { books: jsonParameter(books) },
    { name: 'semantic_empty_book_credit_close_v3' },
  );
}

export async function confirmEmptyBookCredit(
  pool: Pool,
  partition: number,
  id: string,
  opening: object,
): Promise<boolean | undefined> {
  const native = nativeBookCreditOpenings.get(opening);
  if (!native || native.pool !== pool || native.id !== id || partitionOf(native.route) !== partition) return;
  if (currentReadSnapshot(pool)) return;
  const [current] = await withReadStatement(pool, (client) => readEmptyBookCreditClose(client, [native]));
  if (
    !current ||
    !current.no_credit_keys ||
    emptySelectionObservationOf({ work: current, epoch: current.epoch }) !== native.observation
  )
    return false;
  if (current.has_base_release) return true;
  // An immutable composed plan needs its existing native custody checks.
  return (await emptyCreditObservations(pool, partition, [id])).get(id) === native.observation;
}

export async function readBookIndexCohortHeaders(client: PoolClient, ids: readonly string[]) {
  if (!ids.length || ids.length > BOOK_INDEX_COHORT_WIDTH) return;
  const keys = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('An index cohort requires a routed Book id');
    return { id, route, home: partitionOf(route) };
  });
  if (new Set(keys.map(({ home }) => home)).size !== keys.length)
    throw new TypeError('An index cohort requires distinct homes');
  // The ordinary relation reader already observes the exact routed headers
  // and owner epochs together. Index admission additionally requires active homes.
  const observed = await readRelationHeadersOnSnapshot(
    client,
    keys,
    keys.map(({ home }) => home),
    'book-opening',
  );
  if (!observed) throw new Error('Missing Book index home observation');
  const homes = new Map(
    observed.owners
      .filter(({ writeState }) => writeState === 'active')
      .map((home) => [home.partitionNo, { ...home, position: BigInt(home.position) }]),
  );
  const admitted = keys.filter(({ home }) => homes.has(home));
  if (admitted.length === 0) return;
  const cuts = (observed.subjects as SubjectRow[])
    .filter(
      (row) =>
        homes.has(partitionOf(row.route)) &&
        row.type === 'schema:Book' &&
        row.visibility === 'visible' &&
        !row.redirect &&
        row.selection_ready &&
        row.current_revision !== null,
    )
    .map((work) => ({ work, epoch: homes.get(partitionOf(work.route))!.epoch, ready: true }));
  return { keys: admitted, homes, cuts };
}

/** Recheck all admitted Books on one current native snapshot. */
export async function confirmEmptyBookCreditCohort(pool: Pool, openings: ReadonlyMap<string, object>) {
  if (currentReadSnapshot(pool)) return;
  if (!openings.size || openings.size > BOOK_INDEX_COHORT_WIDTH) return new Set<string>();
  const expected = new Map<string, EmptyCreditSelection>();
  for (const [id, opening] of openings) {
    const native = nativeBookCreditOpenings.get(opening);
    if (native?.pool === pool && native.id === id) expected.set(id, native);
  }
  if (!expected.size || new Set([...expected.values()].map(({ route }) => partitionOf(route))).size !== expected.size)
    return new Set<string>();
  return withSingleStatementObservation(pool, async (client) => {
    // A composed release expands the entire close. Never carry even a
    // base-release sibling forward from the abandoned statement.
    const accepted = new Set<string>();
    const current = await readEmptyBookCreditClose(client, [...expected.values()]);
    const composed: string[] = [];
    for (const row of current) {
      const opening = expected.get(row.id);
      if (
        !row.active_home ||
        !row.no_credit_keys ||
        !opening ||
        emptySelectionObservationOf({ work: row, epoch: row.epoch }) !== opening.observation
      )
        continue;
      if (row.has_base_release) accepted.add(row.id);
      else composed.push(row.id);
    }
    if (composed.length) {
      // A composed release still needs its native context custody on this closing snapshot.
      const selected = await readBookIndexCohortHeaders(client, composed);
      if (!selected?.cuts.length) return accepted;
      const releases = await loadReleases(
        client,
        selected.cuts.flatMap(({ work }) => (work.currentRelease ? [work.currentRelease] : [])),
      );
      const rechecked = await emptyCreditSelections(client, null, selected.cuts, releases);
      for (const { id, observation } of rechecked.values()) {
        if (expected.get(id)?.observation === observation) accepted.add(id);
      }
    }
    return accepted;
  });
}

/** One home snapshot for the work headers, released plans and raw selected-key seeks. */
export async function emptyCreditObservations(pool: Pool, partition: number, ids: readonly string[]) {
  const empty = new Map<string, string>();
  const routes: number[] = [];
  for (const id of ids) {
    const route = routeOf(id);
    if (route === null || partitionOf(route) !== partition) return empty;
    routes.push(route);
  }
  const subjectIds = [...ids];
  const singleton = ids.length === 1;
  return inSearchSnapshot(pool, async (client) => {
    const home = await nativeSourceQuery(client, readPosition, {
      partition_no: partition,
      singleton_routes: singleton ? routes : [],
      singleton_ids: singleton ? subjectIds : [],
      observe_title_inputs: false,
    });
    if (!home || home.writeState === 'moved') return empty;
    const rows = await readSubjects.run(client, {
      partition_no: partition,
      routes,
      subject_ids: subjectIds,
    });
    const cuts = rows
      .map((work) => ({ work, epoch: home.epoch, ready: work.selection_ready && work.current_revision !== null }))
      .filter(publicWorkCut);
    const releases = await loadReleases(
      client,
      cuts.flatMap(({ work }) => (work.currentRelease ? [work.currentRelease] : [])),
    );
    const selected = await emptyCreditSelections(
      client,
      partition,
      cuts,
      releases,
      singleton && home.no_active_statements === true,
    );
    return new Map([...selected].map(([id, proof]) => [id, proof.observation]));
  });
}

/** Raw selected keys and header stamps come from the same owner snapshot. */
async function emptyCreditSelections(
  client: PoolClient,
  partition: number | null,
  candidates: readonly Pick<WorkCut, 'work' | 'epoch' | 'ready'>[],
  releases: ReadonlyMap<string, Release>,
  noActiveStatements = false,
) {
  const empty = new Map<string, EmptyCreditSelection>();
  const cuts = candidates.filter(publicWorkCut);
  const plans = new Map<Release, Map<string, string[]>>();
  const requests = [];
  for (const cut of cuts) {
    const { work } = cut;
    const release = work.currentRelease && releases.get(work.currentRelease);
    if (!release) continue;
    let types = plans.get(release);
    if (!types) plans.set(release, (types = new Map()));
    let properties = types.get(work.type);
    if (!properties) {
      properties = [...creditSearchProperties(release, work.type, work.currentRelease)];
      types.set(work.type, properties);
    }
    if (!properties.length) continue;
    requests.push({ route: work.route, subject_id: work.id, properties });
    empty.set(work.id, { id: work.id, route: work.route, properties, observation: emptySelectionObservationOf(cut) });
  }
  // Both this snapshot's witness and the property-specific seek require an active selection.
  if (requests.length && !noActiveStatements) {
    const nonempty = await readNonemptyCreditKeys.run(
      partition === null
        ? preparedStatementClient(
            client,
            readNonemptyCreditKeys['~standard'].query.text,
            'semantic_book_cohort_credit_keys_v1',
          )
        : client,
      { partition_no: partition, requests },
    );
    for (const { id } of nonempty) {
      if (id === null) return new Map<string, EmptyCreditSelection>();
      empty.delete(id);
    }
  }
  return empty;
}

export async function resumeSelection(pool: Pool, work: WorkHeader): Promise<void> {
  await rebuildSelection.run(pool, { route: work.route, subject_id: work.id });
}

export async function creditPlan(pool: Pool, work: WorkHeader): Promise<CreditPlan | 'unsupported'> {
  const digest = work.currentRelease;
  if (!digest) return 'unsupported';
  const releases = await inSearchSnapshot(pool, async (client) => loadReleases(client, [digest]));
  const release = releases.get(digest);
  if (!release) return 'unsupported';
  const properties = creditSearchProperties(release, work.type, work.currentRelease);
  if (!properties.length) return 'unsupported';
  return { properties, releases };
}

export function creditSearchProperties(release: Release, type: string, digest?: string | null): readonly string[] {
  const verified = digest != null && hasVerifiedReleaseDigest(release, digest);
  const directions = workDirections(release, verified ? digest : undefined);
  return workCreditProperties(release, type, semanticCopyWorkApplication().searchEvidence, directions);
}

export async function selectedCredits(
  pool: Pool,
  work: WorkHeader,
  properties: readonly string[],
  after: CreditCursor | null,
  limit: number,
): Promise<SelectedCredit[]> {
  if (!properties.length || limit < 1) return [];
  const partition = partitionOf(work.route);
  return inSearchSnapshot(pool, async (client) => {
    const home = await readPartition(client, partition);
    if (!home || home.writeState === 'moved') return [];
    return (await readCreditPage.run(client, {
      partition_no: partition,
      route: work.route,
      subject_id: work.id,
      properties: [...properties],
      has_after: after !== null,
      after_property: after?.property ?? '',
      after_slot: after?.slot ?? ZERO_UUID,
      after_candidate: after?.candidate ?? ZERO_UUID,
      page_limit: limit,
    })) as SelectedCredit[];
  });
}

export async function exactCredit(
  pool: Pool,
  work: WorkHeader,
  property: string,
  statementId: string,
): Promise<SelectedCredit | undefined> {
  const partition = partitionOf(work.route);
  const rows = await inSearchSnapshot(pool, async (client) => {
    const home = await readPartition(client, partition);
    if (!home || home.writeState === 'moved') return [];
    return (await readCreditStatement.run(client, {
      partition_no: partition,
      route: work.route,
      subject_id: work.id,
      property,
      candidate_id: statementId,
    })) as SelectedCredit[];
  });
  return rows.length === 1 ? rows[0] : undefined;
}

export async function discloseCredits(
  pool: Pool,
  routeKey: Uint8Array | undefined,
  rows: readonly SelectedCredit[],
): Promise<SelectedCredit[]> {
  if (!routeKey || !rows.length) return [...rows];
  return inSearchSnapshot(pool, async (client) =>
    withoutFencedEntries(
      client,
      routeKey,
      rows.map((row) => ({
        ...row,
        candidate_id: row.candidate_id,
        subject_id: row.subject_id,
      })),
    ),
  );
}

export function parseCredit(row: SelectedCredit, release: Release, qualifiersPerCredit: number): ParsedCredit | null {
  if (row.eligible !== true || !isRecord(row.body)) return null;
  const statement = indexedStatement(row, release);
  if (!statement || release.properties[row.property]?.datatype !== 'wikibase-item') return null;
  if (routeOf(statement.value) === null) return null;
  const rawQualifiers = Array.isArray(row.body.qualifiers) ? row.body.qualifiers : [];
  const overflowQualifiers = rawQualifiers.length > qualifiersPerCredit;
  const qualifiers = overflowQualifiers
    ? []
    : sortQualifiers(
        (statement.qualifiers ?? []).map((qualifier) => ({ property: qualifier.property, value: qualifier.value })),
      );
  // Normalization must not turn a partially representable credit into an unqualified statement.
  if (!overflowQualifiers && qualifiers.length !== rawQualifiers.length) return null;
  const itemQualifierIds = [
    ...new Set(
      qualifiers
        .filter((qualifier) => release.properties[qualifier.property]?.datatype === 'wikibase-item')
        .map((qualifier) => qualifier.value),
    ),
  ];
  if (itemQualifierIds.some((id) => routeOf(id) === null)) return null;
  return { row, targetId: statement.value, qualifiers, itemQualifierIds, overflowQualifiers };
}

export async function parsePage(
  pool: Pool,
  work: WorkHeader,
  rows: readonly SelectedCredit[],
  plan: CreditPlan,
  limits: CreditSearchCeilings,
): Promise<ParsedCredit[]> {
  const digests = [...new Set(rows.map((row) => row.release).filter((digest) => !plan.releases.has(digest)))];
  if (digests.length) {
    const extra = await inSearchSnapshot(pool, async (client) => loadReleases(client, digests));
    for (const [digest, release] of extra) plan.releases.set(digest, release);
  }
  const admitted = new Set(plan.properties);
  const parsed: ParsedCredit[] = [];
  for (const row of rows) {
    if (!admitted.has(row.property)) continue;
    const release = plan.releases.get(row.release) ?? plan.releases.get(work.currentRelease ?? '');
    if (!release) continue;
    const credit = parseCredit(row, release, limits.qualifiersPerCredit);
    if (credit) parsed.push(credit);
  }
  return parsed;
}

export function publicWorkCut(cut: Pick<WorkCut, 'work' | 'ready'>): boolean {
  return cut.work.visibility === 'visible' && !cut.work.redirect && cut.ready;
}

export function currentObservation(cut: WorkCut, observation: string): boolean {
  return publicWorkCut(cut) && observationOf(cut) === observation;
}

export { installedLimits, observationOf };
