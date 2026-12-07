import type { RatingAmbient, RatingCapabilityOptions } from './contract/capabilities.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  readRealm,
  accessCheck,
  type Access,
  type Actor,
  subjectReadEligibility,
  createSubjectCanonicalNames,
  type SubjectCanonicalPopulation,
  type SubjectCanonicalNameKey,
} from './dependencies.ts';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';

import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { AccessUnavailableError, throwAccessUnavailable } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';

import { partitionOf, routeOf } from '../route/route.ts';

import readIdentity from '../semantic/read-subject-identity.sql';

import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';
import readFreshness from './aggregate-read-freshness.sql';
import {
  copyScoredCanonicalRequest,
  readScoredCanonicalPartition,
  type RealmRankScoredCanonicalRequest,
  type RealmRankScoredCanonicalPage,
} from './realm-rank-canonical-order.ts';
import {
  ratingQuestionIdentity,
  ratingQuestionView,
  readVisibleRatingQuestion,
  realmRankQuestionEligible,
  type QuestionMetadata,
  type RatingQuestionView,
} from './question-directory.ts';

export type {
  RealmRankScoredCanonicalKey,
  RealmRankScoredCanonicalRequest,
  RealmRankScoredCanonicalPage,
} from './realm-rank-canonical-order.ts';

export type RealmRankRequest = Readonly<{
  realmId: string;
  questionId: string;
  partition: number;
  sort: 'score_desc';
  limit: number;
  cursor?: string;
}>;
export type RealmRankCandidate = Readonly<{
  subjectId: string;
  count: number;
  mean: number;
  score: number;
  priorEpoch: number;
  revision: string;
  asOf: string;
  updating: boolean;
}>;
export type RealmRankQuestion = Readonly<RatingQuestionView>;
export type RealmRankPage = Readonly<{
  question: RealmRankQuestion;
  candidates: readonly RealmRankCandidate[];
  next: string | null;
}>;
/** Scored-only compatibility port; it is not Search's complete Realm order provider. */
export interface RealmRankSource {
  page(actor: Actor, request: RealmRankRequest, context: { deadline: number }): Promise<RealmRankPage>;
}
export type RealmRankScoredHome = Readonly<{
  partition: number;
  generation: string;
  epoch: number;
  position: string;
  canonicalGeneration: string | null;
  canonicalRevision: string | null;
}>;
export type RealmRankOrderObservation = Readonly<{
  populationId: string;
  questionPublication: string;
  questionProvenance: string;
  populationHome: Readonly<{ partition: number; epoch: number; position: string }>;
  question: RealmRankQuestion;
  questionIdentity: string;
  questionRevision: number;
  priorGeneration: string;
  priorEpoch: number | null;
  priorIdentity: string | null;
  priorActive: boolean;
  priorUpdating: boolean;
  realmAuthority: string;
  realmRevision: string;
  publicationGeneration: string;
  scoredHomes: readonly RealmRankScoredHome[];
  canonicalPopulation: SubjectCanonicalPopulation;
}>;
export type RealmRankOrderCandidate = RealmRankCandidate & Readonly<{ securityRevision: number }>;
export type RealmRankFigureValue = Readonly<{
  subjectId: string;
  count: number;
  mean: number | null;
  score: number | null;
  priorEpoch: number | null;
  revision: string;
  asOf: string;
}>;
export type RealmRankFigureProof = Readonly<{
  subjectId: string;
  scored: boolean;
  figure: RealmRankFigureValue | null;
  updating: boolean;
}>;
export interface RealmRankOrderSource {
  observe(
    actor: Actor,
    input: Readonly<{ realmId: string; questionId: string }>,
    context: { deadline: number },
  ): Promise<RealmRankOrderObservation>;
  /** Bounded raw canonical-name candidates, with complete native figure proofs.
   * Scored rows remain explicit; a consumer must account for them when walking the complement.
   * These internal keys do not replace current Subject disclosure or predicate admission.
   */
  readCanonicalPartition(
    actor: Actor,
    input: Readonly<{
      realmId: string;
      questionId: string;
      partition: number;
      after: SubjectCanonicalNameKey | null;
      limit: number;
    }>,
    observation: RealmRankOrderObservation,
    context: { deadline: number },
  ): Promise<
    Readonly<{
      partition: number;
      epoch: number;
      position: bigint;
      candidates: readonly (SubjectCanonicalNameKey &
        Readonly<{
          securityRevision: number;
          proof: RealmRankFigureProof;
        }>)[];
    }>
  >;
  listScoredPartitions(
    actor: Actor,
    input: Readonly<{ realmId: string; questionId: string }>,
    observation: RealmRankOrderObservation,
    context: { deadline: number },
  ): Promise<readonly number[]>;
  readScoredPartition(
    actor: Actor,
    input: Readonly<{
      realmId: string;
      questionId: string;
      partition: number;
      after: Readonly<{ score: string; subjectId: string }> | null;
      limit: number;
    }>,
    observation: RealmRankOrderObservation,
    context: { deadline: number },
  ): Promise<
    Readonly<{
      partition: number;
      epoch: number;
      position: bigint;
      generation: string;
      candidates: readonly RealmRankOrderCandidate[];
    }>
  >;
  /** Raw internal candidates in score DESC, canonical name ASC (missing last), Subject ID ASC.
   * Continue with a returned candidate.key; Search still owns complete predicate admission and disclosure.
   */
  readScoredCanonicalPartition(
    actor: Actor,
    input: RealmRankScoredCanonicalRequest,
    observation: RealmRankOrderObservation,
    context: { deadline: number },
  ): Promise<RealmRankScoredCanonicalPage>;
  proveFigures(
    actor: Actor,
    input: Readonly<{ realmId: string; questionId: string; partition: number; subjectIds: readonly string[] }>,
    observation: RealmRankOrderObservation,
    context: { deadline: number },
  ): Promise<
    Readonly<{ partition: number; epoch: number; position: bigint; figures: readonly RealmRankFigureProof[] }>
  >;
}
type Dependencies = {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  deadlineNow?: () => number;
} & RatingCapabilityOptions;
type Row = Omit<RealmRankCandidate, 'count' | 'mean' | 'score' | 'asOf'> & {
  count: string;
  mean: string;
  score: string;
  asOf: Date;
};
type Position = {
  generation: string;
  prior: string;
  epoch: number;
  score: string;
  subject: string;
  at: number;
};

/** Publication metadata is separate from measurement identity: a caption or provenance
 * change must restart a page without assigning a new meaning to published scores. */
function questionPublication(question: QuestionMetadata): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        ratingQuestionIdentity(question),
        question.ownerId,
        question.realmId,
        question.meaning,
        question.label,
        question.presentationLabel,
        question.labelRevision,
        question.lifecycleState,
        question.lifecycleRevision,
      ]),
    )
    .digest('hex');
}

export class RealmRankQuestionUnavailableError extends Error {
  constructor(readonly reason: 'unavailable' | 'retired') {
    super(reason === 'retired' ? 'Rating question is retired' : 'Rating question is unavailable');
    this.name = 'RealmRankQuestionUnavailableError';
  }
}

// Signed AND encrypted: a consumed candidate may have become unreadable. Its key must stay private.
function encryptionKey(tokens: KeyRing, kid: number): Buffer {
  const key = tokens.keys.get(kid);
  if (!key || key.byteLength < 32) throw new Error('Realm rank cursor key unavailable');
  return createHash('sha256').update('rating.realm-rank.encryption.v1\0').update(key).digest();
}
function encode(tokens: KeyRing, scope: string, position: Position, capabilities: RatingAmbient): string {
  const iv = Buffer.from(capabilities.randomBytes(12));
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(tokens, tokens.current), iv);
  cipher.setAAD(Buffer.from(scope));
  const data = Buffer.concat([cipher.update(JSON.stringify(position), 'utf8'), cipher.final()]);
  return seal(tokens, scope, {
    kid: tokens.current,
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    data: data.toString('base64url'),
  });
}
function decode(tokens: KeyRing, scope: string, token: string, now: number): Position {
  try {
    const value = unseal(tokens, scope, token) as {
      kid: number;
      iv: string;
      tag: string;
      data: string;
    };
    const cipher = createDecipheriv(
      'aes-256-gcm',
      encryptionKey(tokens, value.kid),
      Buffer.from(value.iv, 'base64url'),
    );
    cipher.setAAD(Buffer.from(scope));
    cipher.setAuthTag(Buffer.from(value.tag, 'base64url'));
    const position = JSON.parse(
      Buffer.concat([cipher.update(Buffer.from(value.data, 'base64url')), cipher.final()]).toString('utf8'),
    ) as Position;
    if (
      !/^[0-9]+$/.test(position.generation) ||
      !/^[0-9]+$/.test(position.prior) ||
      !Number.isSafeInteger(position.epoch) ||
      position.epoch < 1 ||
      !Number.isSafeInteger(position.at) ||
      position.at > now + 60_000 ||
      now - position.at > 900_000 ||
      routeOf(position.subject) === null ||
      !/^(?:[0-9]|10)(?:\.[0-9]{1,4})?$/.test(position.score)
    )
      throw new Error('Invalid position');
    return position;
  } catch {
    throw new ProblemError('invalid_cursor');
  }
}

const readOptions = {
  deadlineError: () => new AccessUnavailableError('deadline'),
  mapError(error: unknown) {
    // Cleanup reaching the deadline must not replace an earlier domain failure.
    throwAccessUnavailable(error);
    return error;
  },
  isUncertainSettledQueryError: () => true,
};

/** Fresh physical snapshots, independent of any caller-owned read transaction. */
async function observe<T>(
  pool: Pool,
  partition: number,
  deadline: number,
  read: (client: PoolClient, epoch: number, home: NonNullable<Awaited<ReturnType<typeof readPartition>>>) => Promise<T>,
): Promise<T> {
  return withBoundedReadOnlyTransaction(
    pool,
    deadline,
    async (client) => {
      const home = await readPartition(client, partition);
      if (!home || home.writeState === 'moved') throw new ProblemError('partition_unavailable');
      return read(client, home.epoch, home);
    },
    readOptions,
  );
}
async function generation(client: PoolClient, input: RealmRankRequest): Promise<string> {
  const result = await client.query<{ generation: string }>(
    `SELECT generation::text FROM rating.realm_rank_generation
     WHERE partition_no=$1 AND question_id=$2 AND population_id=$3`,
    [input.partition, input.questionId, input.realmId],
  );
  return result.rows[0]?.generation ?? '0';
}

/** Production native Search port. No caller-supplied eligibility or disclosure flags are accepted. */
export function createRealmRankSource(deps: Dependencies): RealmRankSource {
  const capabilities = ratingCapabilities(deps);
  return {
    async page(actor, input, { deadline }) {
      if (
        routeOf(input.realmId) === null ||
        input.realmId === GLOBAL_CONTEXT.id ||
        routeOf(input.questionId) === null ||
        input.sort !== 'score_desc' ||
        !Number.isInteger(input.partition) ||
        input.partition < 0 ||
        input.partition > 4095 ||
        !Number.isInteger(input.limit) ||
        input.limit < 1 ||
        input.limit > 100
      )
        throw new ProblemError('invalid_request');
      const authorizeRealm = async () => {
        if (!(await readRealm(deps, actor, input.realmId, { deadline }))) throw new ProblemError('not_found');
      };
      await authorizeRealm();
      const readQuestion = async () => {
        const question = await readVisibleRatingQuestion(deps, actor, input.questionId, deadline);
        if (!question || (question.realmId !== null && question.realmId !== input.realmId))
          throw new ProblemError('not_found');
        if (question.lifecycleState === 'retired') throw new RealmRankQuestionUnavailableError('retired');
        if (!realmRankQuestionEligible(question)) throw new ProblemError('invalid_request');
        return question;
      };
      const question = await readQuestion();
      const identity = ratingQuestionIdentity(question);
      const publication = questionPublication(question);
      const authority = actor.kind === 'anonymous' ? actor : { ...actor, scopes: [...new Set(actor.scopes)].sort() };
      const scope = `rating.realm-rank.v1\0${JSON.stringify({
        realm: input.realmId,
        question: input.questionId,
        identity,
        publication,
        partition: input.partition,
        sort: input.sort,
        limit: input.limit,
        authority: createHash('sha256').update(JSON.stringify(authority)).digest('hex'),
      })}`;
      const after =
        input.cursor === undefined ? null : decode(deps.tokens, scope, input.cursor, capabilities.clock().getTime());
      if (after && partitionOf(routeOf(after.subject)!) !== input.partition) throw new ProblemError('invalid_cursor');
      const populationRoute = routeOf(input.realmId)!;
      const readPrior = () =>
        observe(deps.pool, partitionOf(populationRoute), deadline, async (client) => {
          const freshness = await readFreshness.run(client, {
            route: populationRoute,
            population_id: input.realmId,
          });
          const result = await client.query<{
            generation: string;
            active: boolean;
            identity: string | null;
          }>(
            `SELECT generation::text,start_count IS NOT NULL AS active, question_identity AS identity FROM rating.population_prior_epoch
           WHERE route=$1 AND question_id=$2 AND population_id=$3`,
            [populationRoute, input.questionId, input.realmId],
          );
          return {
            ...(result.rows[0] ?? {
              generation: '0',
              active: false,
              identity: null,
            }),
            updating: freshness!.updating,
          };
        });
      const prior = await readPrior();
      const observed = await observe(deps.pool, input.partition, deadline, async (client, epoch) => {
        const current = await generation(client, input);
        if (after && (after.generation !== current || after.epoch !== epoch || after.prior !== prior.generation))
          throw new ProblemError('invalid_cursor');
        // This port proves only the scored set. An empty scored page never proves an unscored complement.
        if (!prior.active || prior.identity !== identity) return { generation: current, epoch, rows: [] as Row[] };
        // Separate first/continuation statements retain a strict composite B-tree seek without an OR filter.
        const parameters: unknown[] = [
          input.partition,
          input.questionId,
          input.realmId,
          prior.generation,
          input.limit,
          identity,
        ];
        if (after) parameters.push(after.score, after.subject);
        const result = await client.query<Row>(
          `SELECT rank.subject_id::text AS "subjectId",rank.count::text,rank.mean::text,rank.score::text,
                  rank.prior_epoch AS "priorEpoch",rank.revision::text,rank.as_of AS "asOf",
                  figure.pending_position IS NOT NULL AS updating
           FROM rating.realm_rank AS rank
           JOIN rating.public_figure AS figure
             ON figure.route=get_byte(uuid_send(rank.subject_id),10)*256+get_byte(uuid_send(rank.subject_id),11)
            AND figure.question_id=rank.question_id AND figure.population_id=rank.population_id
            AND figure.subject_id=rank.subject_id
           WHERE rank.partition_no=$1 AND rank.question_id=$2 AND rank.population_id=$3 AND rank.prior_generation=$4 AND rank.question_identity=$6
           ${after ? 'AND (rank.score,rank.subject_id) < ($7::numeric,$8::uuid)' : ''}
           ORDER BY rank.score DESC,rank.subject_id DESC LIMIT $5`,
          parameters,
        );
        return { generation: current, epoch, rows: result.rows };
      });
      if (prior.updating && observed.rows.length === 0) throw new RealmRankQuestionUnavailableError('unavailable');
      const candidates: RealmRankCandidate[] = [];
      for (const row of observed.rows) {
        const route = routeOf(row.subjectId)!;
        const check = await accessCheck(
          deps.access,
          actor,
          'subject:read',
          {
            route,
            id: row.subjectId,
            eligibility: subjectReadEligibility({ route, id: row.subjectId }),
          },
          { pool: deps.pool, deadline },
        );
        const readable = await withBoundedReadConnection(
          deps.pool,
          deadline,
          async (client) => {
            const identity = await readIdentity.run(client, {
              route,
              subject_id: row.subjectId,
              partition_no: input.partition,
              link_consumer: '',
              observe_global_heads: false,
            });
            return identity && identity.redirect === null && (await check(client));
          },
          readOptions,
        );
        if (!readable) continue;
        const count = Number(row.count);
        if (!Number.isSafeInteger(count)) throw new Error('Realm rank count exceeds safe range');
        candidates.push({
          ...row,
          count,
          mean: Number(row.mean) * (input.questionId === STANDARD_QUESTION_ID ? 1 : 2),
          score: Number(row.score) * (input.questionId === STANDARD_QUESTION_ID ? 1 : 2),
          asOf: row.asOf.toISOString(),
          updating: row.updating || prior.updating,
        });
      }
      await authorizeRealm();
      const latestQuestion = await readQuestion();
      if (questionPublication(latestQuestion) !== publication) throw new ProblemError('invalid_cursor');
      const latest = await readPrior();
      await observe(deps.pool, input.partition, deadline, async (client, epoch) => {
        if (
          epoch !== observed.epoch ||
          (await generation(client, input)) !== observed.generation ||
          latest.generation !== prior.generation ||
          latest.active !== prior.active ||
          latest.identity !== prior.identity ||
          latest.updating !== prior.updating
        )
          throw new ProblemError('invalid_cursor');
      });
      const last = observed.rows.at(-1);
      return {
        question: ratingQuestionView(question),
        candidates,
        // No lookahead, counts or refill. A full consumed batch may lead to one empty terminal page.
        next:
          last && observed.rows.length === input.limit
            ? encode(
                deps.tokens,
                scope,
                {
                  generation: observed.generation,
                  prior: prior.generation,
                  epoch: observed.epoch,
                  score: last.score,
                  subject: last.subjectId,
                  at: capabilities.clock().getTime(),
                },
                capabilities,
              )
            : null,
      };
    },
  };
}

type PriorObservation = {
  home: Readonly<{ partition: number; epoch: number; position: string }>;
  generation: string;
  active: boolean;
  identity: string | null;
  updating: boolean;
};

async function readPriorObservation(
  pool: Pool,
  realmId: string,
  questionId: string,
  deadline: number,
): Promise<PriorObservation> {
  const route = routeOf(realmId)!;
  return observe(pool, partitionOf(route), deadline, async (client, epoch, home) => {
    const freshness = await readFreshness.run(client, { route, population_id: realmId });
    if (!freshness) throw new Error('Rating prior freshness is unavailable');
    const result = await client.query<{ generation: string; active: boolean; identity: string | null }>(
      `SELECT generation::text,start_count IS NOT NULL AS active,question_identity AS identity
       FROM rating.population_prior_epoch WHERE route=$1 AND question_id=$2 AND population_id=$3`,
      [route, questionId, realmId],
    );
    return {
      ...(result.rows[0] ?? { generation: '0', active: false, identity: null }),
      updating: freshness.updating,
      home: { partition: partitionOf(route), epoch, position: home.position.toString() },
    };
  });
}

function authorityDigest(actor: Actor): string {
  const authority = actor.kind === 'anonymous' ? actor : { ...actor, scopes: [...new Set(actor.scopes)].sort() };
  return createHash('sha256').update(JSON.stringify(authority)).digest('hex');
}

/** Native observations, canonical score/name/ID and name/ID candidates, and exact figure primitives.
 * Search owns admitted predicate composition and disclosure. The compatibility page remains scored-only.
 */
export function createRealmRankOrderSource(deps: Dependencies): RealmRankOrderSource {
  const canonicalNames = createSubjectCanonicalNames(deps.pool);
  const reobserve = async (
    actor: Actor,
    input: Readonly<{ realmId: string; questionId: string }>,
    expected: RealmRankOrderObservation,
    deadline: number,
  ) => {
    const current = await source.observe(actor, input, { deadline });
    if (
      current.populationId !== expected.populationId ||
      current.questionIdentity !== expected.questionIdentity ||
      current.questionRevision !== expected.questionRevision ||
      current.questionPublication !== expected.questionPublication ||
      current.questionProvenance !== expected.questionProvenance ||
      current.priorGeneration !== expected.priorGeneration ||
      current.priorEpoch !== expected.priorEpoch ||
      current.priorIdentity !== expected.priorIdentity ||
      current.priorActive !== expected.priorActive ||
      current.priorUpdating !== expected.priorUpdating ||
      current.realmAuthority !== expected.realmAuthority ||
      current.realmRevision !== expected.realmRevision ||
      current.publicationGeneration !== expected.publicationGeneration ||
      JSON.stringify(current.scoredHomes) !== JSON.stringify(expected.scoredHomes) ||
      current.canonicalPopulation.generation !== expected.canonicalPopulation?.generation ||
      JSON.stringify(current.canonicalPopulation.homes) !== JSON.stringify(expected.canonicalPopulation?.homes) ||
      current.populationHome.partition !== expected.populationHome?.partition ||
      current.populationHome.epoch !== expected.populationHome?.epoch ||
      current.populationHome.position !== expected.populationHome?.position
    )
      throw new ProblemError('search_restart_required');
  };
  // Reobserve even empty batches. Caller-held metadata never replaces current Realm/question authority.
  const checked = async <T>(
    actor: Actor,
    input: Readonly<{ realmId: string; questionId: string }>,
    expected: RealmRankOrderObservation,
    deadline: number,
    partition: number,
    read: (
      client: PoolClient,
      epoch: number,
      home: NonNullable<Awaited<ReturnType<typeof readPartition>>>,
    ) => Promise<T>,
  ): Promise<T> => {
    await reobserve(actor, input, expected, deadline);
    const result = await observe(deps.pool, partition, deadline, read);
    await reobserve(actor, input, expected, deadline);
    return result;
  };
  const source: RealmRankOrderSource = {
    async observe(actor, input, { deadline }) {
      actor = structuredClone(actor);
      input = { realmId: input.realmId, questionId: input.questionId };
      if (routeOf(input.realmId) === null || input.realmId === GLOBAL_CONTEXT.id || routeOf(input.questionId) === null)
        throw new ProblemError('invalid_request');
      const realm = await readRealm(deps, actor, input.realmId, { deadline });
      if (!realm) throw new ProblemError('not_found');
      const question = await readVisibleRatingQuestion(deps, actor, input.questionId, deadline);
      if (!question || (question.realmId !== null && question.realmId !== input.realmId))
        throw new ProblemError('not_found');
      if (question.lifecycleState === 'retired') throw new RealmRankQuestionUnavailableError('retired');
      if (!realmRankQuestionEligible(question)) throw new ProblemError('invalid_request');
      const questionIdentity = ratingQuestionIdentity(question);
      const prior = await readPriorObservation(deps.pool, input.realmId, input.questionId, deadline);
      // A pending population cannot prove eligibility, including for an empty scored set.
      if (prior.updating) throw new ProblemError('index_not_ready');
      const priorActive = prior.active && prior.identity === questionIdentity;
      if (priorActive && (!Number.isSafeInteger(Number(prior.generation)) || Number(prior.generation) < 1))
        throw new Error('Invalid prior generation');
      const publication = await withBoundedReadConnection(
        deps.pool,
        deadline,
        (client) =>
          client.query<{
            partition: number;
            generation: string;
            epoch: number | null;
            position: string | null;
            state: string | null;
            canonicalGeneration: string | null;
            canonicalRevision: string | null;
          }>(
            `SELECT publication.partition_no AS partition,publication.generation::text,
                    home.epoch,home.position::text,home.write_state AS state,
                    canonical.canonical_generation::text AS "canonicalGeneration",
                    canonical.revision::text AS "canonicalRevision"
             FROM rating.realm_rank_generation AS publication
             LEFT JOIN core.partition AS home ON home.partition_no=publication.partition_no
             LEFT JOIN rating.realm_rank_canonical_state AS canonical ON canonical.partition_no=publication.partition_no
             WHERE publication.question_id=$1 AND publication.population_id=$2
             ORDER BY publication.partition_no LIMIT 4097`,
            [input.questionId, input.realmId],
          ),
        readOptions,
      );
      if (publication.rows.length > 4096) throw new ProblemError('index_not_ready');
      // Committed rows, rather than a sequence advanced by an uncommitted writer, certify publication.
      const scoredHomes = publication.rows.map((row, index): RealmRankScoredHome => {
        if (row.epoch === null || row.position === null || row.state === null || row.state === 'moved')
          throw new ProblemError('partition_unavailable');
        if (
          !Number.isInteger(row.partition) ||
          row.partition < 0 ||
          row.partition > 4095 ||
          (index > 0 && row.partition <= publication.rows[index - 1]!.partition) ||
          !Number.isSafeInteger(row.epoch) ||
          row.epoch < 1 ||
          !/^[0-9]+$/.test(row.position) ||
          !/^[1-9][0-9]*$/.test(row.generation) ||
          (row.canonicalGeneration !== null && !/^[1-9][0-9]*$/.test(row.canonicalGeneration)) ||
          (row.canonicalRevision !== null && !/^[1-9][0-9]*$/.test(row.canonicalRevision))
        )
          throw new ProblemError('index_not_ready');
        return {
          partition: row.partition,
          generation: row.generation,
          epoch: row.epoch,
          position: row.position,
          canonicalGeneration: row.canonicalGeneration,
          canonicalRevision: row.canonicalRevision,
        };
      });
      const canonicalPopulation = await canonicalNames.observe({ deadline });
      return {
        populationId: input.realmId,
        questionPublication: questionPublication(question),
        questionProvenance: question.realmId ?? GLOBAL_CONTEXT.id,
        populationHome: prior.home,
        question: ratingQuestionView(question),
        questionIdentity,
        questionRevision: question.revision,
        priorGeneration: prior.generation,
        priorEpoch: priorActive ? Number(prior.generation) : null,
        priorIdentity: prior.identity,
        priorActive,
        priorUpdating: prior.updating,
        realmAuthority: authorityDigest(actor),
        realmRevision: `${realm.headRevisionId}:${realm.state}:${realm.visibility}`,
        publicationGeneration: createHash('sha256').update(JSON.stringify(scoredHomes)).digest('hex'),
        scoredHomes,
        canonicalPopulation,
      };
    },

    async readCanonicalPartition(actor, input, observation, { deadline }) {
      if (input.realmId !== observation.populationId || input.questionId !== observation.question.id)
        throw new ProblemError('invalid_request');
      const request = {
        partition: input.partition,
        after: input.after === null ? null : { ...input.after },
        limit: input.limit,
      };
      const selected = { realmId: input.realmId, questionId: input.questionId };
      await reobserve(actor, selected, observation, deadline);
      const page = await canonicalNames.read(request, observation.canonicalPopulation, { deadline });
      const proof = await source.proveFigures(
        actor,
        {
          ...selected,
          partition: request.partition,
          subjectIds: page.candidates.map(({ id }) => id),
        },
        observation,
        { deadline },
      );
      if (proof.epoch !== page.home.epoch || proof.position.toString() !== page.home.position)
        throw new ProblemError('search_restart_required');
      const figures = new Map(proof.figures.map((figure) => [figure.subjectId, figure]));
      if (figures.size !== page.candidates.length) throw new ProblemError('index_not_ready');
      await reobserve(actor, selected, observation, deadline);
      return {
        partition: request.partition,
        epoch: page.home.epoch,
        position: proof.position,
        candidates: page.candidates.map((candidate) => {
          const proof = figures.get(candidate.id);
          if (!proof) throw new ProblemError('index_not_ready');
          return { ...candidate, proof };
        }),
      };
    },

    async listScoredPartitions(actor, input, observation, { deadline }) {
      if (
        routeOf(input.realmId) === null ||
        input.realmId === GLOBAL_CONTEXT.id ||
        input.questionId !== observation.question.id ||
        !observation.priorActive ||
        observation.priorEpoch === null
      )
        throw new ProblemError('invalid_request');
      const populationRoute = routeOf(input.realmId)!;
      return checked(actor, input, observation, deadline, partitionOf(populationRoute), async (client) => {
        const result = await client.query<{ partition: number }>(
          `SELECT partition_no AS partition FROM rating.realm_rank_generation
           WHERE question_id=$1 AND population_id=$2
           ORDER BY partition_no LIMIT 4097`,
          [input.questionId, input.realmId],
        );
        if (
          result.rows.length > 4096 ||
          result.rows.some(
            ({ partition }, index) =>
              !Number.isInteger(partition) ||
              partition < 0 ||
              partition > 4095 ||
              (index > 0 && partition <= result.rows[index - 1]!.partition),
          )
        )
          throw new Error('Rank partition inventory is incomplete');
        return result.rows.map(({ partition }) => partition);
      });
    },

    async readScoredPartition(actor, input, observation, { deadline }) {
      if (
        routeOf(input.realmId) === null ||
        input.realmId === GLOBAL_CONTEXT.id ||
        input.questionId !== observation.question.id ||
        !Number.isInteger(input.partition) ||
        input.partition < 0 ||
        input.partition > 4095 ||
        !Number.isInteger(input.limit) ||
        input.limit < 1 ||
        input.limit > 200 ||
        !observation.priorActive ||
        observation.priorEpoch === null
      )
        throw new ProblemError('invalid_request');
      if (
        input.after !== null &&
        (!/^(?:[0-9]|10)(?:\.[0-9]{1,4})?$/.test(input.after.score) ||
          routeOf(input.after.subjectId) === null ||
          partitionOf(routeOf(input.after.subjectId)!) !== input.partition)
      )
        throw new ProblemError('invalid_cursor');
      return checked(actor, input, observation, deadline, input.partition, async (client, epoch, home) => {
        const current = await generation(client, {
          realmId: input.realmId,
          questionId: input.questionId,
          partition: input.partition,
          sort: 'score_desc',
          limit: input.limit,
        });
        const parameters: unknown[] = [
          input.partition,
          input.questionId,
          input.realmId,
          observation.questionIdentity,
          observation.priorGeneration,
          observation.priorEpoch,
          input.limit,
        ];
        if (input.after) parameters.push(input.after.score, input.after.subjectId);
        const rows = await client.query<Row & { securityRevision: string }>(
          `SELECT rank.subject_id::text AS "subjectId",rank.count::text,rank.mean::text,rank.score::text,
                  rank.prior_epoch AS "priorEpoch",rank.revision::text,rank.as_of AS "asOf",
                  figure.pending_position IS NOT NULL AS updating,subject.security_revision::text AS "securityRevision"
           FROM rating.realm_rank AS rank
           JOIN rating.public_figure AS figure
             ON figure.route=get_byte(uuid_send(rank.subject_id),10)*256+get_byte(uuid_send(rank.subject_id),11)
            AND figure.question_id=rank.question_id AND figure.population_id=rank.population_id
            AND figure.subject_id=rank.subject_id
           JOIN semantic.subject AS subject
             ON subject.route=get_byte(uuid_send(rank.subject_id),10)*256+get_byte(uuid_send(rank.subject_id),11)
            AND subject.subject_id=rank.subject_id
           WHERE rank.partition_no=$1 AND rank.question_id=$2 AND rank.population_id=$3
             AND rank.question_identity=$4 AND rank.prior_generation=$5 AND rank.prior_epoch=$6
           ${input.after ? 'AND (rank.score,rank.subject_id) < ($8::numeric,$9::uuid)' : ''}
           ORDER BY rank.score DESC,rank.subject_id DESC LIMIT $7`,
          parameters,
        );
        if (rows.rows.some(({ updating }) => updating || observation.priorUpdating))
          throw new ProblemError('index_not_ready');
        return {
          partition: input.partition,
          epoch,
          position: BigInt(home.position),
          generation: current,
          candidates: rows.rows.map((row) => {
            const securityRevision = Number(row.securityRevision);
            if (!Number.isSafeInteger(securityRevision) || securityRevision < 0)
              throw new Error('Invalid subject revision');
            return {
              ...row,
              count: Number(row.count),
              mean: Number(row.mean) * (input.questionId === STANDARD_QUESTION_ID ? 1 : 2),
              score: Number(row.score) * (input.questionId === STANDARD_QUESTION_ID ? 1 : 2),
              asOf: row.asOf.toISOString(),
              updating: row.updating || observation.priorUpdating,
              securityRevision,
            };
          }),
        };
      });
    },

    async readScoredCanonicalPartition(actor, input, observation, { deadline }) {
      const request = copyScoredCanonicalRequest(input);
      if (
        request.realmId === GLOBAL_CONTEXT.id ||
        request.realmId !== observation.populationId ||
        request.questionId !== observation.question.id ||
        !observation.priorActive ||
        observation.priorUpdating ||
        observation.priorEpoch === null ||
        observation.priorIdentity !== observation.questionIdentity ||
        !Array.isArray(observation.scoredHomes) ||
        observation.scoredHomes.length > 4096 ||
        !Array.isArray(observation.canonicalPopulation?.homes) ||
        observation.canonicalPopulation.homes.length > 4096
      )
        throw new ProblemError('invalid_request');
      // No caller-owned authority, observation, or continuation remains live across suspension.
      const expected = structuredClone(observation);
      const authority = structuredClone(actor);
      return checked(authority, request, expected, deadline, request.partition, (client, epoch, home) =>
        readScoredCanonicalPartition(client, request, expected, { epoch, position: BigInt(home.position) }),
      );
    },

    async proveFigures(actor, input, observation, { deadline }) {
      if (
        routeOf(input.realmId) === null ||
        input.realmId === GLOBAL_CONTEXT.id ||
        input.questionId !== observation.question.id ||
        !Number.isInteger(input.partition) ||
        input.partition < 0 ||
        input.partition > 4095 ||
        !Array.isArray(input.subjectIds) ||
        input.subjectIds.length > 256
      )
        throw new ProblemError('invalid_request');
      const pairs = input.subjectIds.map((subjectId) => ({ subjectId, route: routeOf(subjectId) }));
      if (
        pairs.some(({ route }) => route === null || partitionOf(route!) !== input.partition) ||
        new Set(input.subjectIds).size !== input.subjectIds.length
      )
        throw new ProblemError('invalid_request');
      return checked(actor, input, observation, deadline, input.partition, async (client, epoch, home) => {
        if (observation.priorUpdating) throw new ProblemError('index_not_ready');
        if (pairs.length === 0)
          return { partition: input.partition, epoch, position: BigInt(home.position), figures: [] };
        const result = await client.query<{
          subjectId: string;
          count: string | null;
          mean: string | null;
          score: string | null;
          priorEpoch: number | null;
          revision: string | null;
          asOf: Date | null;
          identity: string | null;
          priorGeneration: string | null;
          pending: boolean;
          rankIdentity: string | null;
          rankGeneration: string | null;
          rankScore: string | null;
        }>(
          `WITH requested AS (
             SELECT * FROM unnest($1::uuid[],$2::integer[]) AS input(subject_id,route)
           )
           SELECT requested.subject_id::text AS "subjectId",figure.count::text,figure.mean::text,figure.score::text,
                  figure.prior_epoch AS "priorEpoch",figure.revision::text,figure.as_of AS "asOf",
                  figure.question_identity AS identity,figure.published_prior_generation::text AS "priorGeneration",
                  figure.pending_position IS NOT NULL AS pending,
                  rank.question_identity AS "rankIdentity",rank.prior_generation::text AS "rankGeneration",
                  rank.score::text AS "rankScore"
           FROM requested
           LEFT JOIN rating.public_figure AS figure
             ON figure.route=requested.route AND figure.question_id=$3 AND figure.population_id=$4
            AND figure.subject_id=requested.subject_id
           LEFT JOIN rating.realm_rank AS rank
             ON rank.partition_no=$5 AND rank.question_id=$3 AND rank.population_id=$4
            AND rank.subject_id=requested.subject_id
           ORDER BY requested.subject_id`,
          [
            pairs.map(({ subjectId }) => subjectId),
            pairs.map(({ route }) => route),
            input.questionId,
            input.realmId,
            input.partition,
          ],
        );
        if (
          result.rows.length !== pairs.length ||
          new Set(result.rows.map(({ subjectId }) => subjectId)).size !== pairs.length
        )
          throw new Error('Figure eligibility observation is incomplete');
        const figures = result.rows.map((row): RealmRankFigureProof => {
          const count = row.count === null ? null : Number(row.count);
          const figureIdentityMatches = row.identity === observation.questionIdentity;
          const eligibleByPrior =
            observation.priorActive &&
            observation.priorIdentity === observation.questionIdentity &&
            row.priorGeneration === observation.priorGeneration;
          const currentRank =
            eligibleByPrior &&
            row.rankIdentity === observation.questionIdentity &&
            row.rankGeneration === observation.priorGeneration &&
            row.rankScore !== null;
          const eligibleFigure =
            eligibleByPrior && figureIdentityMatches && count !== null && count >= 5 && row.score !== null;
          if (currentRank !== eligibleFigure) throw new Error('Figure and ordered-rank publication disagree');
          const scored = currentRank && eligibleFigure;
          if (count !== null && (!Number.isSafeInteger(count) || count < 0)) throw new Error('Invalid figure count');
          if (row.mean !== null && !Number.isFinite(Number(row.mean))) throw new Error('Invalid figure mean');
          if (row.score !== null && !Number.isFinite(Number(row.score))) throw new Error('Invalid figure score');
          if (row.revision !== null && !/^[1-9][0-9]{0,18}$/.test(row.revision))
            throw new Error('Invalid figure revision');
          const figure =
            count === null ||
            count < 5 ||
            !figureIdentityMatches ||
            row.mean === null ||
            row.revision === null ||
            !row.asOf
              ? null
              : {
                  subjectId: row.subjectId,
                  count,
                  mean: Number(row.mean) * (input.questionId === STANDARD_QUESTION_ID ? 1 : 2),
                  score: scored ? Number(row.score) * (input.questionId === STANDARD_QUESTION_ID ? 1 : 2) : null,
                  priorEpoch: scored ? (row.priorEpoch === null ? null : Number(row.priorEpoch)) : null,
                  revision: row.revision,
                  asOf: row.asOf.toISOString(),
                };
          if (row.pending || observation.priorUpdating || (scored && figure === null))
            throw new Error('Selected figure publication is incomplete');
          return {
            subjectId: row.subjectId,
            scored,
            figure,
            updating: false,
          };
        });
        return { partition: input.partition, epoch, position: BigInt(home.position), figures };
      });
    },
  };
  return source;
}
