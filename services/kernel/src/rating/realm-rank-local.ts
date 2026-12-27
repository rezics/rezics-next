import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { contains, inventoryValues, readRankCut, type RankCut } from './realm-rank-cut.ts';
import { pg } from '../database/pg-fragment.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { snapshotReadActor, type Actor, type SubjectCanonicalNameKey } from './dependencies.ts';
import { storedScore, validName } from './realm-rank-canonical-order.ts';
import { figureKeys, proveFigureRows, type FigureRow } from './realm-rank-figures.ts';
import homesStatement from './realm-rank-local-homes.sql';
import { checkSelection, type SelectionEvidence } from './realm-rank-observation.ts';
import { readRankTailBatch } from './realm-rank-tail.ts';
import type { RealmRankOrderObservation, RealmRankOrderSource, RealmRankScoredHome } from './realm-rank.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

type Selection = { realmId: string; questionId: string };
type Key = SubjectCanonicalNameKey;
type After = Key & { score?: string };
type Input = { limit: number } & (
  | { phase: 'scored'; after: (Key & { score: string }) | null }
  | { phase: 'unscored'; after: Key | null; probe: boolean }
);
type Point = ReturnType<typeof proveFigureRows>[number] & { partition: number; position: bigint };
type Window = { points: Point[]; exhausted: boolean; skipped: number };
type Deadline = { deadline: number };
export type CatalogueObservation = RealmRankOrderObservation & { placement?: string | null };
export interface RealmRankCatalogue {
  observe(actor: Actor, input: Selection, context: Deadline): Promise<CatalogueObservation>;
  read(
    actor: Actor,
    input: Input,
    expected: CatalogueObservation,
    context: Deadline & { reserve(rows: number): void },
  ): Promise<Window>;
}

type Home = {
  placement: string;
  partition: number | null;
  epoch: number | null;
  position: string | null;
  state: string | null;
  generation: string | null;
  publication: string | null;
  covered: string | null;
  revision: string | null;
  building: boolean;
  orphan: boolean;
  pending: boolean;
};
const unavailable = () => new ProblemError('index_not_ready');
const restart = () => new ProblemError('search_restart_required');
const positive = /^[1-9][0-9]*$/;
const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');

/** A ready topology supplies one sentinel for an empty catalogue. Absence of the
 * singleton allows only a new routed read, never a locally empty answer. */
async function inventory(client: PoolClient, scope: SelectionEvidence) {
  const { rows } = await client.query<Home>(homesStatement.sql, inventoryValues(scope));
  if (!rows.length) return null;
  const placement = rows[0]!.placement;
  if (!placement || rows.length > 4096) throw unavailable();
  const homes: RealmRankOrderObservation['canonicalPopulation']['homes'][number][] = [];
  const scoredHomes: RealmRankScoredHome[] = [];
  let previous = -1;
  for (const row of rows) {
    const { partition, epoch, position, generation, publication, covered, revision } = row;
    if (row.placement !== placement || row.orphan !== false || row.pending !== false) throw unavailable();
    if (partition === null) {
      if (rows.length !== 1 || generation !== null || publication !== null) throw unavailable();
      continue;
    }
    if (row.state !== 'active' || epoch === null || position === null) throw new ProblemError('partition_unavailable');
    if (
      !Number.isInteger(partition) ||
      partition <= previous ||
      partition >= 4096 ||
      !Number.isSafeInteger(epoch) ||
      epoch < 1 ||
      !/^[0-9]+$/.test(position) ||
      (generation === null && publication === null) ||
      [generation, publication, covered, revision].some((v) => v !== null && !positive.test(v))
    )
      throw unavailable();
    previous = partition;
    if (generation !== null) {
      if (scope.priorActive && (covered !== generation || !revision || row.building !== false)) throw unavailable();
      homes.push({ partition, generation, epoch, position });
    }
    if (publication !== null)
      scoredHomes.push({
        partition,
        generation: publication,
        epoch,
        position,
        canonicalGeneration: covered,
        canonicalRevision: revision,
      });
  }
  // Bind coverage revisions even on canonical-only homes and changes followed by repair.
  return {
    ...scope,
    placement,
    scoredHomes,
    publicationGeneration: digest(rows),
    canonicalPopulation: { generation: digest(homes), homes },
  };
}

function compareNames(a: Key, b: Key) {
  if (a.name === b.name) return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
  if (a.name === null) return 1;
  if (b.name === null) return -1;
  return Buffer.compare(Buffer.from(a.name), Buffer.from(b.name));
}

type Raw = Key & { score: string | null; partition: number };
/** Two single-relation seeks under the inventory's topology snapshot. No
 * predicate, ACL or unrelated row can remove a candidate before the limit. */
async function seek(client: PoolClient, scope: SelectionEvidence, input: Input) {
  const after: After | null = input.after;
  const scored = input.phase === 'scored';
  const source = scored
    ? pg`partition_no AS partition,score::text AS score FROM rating.realm_rank
        WHERE question_id=${scope.question.id}::uuid AND population_id=${scope.populationId}::uuid
          AND question_identity=${scope.questionIdentity}::text AND prior_generation=${scope.priorGeneration}::bigint
          AND prior_epoch=${scope.priorEpoch}::integer`
    : pg`route/16 AS partition,NULL::text AS score FROM semantic.subject WHERE true`;
  const key = pg`${scored ? pg`(-score),` : pg``}(canonical_name IS NULL),COALESCE(canonical_name,'') COLLATE "C",subject_id`;
  const continuation = after
    ? pg`AND ROW(${key}) > ROW(
      ${scored ? pg`-${after.score!}::numeric,` : pg``}${after.name === null}::boolean,
      ${after.name ?? ''}::text COLLATE "C",${after.id}::uuid)`
    : pg``;
  const sql = pg`SELECT subject_id::text AS id,canonical_name AS name,${source}
    ${continuation} ORDER BY ${key} LIMIT ${input.limit}::integer`.compile();
  const { rows } = await client.query<Raw>(sql.text, sql.values);
  if (rows.length > input.limit) throw unavailable();
  let previous = after;
  for (const row of rows) {
    const route = routeOf(row.id);
    if (
      route === null ||
      partitionOf(route) !== row.partition ||
      !validName(row.name) ||
      (scored ? row.score === null || !storedScore.test(row.score) : row.score !== null)
    )
      throw unavailable();
    if (previous && ((scored ? Number(row.score) - Number(previous.score) : 0) || compareNames(previous, row)) >= 0)
      throw unavailable();
    previous = { id: row.id, name: row.name, ...(row.score === null ? {} : { score: row.score }) };
  }
  return rows;
}

type Proof = (ids: string[]) => Promise<Map<string, Point>>;
type Figures = (client: PoolClient, keys: ReturnType<typeof figureKeys>) => Promise<readonly FigureRow[]>;

/** Reuse exact routed evidence at the very same snapshot as the ordering keys. */
function proofs(
  client: PoolClient,
  scope: SelectionEvidence,
  observed: RealmRankOrderObservation | RankCut,
  read: Figures,
): Proof {
  const homes =
    'occupied' in observed ? null : new Map(observed.canonicalPopulation.homes.map((h) => [h.partition, h]));
  const publications = 'occupied' in observed ? null : new Map(observed.scoredHomes.map((h) => [h.partition, h]));
  return async (ids) => {
    const result = new Map<string, Point>();
    for (let i = 0; i < ids.length; i += 256) {
      const keys = figureKeys({
        realmId: scope.populationId,
        questionId: scope.question.id,
        subjectIds: ids.slice(i, i + 256),
      });
      const rows = await read(client, keys);
      const positions = new Map<number, string>();
      for (const row of rows) {
        // The cut and these route-first points read the same rows on the same
        // snapshot. Only the returned homes need their full position in Search.
        if (row.position === null || (positions.has(row.partition) && positions.get(row.partition) !== row.position))
          throw restart();
        positions.set(row.partition, row.position);
        if ('occupied' in observed) {
          if (
            row.state !== 'active' ||
            !contains(observed.occupied, row.partition) ||
            contains(observed.published, row.partition) !== (row.publication !== null) ||
            (scope.priorActive && (row.generation !== row.covered || !row.coverageRevision))
          )
            throw restart();
          continue;
        }
        const home = homes?.get(row.partition);
        const publication = publications?.get(row.partition);
        if (
          row.state !== 'active' ||
          !home ||
          row.position !== home.position ||
          row.epoch !== home.epoch ||
          row.generation !== home.generation ||
          row.publication !== (publication?.generation ?? null) ||
          (publication &&
            (publication.canonicalGeneration !== row.covered || publication.canonicalRevision !== row.coverageRevision))
        )
          throw restart();
      }
      for (const point of proveFigureRows(keys, rows, scope)) {
        const partition = partitionOf(routeOf(point.subjectId)!);
        result.set(point.subjectId, { ...point, partition, position: BigInt(positions.get(partition)!) });
      }
    }
    if (result.size !== ids.length) throw unavailable();
    return result;
  };
}

type Reserve = (rows: number) => void;
const keyOf = (p: Point): Key => ({ id: p.subjectId, name: p.name });

/** Open one proved survivor per occupied home, then refill only a consumed
 * buffer. A home outside the first B heads cannot contribute to B winners. */
async function complement(
  client: PoolClient,
  scope: SelectionEvidence,
  observed: RealmRankOrderObservation | RankCut,
  after: Key | null,
  limit: number,
  prove: Proof,
  reserve: Reserve,
) {
  const occupied: number[] = [];
  const publications = new Set<number>();
  if ('occupied' in observed) {
    for (let partition = 0; partition < 4096; partition++) {
      if (contains(observed.occupied, partition)) occupied.push(partition);
      if (contains(observed.published, partition)) publications.add(partition);
    }
  } else {
    for (const home of observed.canonicalPopulation.homes) occupied.push(home.partition);
    for (const home of observed.scoredHomes) publications.add(home.partition);
  }
  type Head = { batch: Point[]; offset: number };
  const compare = (a: Head, b: Head) => compareNames(keyOf(a.batch[a.offset]!), keyOf(b.batch[b.offset]!));
  const fill = async (partitions: number[], lower: Key | null, size: number) => {
    for (const _ of partitions) reserve(size);
    if (!partitions.length) return [];
    const batches = await readRankTailBatch(client, scope, partitions, publications, lower, size);
    const proofs = await prove(batches.flatMap((page) => [...page.skipped, ...page.candidates.map((v) => v.id)]));
    const heads: Head[] = [];
    for (const page of batches) {
      for (const id of page.skipped) if (proofs.get(id)?.scored !== true) throw unavailable();
      const batch = page.candidates.map((key) => {
        const point = proofs.get(key.id);
        if (!point || point.scored || point.name !== key.name || point.securityRevision !== key.securityRevision)
          throw unavailable();
        return point;
      });
      if (batch.length) heads.push({ batch, offset: 0 });
    }
    return heads;
  };
  const heads = (await fill(occupied, after, 1)).sort(compare).slice(0, limit);
  const points: Point[] = [];
  while (points.length < limit) {
    const head = heads.shift();
    if (!head) return { points, exhausted: true };
    const next = head.batch[head.offset++]!;
    points.push(next);
    if (points.length === limit) break;
    const refill =
      head.offset === head.batch.length
        ? (await fill([next.partition], keyOf(next), Math.min(16, limit - points.length)))[0]
        : head;
    if (refill) {
      const i = heads.findIndex((h) => compare(refill, h) < 0);
      heads.splice(i < 0 ? heads.length : i, 0, refill);
    }
  }
  return { points, exhausted: false };
}

async function readWindow(
  client: PoolClient,
  current: SelectionEvidence,
  observed: RealmRankOrderObservation | RankCut,
  request: Input,
  read: Figures,
  reserve: Reserve,
): Promise<Window> {
  const prove = proofs(client, current, observed, read);
  const points: Point[] = [];
  let skipped = 0;
  let after: Key | null = request.after;
  const inspect = async (input: Input) => {
    reserve(input.limit);
    const rows = await seek(client, current, input);
    const exact = await prove(rows.map((row) => row.id));
    for (const row of rows) {
      const point = exact.get(row.id);
      if (!point || point.name !== row.name || point.partition !== row.partition) throw unavailable();
      if (input.phase === 'scored') {
        if (!point.scored || point.figure?.score !== Number(row.score)) throw unavailable();
      } else if (point.scored) {
        skipped++;
        continue;
      }
      points.push(point);
    }
    // The name index covers the entire catalogue. Only a short raw SQL
    // read proves its end here, before removing scores or applying disclosure.
    if (input.phase === 'scored') return rows.length === 0;
    if (rows.length < input.limit) return true;
    const last = rows.at(-1)!;
    after = { name: last.name, id: last.id };
    return false;
  };

  if (request.phase === 'scored' || !current.priorActive || request.probe) {
    let exhausted = await inspect(request);
    if (request.phase === 'scored' || exhausted || points.length === request.limit)
      return { points, skipped, exhausted };

    // Spend at most the remaining repeat allowance, even if every extra
    // key is scored. Keep room for all missing survivors in the local walks.
    const limit = Math.min(request.limit - points.length, request.limit - skipped);
    if (request.probe && limit > 0) {
      exhausted = await inspect({ ...request, after, limit });
      if (exhausted || points.length === request.limit) return { points, skipped, exhausted };
    }
  }
  const rest = await complement(client, current, observed, after, request.limit - points.length, prove, reserve);
  return { points: [...points, ...rest.points], exhausted: rest.exhausted, skipped };
}

function validate(request: Input, expected: SelectionEvidence) {
  const { phase, after, limit } = request;
  if (
    expected.question.id !== STANDARD_QUESTION_ID ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    (phase !== 'scored' && phase !== 'unscored') ||
    (phase === 'scored' && !expected.priorActive)
  )
    throw new ProblemError('invalid_request');
  if (
    after &&
    (!validName(after.name) ||
      routeOf(after.id) === null ||
      (request.phase === 'scored' && !storedScore.test(request.after!.score)))
  )
    throw new ProblemError('invalid_cursor');
}

type CatalogueIO = {
  selection(actor: Actor, input: Selection, deadline: number): Promise<SelectionEvidence>;
  routed: RealmRankOrderSource['observe'];
  connection<T>(deadline: number, read: (client: PoolClient) => Promise<T>): Promise<T>;
  snapshot<T>(deadline: number, read: (client: PoolClient) => Promise<T>): Promise<T>;
  figures: Figures;
};

export function createRankCatalogue(io: CatalogueIO): RealmRankCatalogue {
  return {
    async observe(actor, input, { deadline }) {
      if (input.questionId !== STANDARD_QUESTION_ID) throw new ProblemError('invalid_request');
      const authority = snapshotReadActor(actor);
      const selected = { ...input };
      const scope = await io.selection(authority, selected, deadline);
      const local = await io.connection(deadline, (client) => inventory(client, scope));
      if (local) return local;
      return { ...(await io.routed(authority, selected, { deadline })), placement: null };
    },
    async read(actor, input, observation, { deadline, reserve }) {
      const authority = snapshotReadActor(actor);
      // Only comparison evidence crosses the await. All working home maps come
      // from the current transaction, never from the caller's frontier arrays.
      const { scoredHomes: _homes, canonicalPopulation, ...cut } = observation;
      const canonicalGeneration = canonicalPopulation.generation;
      const expected = structuredClone(cut);
      const request = structuredClone(input);
      const selected = { realmId: expected.populationId, questionId: expected.question.id };
      if (!expected.placement) throw new ProblemError('invalid_request');
      validate(request, expected);
      const verify = async (client: PoolClient, selection: SelectionEvidence) => {
        const observed = await inventory(client, selection);
        if (!observed) throw new ProblemError('partition_unavailable');
        if (
          observed.placement !== expected.placement ||
          observed.publicationGeneration !== expected.publicationGeneration ||
          observed.canonicalPopulation.generation !== canonicalGeneration
        )
          throw restart();
        return observed;
      };
      const selectedNow = await io.selection(authority, selected, deadline);
      checkSelection(selectedNow, expected);
      const window = await io.snapshot(deadline, async (client) => {
        const observed = await verify(client, selectedNow);
        return readWindow(client, selectedNow, observed, request, io.figures, reserve);
      });
      const closing = await io.selection(authority, selected, deadline);
      checkSelection(closing, expected);
      await io.connection(deadline, (client) => verify(client, closing));
      return window;
    },
  };
}

export type LocalRankPage = SelectionEvidence & {
  placement: string;
  publicationGeneration: string;
  canonicalPopulation: { generation: string; count: number };
  read(input: Input, reserve: Reserve): Promise<Window>;
};

type LocalIO = Omit<CatalogueIO, 'routed'> & {
  current(client: PoolClient, actor: Actor, selection: Selection): Promise<SelectionEvidence>;
};

/** One installed, privately staged Search operation. Absence of placement at
 * admission leaves the routed reader in charge. Never switch after opening. */
export async function withLocalRankPage<T>(
  io: LocalIO,
  actor: Actor,
  realmId: string,
  deadline: number,
  work: (page: LocalRankPage) => Promise<T>,
): Promise<{ local: false } | { local: true; result: T }> {
  const authority = snapshotReadActor(actor);
  const selected = { realmId, questionId: STANDARD_QUESTION_ID };
  if (!Number.isFinite(deadline)) throw new ProblemError('invalid_request');
  requireAccessDeadline(deadline);
  const opening = await io.selection(authority, selected, deadline);
  const capture = () => io.connection(deadline, (client) => readRankCut(client, opening));
  let cut: RankCut | null | undefined;
  let closed = false,
    failed = false;
  let pending: Promise<void> | undefined;
  const verify = (current: RankCut | null) => {
    if (!current) throw new ProblemError('partition_unavailable');
    if (
      !cut ||
      current.placement !== cut.placement ||
      current.generation !== cut.generation ||
      !current.occupied.equals(cut.occupied) ||
      !current.published.equals(cut.published)
    )
      throw restart();
    return current;
  };
  const read: LocalRankPage['read'] = (input, reserve) => {
    if (closed || failed || pending) {
      failed = true;
      return Promise.reject(unavailable());
    }
    const result = (async () => {
      requireAccessDeadline(deadline);
      const request = structuredClone(input);
      validate(request, opening);
      const window = await io.snapshot(deadline, async (client) => {
        const current = await io.current(client, authority, selected);
        checkSelection(current, opening);
        const inventory = verify(await readRankCut(client, current));
        return readWindow(client, current, inventory, request, io.figures, reserve);
      });
      if (closed || failed) throw unavailable();
      return window;
    })();
    pending = result.then(
      () => {
        pending = undefined;
      },
      () => {
        pending = undefined;
        failed = true;
      },
    );
    return result;
  };
  try {
    cut = await capture();
    if (!cut) return { local: false };
    const result = await work({
      ...structuredClone(opening),
      placement: cut.placement,
      publicationGeneration: cut.generation,
      canonicalPopulation: { generation: cut.generation, count: cut.count },
      read,
    });
    if (pending || failed) throw unavailable();
    return { local: true, result };
  } finally {
    closed = true;
    if (pending) await pending;
    // Denial takes precedence over even a private failure. No result was read
    // when the topology declined local admission.
    if (cut !== null) {
      checkSelection(await io.selection(authority, selected, deadline), opening);
      if (cut) verify(await capture());
      requireAccessDeadline(deadline);
    }
  }
}
