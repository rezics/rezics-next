import type { RatingAmbient, RatingCapabilityOptions } from './contract/capabilities.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  readRealm,
  readRealmIdentity,
  readRealmIdentityAt,
  snapshotReadActor,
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
import { AccessUnavailableError, CommandUnavailableError, throwAccessUnavailable } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';

import { partitionOf, routeOf } from '../route/route.ts';

import readIdentity from '../semantic/read-subject-identity.sql';

import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';
import readFreshness from './aggregate-read-freshness.sql';
import { createRankTailSource, readRankTail } from './realm-rank-tail.ts';
import readRankPrior from './realm-rank-prior.sql';
import readStandardQuestion from './realm-rank-standard-question.sql';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { readRankFigures } from './realm-rank-packets.ts';
import { createFigureSource, figureKeys, proveFigureRows, type RealmRankFigureSource } from './realm-rank-figures.ts';
import {
  createRankCatalogue,
  withLocalRankPage,
  type LocalRankPage,
  type RealmRankCatalogue,
} from './realm-rank-local.ts';
import { createRankObservations, type SelectionEvidence } from './realm-rank-observation.ts';
import type {
  RealmRankScoredOpening,
  RealmRankScoredCanonicalRequest,
  RealmRankScoredCanonicalPage,
} from './realm-rank-canonical-order.ts';
import {
  readVisibleRatingQuestion,
  readStandardDefinition,
  requireGlobalQuestionRead,
  realmRankQuestionEligible,
  type QuestionMetadata,
} from './question-directory.ts';
import { ratingQuestionIdentity, ratingQuestionView, type RatingQuestionView } from './question-view.ts';

export type { RealmRankFigureScope } from './realm-rank-figures.ts';
export type {
  RealmRankScoredCanonicalKey,
  RealmRankScoredOpening,
  RealmRankScoredCanonicalRequest,
  RealmRankScoredCanonicalPage,
} from './realm-rank-canonical-order.ts';

export type { CatalogueObservation, LocalRankPage } from './realm-rank-local.ts';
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
export interface RealmRankOrderSource extends RealmRankFigureSource {
  catalogue: RealmRankCatalogue;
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
  /** Standard-question complement after scored exhaustion. No raw repeats are returned. */
  readUnscoredCanonicalPartition: RealmRankOrderSource['readCanonicalPartition'];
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
  /** One page per canonical home followed by each remaining rank home in observation order.
   * Each page supplies one head or an explicit empty seek under the same global boundary.
   */
  readScoredCanonicalHeads(
    actor: Actor,
    input: RealmRankScoredOpening,
    observation: RealmRankOrderObservation,
    context: { deadline: number },
  ): Promise<readonly RealmRankScoredCanonicalPage[]>;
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
function questionPublication(question: QuestionMetadata, home?: { epoch: number; position: string }): string {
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
        ...(home ? [home.epoch, home.position] : []),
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
      actor = snapshotReadActor(actor);
      input = { ...input };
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
  present: boolean;
  epoch: number;
  home: Readonly<{ partition: number; epoch: number; position: string }>;
  generation: string;
  active: boolean;
  identity: string | null;
  updating: boolean;
};

function standardMetadata(row: Awaited<ReturnType<typeof readStandardQuestion.run>>) {
  const partition = partitionOf(routeOf(STANDARD_QUESTION_ID)!);
  if (!row) throw new CommandUnavailableError('deadline', partition);
  if (row.writeState === 'moved') throw new CommandUnavailableError('moved', partition, row.movedTo);
  if (row.id !== STANDARD_QUESTION_ID || row.realmId !== null) throw new ProblemError('not_found');
  const { revision, label, grain, minimumUnits, maximumUnits, stepUnits } = row;
  if (
    revision == null ||
    label == null ||
    grain == null ||
    minimumUnits == null ||
    maximumUnits == null ||
    stepUnits == null
  )
    throw new ProblemError('index_not_ready');
  const question: QuestionMetadata = {
    id: row.id,
    ownerId: row.ownerId,
    realmId: row.realmId,
    meaning: row.meaning,
    revision,
    label,
    grain,
    minimumUnits,
    maximumUnits,
    stepUnits,
    presentationLabel: row.presentationLabel,
    labelRevision: row.labelRevision,
    lifecycleState: row.lifecycleState,
    lifecycleRevision: row.lifecycleRevision,
  };
  return { question, partition, epoch: row.homeEpoch, position: row.homePosition };
}

async function standardAt(client: PoolClient) {
  const row = await nativeSourceQuery(client, readStandardQuestion, {
    question_id: STANDARD_QUESTION_ID,
    partition_no: partitionOf(routeOf(STANDARD_QUESTION_ID)!),
  });
  return standardMetadata(row);
}

/** Complete the live Global check after releasing the metadata checkout on both paths. */
async function standardRankQuestion(deps: Dependencies, actor: Actor, deadline: number) {
  const combined = await readStandardDefinition(deps, actor, deadline, standardMetadata);
  if (combined) return combined;
  const observed = await withBoundedReadConnection(deps.pool, deadline, standardAt, readOptions);
  await requireGlobalQuestionRead(deps, actor, deadline);
  return observed;
}

async function priorAt(client: PoolClient, realmId: string, questionId: string): Promise<PriorObservation> {
  const route = routeOf(realmId)!;
  const partition = partitionOf(route);
  const row = await nativeSourceQuery(client, readRankPrior, {
    partition_no: partition,
    route,
    question_id: questionId,
    population_id: realmId,
  });
  if (!row || row.writeState === 'moved') throw new ProblemError('partition_unavailable');
  return {
    present: row.epoch != null,
    epoch: row.epoch ?? 0,
    generation: row.generation ?? '0',
    active: row.active,
    identity: row.identity,
    updating: row.updating,
    home: { partition, epoch: row.homeEpoch, position: row.position },
  };
}

function authorityDigest(actor: Actor): string {
  const authority = actor.kind === 'anonymous' ? actor : { ...actor, scopes: [...new Set(actor.scopes)].sort() };
  return createHash('sha256').update(JSON.stringify(authority)).digest('hex');
}

type RankSelection = { realmId: string; questionId: string };

async function selectedEvidence(
  actor: Actor,
  input: RankSelection,
  realm: NonNullable<Awaited<ReturnType<typeof readRealmIdentity>>>,
  standard: Awaited<ReturnType<typeof standardAt>> | undefined,
  question: QuestionMetadata | null,
  readPrior: () => Promise<PriorObservation>,
) {
  if (!question || (question.realmId !== null && question.realmId !== input.realmId))
    throw new ProblemError('not_found');
  if (question.lifecycleState === 'retired') throw new RealmRankQuestionUnavailableError('retired');
  if (!realmRankQuestionEligible(question)) throw new ProblemError('invalid_request');
  const questionIdentity = ratingQuestionIdentity(question);
  const prior = await readPrior();
  // A pending population cannot prove eligibility, including for an empty scored set.
  if (prior.updating) throw new ProblemError('index_not_ready');
  const priorActive = prior.active && prior.identity === questionIdentity;
  // Deactivation advances generation without starting another active epoch.
  if (
    priorActive &&
    (!Number.isSafeInteger(prior.epoch) ||
      prior.epoch < 1 ||
      !Number.isSafeInteger(Number(prior.generation)) ||
      Number(prior.generation) < 1)
  )
    throw new ProblemError('index_not_ready');
  const live: SelectionEvidence = {
    populationId: input.realmId,
    questionPublication: questionPublication(question, standard),
    questionProvenance: question.realmId ?? GLOBAL_CONTEXT.id,
    populationHome: prior.home,
    question: ratingQuestionView(question),
    questionIdentity,
    questionRevision: question.revision,
    priorGeneration: prior.generation,
    priorEpoch: priorActive ? prior.epoch : null,
    priorIdentity: prior.identity,
    priorActive,
    priorUpdating: prior.updating,
    realmAuthority: authorityDigest(actor),
    // Restoration can preserve both the publication head and its visibility.
    realmRevision: createHash('sha256')
      .update(
        JSON.stringify([realm.headRevisionId, realm.state, realm.visibility, realm.contextId, realm.realmVersion]),
      )
      .digest('hex'),
  };
  return { live, standard, prior };
}

async function rankSelection(deps: Dependencies, actor: Actor, input: RankSelection, deadline: number) {
  if (routeOf(input.realmId) === null || input.realmId === GLOBAL_CONTEXT.id || routeOf(input.questionId) === null)
    throw new ProblemError('invalid_request');
  const realm = await readRealmIdentity(deps, actor, input.realmId, { deadline });
  if (!realm) throw new ProblemError('not_found');
  const standard =
    input.questionId === STANDARD_QUESTION_ID ? await standardRankQuestion(deps, actor, deadline) : undefined;
  const question = standard
    ? standard.question
    : await readVisibleRatingQuestion(deps, actor, input.questionId, deadline);
  return selectedEvidence(actor, input, realm, standard, question, () =>
    withBoundedReadConnection(
      deps.pool,
      deadline,
      (client) => priorAt(client, input.realmId, input.questionId),
      readOptions,
    ),
  );
}

function catalogueIO(deps: Dependencies) {
  return {
    async selection(actor: Actor, input: RankSelection, deadline: number) {
      return (await rankSelection(deps, actor, input, deadline)).live;
    },
    connection<T>(deadline: number, read: (client: PoolClient) => Promise<T>) {
      return withBoundedReadConnection(deps.pool, deadline, read, readOptions);
    },
    snapshot<T>(deadline: number, read: (client: PoolClient) => Promise<T>) {
      return withBoundedReadOnlyTransaction(deps.pool, deadline, read, readOptions);
    },
    figures: readRankFigures,
  };
}

/** Installed Search is the sole consumer. Each private window proves the same
 * selection on its own snapshot, between two live authority decisions. */
export function withRealmRankPage<T>(
  deps: Dependencies,
  actor: Actor,
  realmId: string,
  deadline: number,
  work: (page: LocalRankPage) => Promise<T>,
) {
  const clock = ratingCapabilities(deps).clock;
  return withLocalRankPage(
    {
      ...catalogueIO(deps),
      async current(client, authority, input) {
        const realm = await readRealmIdentityAt(client, input.realmId, clock().toISOString());
        if (!realm) throw new ProblemError('not_found');
        const standard = await standardAt(client);
        const { live } = await selectedEvidence(authority, input, realm, standard, standard.question, () =>
          priorAt(client, input.realmId, input.questionId),
        );
        return live;
      },
    },
    actor,
    realmId,
    deadline,
    work,
  );
}

/** Native observations, canonical score/name/ID and name/ID candidates, and exact figure primitives.
 * Search owns admitted predicate composition and disclosure. The compatibility page remains scored-only.
 */
export function createRealmRankOrderSource(deps: Dependencies): RealmRankOrderSource {
  deps = { ...deps };
  const io = catalogueIO(deps);
  const canonicalNames = createSubjectCanonicalNames(deps.pool);
  const {
    observe: capture,
    selection,
    reobserve,
    readScoredCanonicalHeads,
    readScoredCanonicalPartition,
  } = createRankObservations({
    selection: io.selection,
    async inventories(input, deadline) {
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
        publicationGeneration: createHash('sha256').update(JSON.stringify(scoredHomes)).digest('hex'),
        scoredHomes,
        canonicalPopulation,
      };
    },
    withHome: (partition, deadline, read) =>
      observe(deps.pool, partition, deadline, (client, epoch, home) =>
        read(client, { epoch, position: BigInt(home.position) }),
      ),
  });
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
  const readFigures = io.figures;
  const source: RealmRankOrderSource = {
    catalogue: createRankCatalogue({ ...io, routed: capture }),
    ...createFigureSource({
      selection,
      async scopeSelection(actor, input, deadline) {
        const { live, standard, prior } = await rankSelection(deps, actor, input, deadline);
        if (!standard) throw new ProblemError('invalid_request');
        return {
          live,
          publication: questionPublication(standard.question),
          questionHome: { partition: standard.partition, epoch: standard.epoch },
          rawPrior: { present: prior.present, epoch: prior.epoch, active: prior.active },
        };
      },
      read: (keys, deadline) =>
        withBoundedReadConnection(deps.pool, deadline, (client) => readFigures(client, keys), readOptions),
    }),
    observe: capture,
    readScoredCanonicalHeads,
    readScoredCanonicalPartition,

    readUnscoredCanonicalPartition: createRankTailSource(
      (actor, request, expected, deadline) =>
        checked(actor, request, expected, deadline, request.partition, (client, epoch, home) =>
          readRankTail(client, request, expected, { epoch, position: BigInt(home.position) }),
        ),
      (...args) => source.proveFigures(...args),
    ),

    async readCanonicalPartition(actor, input, observation, { deadline }) {
      actor = snapshotReadActor(actor);
      observation = structuredClone(observation);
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
      actor = snapshotReadActor(actor);
      input = { ...input };
      observation = structuredClone(observation);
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
      actor = snapshotReadActor(actor);
      input = { ...input, after: input.after === null ? null : { ...input.after } };
      observation = structuredClone(observation);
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

    async proveFigures(actor, input, observation, { deadline }) {
      const { realmId, questionId, partition } = input;
      if (
        realmId !== observation.populationId ||
        questionId !== observation.question.id ||
        !Number.isInteger(partition) ||
        partition < 0 ||
        partition > 4095
      )
        throw new ProblemError('invalid_request');
      const keys = figureKeys(input, partition);
      const expected = structuredClone(observation);
      return checked(
        snapshotReadActor(actor),
        { realmId, questionId },
        expected,
        deadline,
        partition,
        async (client, epoch, home) => {
          const rows = keys.subject_ids.length ? await readFigures(client, keys) : [];
          const figures = proveFigureRows(keys, rows, expected).map(({ subjectId, scored, figure, updating }) => ({
            subjectId,
            scored,
            figure,
            updating,
          }));
          return { partition, epoch, position: home.position, figures };
        },
      );
    },
  };
  return source;
}
