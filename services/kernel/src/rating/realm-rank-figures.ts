import { createHash } from 'node:crypto';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { snapshotReadActor, type Actor } from './dependencies.ts';
import { storedScore, validName } from './realm-rank-canonical-order.ts';
import { checkSelection, type SelectionEvidence } from './realm-rank-observation.ts';
import type { RealmRankFigureProof, RealmRankOrderObservation } from './realm-rank.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

type Selection = Readonly<{ realmId: string; questionId: string }>;
type Request = Selection & Readonly<{ subjectIds: readonly string[] }>;
type Point = RealmRankFigureProof & Readonly<{ name: string | null; securityRevision: number }>;
type FigureBatch = Readonly<{ basis: string; figures: readonly Point[] }>;
export type RealmRankFigureScope = Readonly<{
  basis: string;
  /** Prepared observation only, with independent writer coverage and fresh authorization on every turn. */
  durableBasis: string;
  read(subjectIds: readonly string[]): Promise<FigureBatch>;
}>;

export interface RealmRankFigureSource {
  /** One trusted read-only operation. Stage results privately and await both reads before returning. */
  withFigureScope<T>(
    actor: Actor,
    input: Selection,
    context: { deadline: number },
    work: (scope: RealmRankFigureScope) => Promise<T>,
  ): Promise<T>;

  /** Standard Realm admission before enumerating a separately authorized finite set. */
  observeFigureScope(actor: Actor, input: Selection, context: { deadline: number }): Promise<SelectionEvidence>;
  /** One proof per requested ID in input order. Compare basis only across the same complete set. */
  proveFigureBatch(
    actor: Actor,
    input: Request,
    scope: SelectionEvidence,
    context: { deadline: number },
  ): Promise<FigureBatch>;
}

export type FigureRow = {
  subjectId: string;
  partition: number;
  node: string | null;
  epoch: number | null;
  position: string | null;
  state: string | null;
  generation: string | null;
  publication: string | null;
  covered: string | null;
  coverageRevision: string | null;
  name: string | null;
  securityRevision: string | null;
  count: string | null;
  mean: string | null;
  score: string | null;
  priorEpoch: number | null;
  revision: string | null;
  asOf: Date | null;
  identity: string | null;
  priorGeneration: string | null;
  pending: boolean;
  rankScore: string | null;
  rankName: string | null;
  agrees: boolean;
};

export const FIGURE_KEY_LIMIT = 256;

export function figureKeys(input: Request, partition?: number) {
  if (
    routeOf(input.realmId) === null ||
    input.realmId === GLOBAL_CONTEXT ||
    routeOf(input.questionId) === null ||
    !Array.isArray(input.subjectIds) ||
    input.subjectIds.length > FIGURE_KEY_LIMIT ||
    new Set(input.subjectIds).size !== input.subjectIds.length
  )
    throw new ProblemError('invalid_request');
  const subject_ids: string[] = [...input.subjectIds];
  const routes = subject_ids.map((id) => {
    const route = routeOf(id);
    if (route === null || (partition !== undefined && partitionOf(route) !== partition))
      throw new ProblemError('invalid_request');
    return route;
  });
  return { subject_ids, routes, question_id: input.questionId, population_id: input.realmId };
}

type Keys = ReturnType<typeof figureKeys>;
const positive = /^[1-9][0-9]{0,18}$/;

function provePoint(row: FigureRow, scope: SelectionEvidence): Point {
  const { rankScore } = row;
  const ranked = rankScore !== null;
  const securityRevision = row.securityRevision === null ? NaN : Number(row.securityRevision);
  if (
    row.pending ||
    !validName(row.name) ||
    !Number.isSafeInteger(securityRevision) ||
    securityRevision < 0 ||
    rankScore !== row.score ||
    (ranked &&
      (!row.agrees ||
        row.rankName !== row.name ||
        !row.publication ||
        row.covered !== row.generation ||
        !row.coverageRevision ||
        row.priorEpoch === null ||
        !Number.isSafeInteger(row.priorEpoch) ||
        row.priorEpoch < 1 ||
        !storedScore.test(rankScore)))
  )
    throw new ProblemError('index_not_ready');

  const count = Number(row.count);
  if (!Number.isSafeInteger(count) || count < 0 || (ranked && count < 5)) throw new ProblemError('index_not_ready');
  const point = { subjectId: row.subjectId, name: row.name, securityRevision, updating: false };
  if (count < 5 || row.identity !== scope.questionIdentity) return { ...point, scored: false, figure: null };
  if (
    row.mean === null ||
    !storedScore.test(row.mean) ||
    !row.revision ||
    !positive.test(row.revision) ||
    !row.asOf ||
    !Number.isFinite(row.asOf.getTime()) ||
    row.priorGeneration === null ||
    !/^[0-9]{1,19}$/.test(row.priorGeneration) ||
    BigInt(row.priorGeneration) > BigInt(scope.priorGeneration)
  )
    throw new ProblemError('index_not_ready');

  // An intact previous publication is unscored while a new prior converges.
  // A disagreement inside the current publication cannot be treated as a missing score.
  const current = row.priorGeneration === scope.priorGeneration;
  const scored = current && scope.priorActive;
  if (
    (current && ranked !== scored) ||
    (scored && (row.priorEpoch !== scope.priorEpoch || scope.priorIdentity !== row.identity))
  )
    throw new ProblemError('index_not_ready');
  const multiplier = scope.question.id === STANDARD_QUESTION_ID ? 1 : 2;
  return {
    ...point,
    scored,
    figure: {
      subjectId: row.subjectId,
      count,
      mean: Number(row.mean) * multiplier,
      score: scored ? Number(row.score) * multiplier : null,
      priorEpoch: scored ? row.priorEpoch : null,
      revision: row.revision,
      asOf: row.asOf.toISOString(),
    },
  };
}

/** Reconcile by exact routed ID even if PostgreSQL returns the join in another order. */
export function proveFigureRows(
  keys: Keys,
  rows: readonly FigureRow[],
  scope: SelectionEvidence | RealmRankOrderObservation,
): Point[] {
  if (scope.priorUpdating || rows.length !== keys.subject_ids.length) throw new ProblemError('index_not_ready');
  const byId = new Map(rows.map((row) => [row.subjectId, row]));
  // Only the original single-home contract carries full inventory witnesses.
  const home = 'canonicalPopulation' in scope ? scope : undefined;
  const partition = rows[0]?.partition;
  const canonical = home?.canonicalPopulation.homes.find((item) => item.partition === partition);
  const published = home?.scoredHomes.find((item) => item.partition === partition);
  return keys.subject_ids.map((id, i) => {
    const row = byId.get(id);
    if (!row || row.partition !== partitionOf(keys.routes[i]!)) throw new ProblemError('index_not_ready');
    if (
      !row.node ||
      row.node !== rows[0]?.node ||
      (row.state !== 'active' && row.state !== 'fenced') ||
      row.epoch === null ||
      row.position === null
    )
      throw new ProblemError('partition_unavailable');
    if (
      !Number.isSafeInteger(row.epoch) ||
      row.epoch < 1 ||
      !/^[0-9]+$/.test(row.position) ||
      !row.generation ||
      !positive.test(row.generation) ||
      (row.publication !== null && !positive.test(row.publication)) ||
      (row.coverageRevision !== null && !positive.test(row.coverageRevision))
    )
      throw new ProblemError('index_not_ready');
    if (
      row.partition === scope.populationHome.partition &&
      (scope.populationHome.epoch !== row.epoch || scope.populationHome.position !== row.position)
    )
      throw new ProblemError('search_restart_required');
    if (
      home &&
      (row.partition !== partition ||
        canonical?.generation !== row.generation ||
        canonical.epoch !== row.epoch ||
        canonical.position !== row.position ||
        (published?.generation ?? null) !== row.publication ||
        (published &&
          (published.epoch !== row.epoch ||
            published.position !== row.position ||
            published.canonicalGeneration !== row.covered ||
            published.canonicalRevision !== row.coverageRevision)))
    )
      throw new ProblemError('search_restart_required');
    return provePoint(row, scope);
  });
}

type FigureSelection = Readonly<{
  live: SelectionEvidence;
  publication: string;
  questionHome: { partition: number; epoch: number };
  rawPrior: { present: boolean; epoch: number; active: boolean };
}>;

/** Only preparation under the writer journal may ignore unrelated home position advances. */
function durableFigureBasis({ live, publication, questionHome, rawPrior }: FigureSelection) {
  const { partition, epoch } = live.populationHome;
  return createHash('sha256')
    .update('rating.realm-rank.prepared.v1\0')
    .update(
      JSON.stringify({
        ...live,
        questionPublication: publication,
        questionHome,
        populationHome: { partition, epoch },
        rawPrior,
      }),
    )
    .digest('hex');
}

export function createFigureSource(io: {
  selection(actor: Actor, input: Selection, deadline: number): Promise<SelectionEvidence>;
  scopeSelection(actor: Actor, input: Selection, deadline: number): Promise<FigureSelection>;
  read(keys: Keys, deadline: number): Promise<readonly FigureRow[]>;
}): RealmRankFigureSource {
  function standard(input: Selection) {
    if (input.questionId !== STANDARD_QUESTION_ID) throw new ProblemError('invalid_request');
    return { realmId: input.realmId, questionId: input.questionId };
  }
  async function prove(keys: Keys, scope: SelectionEvidence, deadline: number): Promise<FigureBatch> {
    const rows = keys.subject_ids.length ? await io.read(keys, deadline) : [];
    const figures = proveFigureRows(keys, rows, scope);
    // Stable across caller and planner ordering. Keep the per-set evidence separate from selection.
    const ordered = [...rows].sort((a, b) => (a.subjectId < b.subjectId ? -1 : a.subjectId > b.subjectId ? 1 : 0));
    const basis = createHash('sha256')
      .update(JSON.stringify([scope, ordered]))
      .digest('hex');
    return { basis, figures };
  }
  return {
    async withFigureScope(actor, input, { deadline }, work) {
      const authority = snapshotReadActor(actor);
      const selected = standard(input);
      if (!Number.isFinite(deadline)) throw new ProblemError('invalid_request');
      requireAccessDeadline(deadline);
      const cut = structuredClone(await io.scopeSelection(authority, selected, deadline));
      const opening = cut.live;
      const durableBasis = durableFigureBasis(cut);
      const basis = createHash('sha256').update(JSON.stringify(opening)).digest('hex');
      let first: string | undefined;
      let paired = false;
      let closed = false;
      let failed = false;
      let pending: Promise<void> | undefined;
      const read: RealmRankFigureScope['read'] = (subjectIds) => {
        if (closed || failed || paired || pending) {
          failed = true;
          return Promise.reject(new ProblemError('index_not_ready'));
        }
        const result = (async () => {
          requireAccessDeadline(deadline);
          const keys = figureKeys({ ...selected, subjectIds });
          const batch = await prove(keys, opening, deadline);
          if (closed || failed) throw new ProblemError('index_not_ready');
          if (first === undefined) first = batch.basis;
          else {
            if (first !== batch.basis) throw new ProblemError('search_restart_required');
            paired = true;
          }
          return batch;
        })();
        // A caught rejection or abandoned read must not allow the staged response to escape.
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
        const staged = await work({ basis, durableBasis, read });
        if (!paired || failed || pending) throw new ProblemError('index_not_ready');
        return staged;
      } finally {
        closed = true;
        if (pending) await pending;
        // A withdrawal here also supersedes any error derived from the private rows.
        const closing = await io.scopeSelection(authority, selected, deadline);
        checkSelection(closing.live, opening);
        if (durableFigureBasis(closing) !== durableBasis) throw new ProblemError('search_restart_required');
        requireAccessDeadline(deadline);
      }
    },
    async observeFigureScope(actor, input, { deadline }) {
      return io.selection(snapshotReadActor(actor), standard(input), deadline);
    },
    async proveFigureBatch(actor, input, scope, { deadline }) {
      const selected = standard(input);
      if (scope.question.id !== selected.questionId || scope.populationId !== selected.realmId)
        throw new ProblemError('invalid_request');
      const keys = figureKeys(input);
      const authority = snapshotReadActor(actor);
      const expected = structuredClone(scope);
      const current = await io.selection(authority, selected, deadline);
      checkSelection(current, expected);
      const batch = await prove(keys, current, deadline);
      checkSelection(await io.selection(authority, selected, deadline), current);
      return batch;
    },
  };
}
