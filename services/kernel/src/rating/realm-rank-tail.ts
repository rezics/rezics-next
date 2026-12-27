import type { PoolClient } from 'pg';
import { pg } from '../database/pg-fragment.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { snapshotReadActor, type Actor, type SubjectCanonicalNameKey } from './dependencies.ts';
import type { RealmRankOrderObservation, RealmRankOrderSource } from './realm-rank.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

type Request = Parameters<RealmRankOrderSource['readCanonicalPartition']>[1];
type Home = { epoch: number; position: bigint };
type Step = {
  id: string | null;
  name: string | null;
  securityRevision: string | null;
  ranked: boolean;
  lastId: string | null;
  lastName: string | null;
  valid: boolean;
};
const unavailable = () => new ProblemError('index_not_ready');
const restart = () => new ProblemError('search_restart_required');

function validName(name: string | null): boolean {
  return name === null || (typeof name === 'string' && name.length <= 512 && name.isWellFormed());
}
function follows(before: SubjectCanonicalNameKey | null, after: SubjectCanonicalNameKey): boolean {
  if (!before) return true;
  if (before.name === after.name) return before.id < after.id;
  return (
    after.name === null ||
    (before.name !== null && Buffer.compare(Buffer.from(before.name), Buffer.from(after.name)) < 0)
  );
}

/** The sparse index is an exclusion proof only in a completely covered, settled home.
 * Both statements run in the same fenced repeatable-read transaction. */
export async function readRankTail(
  client: PoolClient,
  request: Request,
  expected: RealmRankOrderObservation,
  home: Home,
) {
  const { partition, after, limit } = request;
  const population = expected.canonicalPopulation.homes.find((row) => row.partition === partition);
  const publication = expected.scoredHomes.find((row) => row.partition === partition);
  if (
    !population ||
    [population, publication].some((row) => row && (home.epoch !== row.epoch || String(home.position) !== row.position))
  )
    throw restart();

  const p = pg`${partition}::integer`;
  const { key, identity, generation, epoch } = rankPrefix(p, expected);
  // A pending-only update may leave the last published rank and its generation unchanged.
  const state = pg`
    SELECT c.canonical_generation::text AS coverage, c.revision::text,
           COALESCE((SELECT generation FROM rating.realm_rank_generation WHERE ${key}),0)::text AS publication,
           EXISTS (SELECT FROM rating.public_figure WHERE ${key} AND question_identity=${identity}
             AND published_prior_generation=${generation} AND prior_epoch=${epoch}
             AND pending_position IS NOT NULL AND score IS NOT NULL) AS pending
    FROM rating.realm_rank_canonical_state c
    JOIN semantic.partition_subjects population
      ON population.partition_no=c.partition_no AND population.canonical_generation=c.canonical_generation
    WHERE c.partition_no=${p} AND c.building_generation IS NULL AND c.after_question IS NULL`.compile();
  const current = (
    await client.query<{ coverage: string | null; revision: string; publication: string; pending: boolean }>(
      state.text,
      state.values,
    )
  ).rows[0];
  if (!current || current.coverage !== population.generation || current.pending !== false) throw unavailable();
  if (
    current.publication !== (publication?.generation ?? '0') ||
    (publication &&
      (publication.canonicalGeneration !== current.coverage || publication.canonicalRevision !== current.revision))
  )
    throw restart();

  const walk = rankWalk(p, expected, after, limit).compile();
  const { rows } = await client.query<Step>(walk.text, walk.values);
  return { ...home, ...validateWalk(rows, partition, after, limit, !!publication) };
}

type Prefix = Pick<
  RealmRankOrderObservation,
  'question' | 'populationId' | 'questionIdentity' | 'priorGeneration' | 'priorEpoch'
>;

function rankPrefix(p: ReturnType<typeof pg>, expected: Prefix) {
  const q = pg`${expected.question.id}::uuid`;
  const realm = pg`${expected.populationId}::uuid`;
  const identity = pg`${expected.questionIdentity}::text`;
  const generation = pg`${expected.priorGeneration}::bigint`;
  const epoch = pg`${expected.priorEpoch}::integer`;
  const key = pg`partition_no=${p} AND question_id=${q} AND population_id=${realm}`;
  const prefix = pg`${key} AND question_identity=${identity} AND prior_generation=${generation} AND prior_epoch=${epoch}`;
  return { key, prefix, identity, generation, epoch };
}

function rankWalk(p: ReturnType<typeof pg>, expected: Prefix, after: Request['after'], limit: number) {
  const { key, prefix, identity, generation, epoch } = rankPrefix(p, expected);
  // Seek once per unscored candidate or maximal scored run. A separate first arm
  // keeps the continuation a strict index range even under a generic prepared plan.
  const size = pg`${limit}::integer`;
  const head = pg`SELECT subject_id,canonical_name,security_revision FROM semantic.subject WHERE route/16=${p}`;
  const ordered = pg`ORDER BY (canonical_name IS NULL),COALESCE(canonical_name,'') COLLATE "C",subject_id LIMIT 1`;
  const k = pg`ROW(canonical_name IS NULL,COALESCE(canonical_name,'') COLLATE "C",subject_id)`;
  const first = after ? pg`` : pg`(${head} AND w.step=0 ${ordered}) UNION ALL`;
  return pg`
    WITH RECURSIVE walk(step,taken,id,name,security_revision,ranked,last_id,last_name,valid) AS (
      SELECT 0,0,NULL::uuid,NULL::text COLLATE "C",NULL::bigint,false,${after?.id ?? null}::uuid,
             ${after?.name ?? null}::text COLLATE "C",true
      UNION ALL
      SELECT w.step+1,w.taken + (h.subject_id IS NOT NULL AND r.subject_id IS NULL)::integer,
             h.subject_id,h.canonical_name,h.security_revision,r.subject_id IS NOT NULL,
             CASE WHEN r.subject_id IS NULL THEN h.subject_id ELSE e.subject_id END,
             CASE WHEN r.subject_id IS NULL THEN h.canonical_name ELSE e.canonical_name END,
             r.subject_id IS NULL OR (r.canonical_name IS NOT DISTINCT FROM h.canonical_name
               AND endpoint.subject_id IS NOT NULL AND endpoint.canonical_name IS NOT DISTINCT FROM e.canonical_name
               AND r.run_continues=(e.subject_id<>h.subject_id))
      FROM walk w
      LEFT JOIN LATERAL (
        ${first}
        (${head} AND w.last_id IS NOT NULL
          AND ${k}>ROW(w.last_name IS NULL,COALESCE(w.last_name,'') COLLATE "C",w.last_id) ${ordered})
      ) h ON true
      LEFT JOIN LATERAL (
        SELECT subject_id,canonical_name,run_continues,question_identity,prior_generation,prior_epoch
        FROM rating.realm_rank WHERE ${key} AND subject_id=h.subject_id LIMIT 1
      ) r ON r.question_identity=${identity} AND r.prior_generation=${generation} AND r.prior_epoch=${epoch}
      LEFT JOIN LATERAL (
        SELECT subject_id,canonical_name FROM rating.realm_rank
        WHERE r.subject_id IS NOT NULL AND ${prefix} AND NOT run_continues
          AND ${k}>=ROW(h.canonical_name IS NULL,COALESCE(h.canonical_name,'') COLLATE "C",h.subject_id)
        ${ordered}
      ) e ON true
      LEFT JOIN semantic.subject endpoint
        ON endpoint.route=get_byte(uuid_send(e.subject_id),10)*256+get_byte(uuid_send(e.subject_id),11)
       AND endpoint.subject_id=e.subject_id
      WHERE (w.step=0 OR w.last_id IS NOT NULL) AND w.valid AND w.taken<${size} AND w.step<2*${size}
    )
    SELECT step,id::text,name,security_revision::text AS "securityRevision",ranked,
           last_id::text AS "lastId",last_name AS "lastName",valid
    FROM walk WHERE step>0 ORDER BY step`;
}

/** Only inside the all-home coverage and pending check's repeatable-read snapshot.
 * Each correlated walk still interprets a jump in its own logical home. */
export async function readRankTailBatch(
  client: PoolClient,
  expected: Prefix,
  partitions: readonly number[],
  publications: ReadonlySet<number>,
  after: Request['after'],
  limit: number,
) {
  if (!partitions.length || partitions.length > 4096 || limit < 1 || limit > 16) throw unavailable();
  const walk = rankWalk(pg`requested.home`, expected, after, limit);
  const statement = pg`
    SELECT requested.home, packet.*
    FROM unnest(string_to_array(${partitions.join(',')}, ',')::integer[]) WITH ORDINALITY AS requested(home,ordinal)
    CROSS JOIN LATERAL (${walk}) packet
    ORDER BY requested.ordinal,packet.step`.compile();
  const { rows } = await client.query<Step & { home: number; step: number }>(statement.text, statement.values);
  let index = 0;
  const batches = partitions.map((partition) => {
    const start = index;
    while (rows[index]?.home === partition) {
      if (rows[index]!.step !== index - start + 1) throw unavailable();
      index++;
    }
    return {
      partition,
      ...validateWalk(rows.slice(start, index), partition, after, limit, publications.has(partition)),
    };
  });
  if (index !== rows.length) throw unavailable();
  return batches;
}

function validateWalk(rows: Step[], partition: number, after: Request['after'], limit: number, publication: boolean) {
  const candidates: (SubjectCanonicalNameKey & { securityRevision: number })[] = [];
  const skipped: string[] = [];
  let previous = after;
  let terminal = false;
  let jumped = false;
  const local = (id: string) => {
    const route = routeOf(id);
    return route !== null && partitionOf(route) === partition;
  };
  // A run ends immediately before a survivor or EOF. Adjacent jumps or
  // an unfinished short packet contradict the claimed successor coverage.
  if (rows.length > 2 * limit) throw unavailable();
  for (const row of rows) {
    if (terminal || candidates.length === limit || row.valid !== true) throw unavailable();
    if (row.id === null) {
      if (
        row.lastId !== null ||
        row.name !== null ||
        row.lastName !== null ||
        row.ranked !== false ||
        row.securityRevision !== null
      )
        throw unavailable();
      terminal = true;
      continue;
    }
    const point = { id: row.id, name: row.name };
    const securityRevision = Number(row.securityRevision);
    if (
      !local(point.id) ||
      !validName(point.name) ||
      !follows(previous, point) ||
      row.securityRevision === null ||
      !Number.isSafeInteger(securityRevision) ||
      securityRevision < 0
    )
      throw unavailable();
    if (row.ranked === true) {
      if (jumped || !publication || !row.lastId || !local(row.lastId) || !validName(row.lastName)) throw unavailable();
      previous = { id: row.lastId, name: row.lastName };
      skipped.push(point.id);
      if (point.id !== previous.id) {
        if (!follows(point, previous)) throw unavailable();
        skipped.push(previous.id);
      } else if (point.name !== previous.name) throw unavailable();
    } else {
      if (row.ranked !== false || row.lastId !== point.id || row.lastName !== point.name) throw unavailable();
      candidates.push({ ...point, securityRevision });
      previous = point;
    }
    jumped = row.ranked;
  }
  if (!terminal && candidates.length < limit) throw unavailable();
  return { candidates, skipped };
}

type Batch = Awaited<ReturnType<typeof readRankTail>>;

/** Bind the cleared runs and every survivor to complete, same-position figure
 * evidence. Never treat missing proof or a failed seek as empty. */
export function createRankTailSource(
  read: (actor: Actor, request: Request, expected: RealmRankOrderObservation, deadline: number) => Promise<Batch>,
  prove: RealmRankOrderSource['proveFigures'],
): RealmRankOrderSource['readCanonicalPartition'] {
  return async (actor, input, observation, { deadline }) => {
    const request = { ...input, after: input.after === null ? null : { ...input.after } };
    const { realmId, questionId, partition, limit, after } = request;
    if (
      questionId !== STANDARD_QUESTION_ID ||
      questionId !== observation.question.id ||
      realmId !== observation.populationId ||
      routeOf(realmId) === null ||
      observation.priorActive !== true ||
      observation.priorUpdating !== false ||
      observation.priorEpoch === null ||
      observation.priorIdentity !== observation.questionIdentity ||
      !Number.isInteger(partition) ||
      partition < 0 ||
      partition > 4095 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 16
    )
      throw new ProblemError('invalid_request');
    if (after && (!validName(after.name) || routeOf(after.id) === null)) throw new ProblemError('invalid_cursor');
    const authority = snapshotReadActor(actor);
    const expected = structuredClone(observation);
    const page = await read(authority, request, expected, deadline);
    const subjectIds = [...page.candidates.map((row) => row.id), ...page.skipped];
    const proof = await prove(authority, { realmId, questionId, partition, subjectIds }, expected, { deadline });
    if (proof.epoch !== page.epoch || proof.position !== page.position) throw restart();
    const figures = new Map(proof.figures.map((value) => [value.subjectId, value]));
    if (
      proof.partition !== partition ||
      figures.size !== subjectIds.length ||
      proof.figures.length !== subjectIds.length
    )
      throw unavailable();
    for (const id of page.skipped) {
      const row = figures.get(id);
      if (
        row?.scored !== true ||
        row.updating !== false ||
        row.figure?.subjectId !== id ||
        row.figure.count < 5 ||
        row.figure.score === null ||
        !Number.isFinite(row.figure.score) ||
        row.figure.priorEpoch !== expected.priorEpoch
      )
        throw unavailable();
    }
    return {
      partition,
      epoch: page.epoch,
      position: page.position,
      candidates: page.candidates.map((row) => {
        const figure = figures.get(row.id);
        if (!figure || figure.updating !== false || figure.scored !== false) throw unavailable();
        return { ...row, proof: figure };
      }),
    };
  };
}
