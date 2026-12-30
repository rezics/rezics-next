import { isDeepStrictEqual } from 'node:util';
import { digest } from './public-filter-registration.ts';
import { advanceScorePosition, resumeScorePosition } from './subject-score-checkpoint.ts';
import type { SubjectScoreOperand } from './subject-score-plan.ts';
import { subjectScoreOwners, type SubjectScoreMeter } from './subject-score-disclosure.ts';
import { scoredBookCharacterMatch } from './book-character-index.ts';
import type { PublicFilterProjectionMeaning, PublicFilterSource, PublicSourceBootstrap } from '../semantic/index.ts';
import { openScoreLayout, orderedSubjectNominations } from './subject-score-ordered.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerContext, PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import type {
  CustodyPreparationFrontier,
  CustodyRegistration,
  CustodyUse,
  PublicFilterCustody,
} from './public-filter-custody-contract.ts';
import type { PublicFilterPreparationSegmentEntry } from './public-filter-preparation-segment.ts';
import { PUBLIC_FILTER_PREPARATION_BYTE_LIMIT } from './public-filter-budget.ts';
import type { SearchHit, SearchResult } from './query.ts';
import {
  SUBJECT_LITERAL_STEP_BYTES,
  SUBJECT_LITERAL_STEP_ITERATORS,
  type SubjectLiteralStep,
  type SubjectNomination,
} from './subject-literal-step.ts';

const unavailable = () => new SearchUnavailableError('Unproved Subject literal prefix');

/** An exact total for a keyed batch proves which nominations matched the full tree.
 * Only the three-clause scorer also promises one wire score for every supplied ID. */
function reconcileSubjectScores(
  nominations: readonly SubjectNomination[],
  scored: boolean,
  evidence: Pick<SearchResult, 'hits' | 'total'>,
) {
  const { hits, total } = evidence;
  const byId = new Map(hits.map((hit) => [hit.id, hit]));
  if (
    total.relation !== 'exact' ||
    total.value !== hits.length ||
    byId.size !== hits.length ||
    (scored && hits.length !== nominations.length)
  )
    throw unavailable();
  const ordered: SearchHit[] = [];
  for (const candidate of nominations) {
    if ((candidate.score !== undefined) !== scored) throw unavailable();
    const hit = byId.get(candidate.id);
    if (!hit && !scored) continue;
    if (
      !hit ||
      hit.index !== candidate.index ||
      hit.partition !== candidate.partition ||
      hit.securityRevision !== candidate.securityRevision ||
      hit.sort.length !== 2 ||
      hit.sort[1] !== candidate.id ||
      typeof hit.sort[0] !== 'number' ||
      !Number.isFinite(hit.sort[0]) ||
      hit.sort[0] <= 0 ||
      (candidate.score !== undefined && Math.fround(hit.sort[0]) !== Math.fround(candidate.score)) ||
      !hit.engineEvidence
    )
      throw unavailable();
    ordered.push(hit);
    byId.delete(candidate.id);
  }
  if (byId.size) throw unavailable();
  return ordered;
}

type ScoreRead = {
  queried: PublicFilterQueriedObservation;
  operand: SubjectScoreOperand;
  expires: number;
  context: PublicFilterConsumerContext;
  meter: SubjectScoreMeter;
  meaning: PublicFilterProjectionMeaning;
  source: Pick<PublicFilterSource, 'readPublicFilterSubjectIdentities'>;
  step?: SubjectLiteralStep;
  search: OpenSearch;
  measure(body: unknown): number;
};

type Evidence = Pick<SearchResult, 'hits' | 'total'>;

/** One attempt against one leased reader. The caller commits these rows and the successor in one CAS. */
async function prepareSubjectLiteral(
  input: ScoreRead & {
    build: string;
    workBytes: number;
    publication: string | null;
    frontier: CustodyPreparationFrontier;
    evidence(ids: string[], primaries: number): Promise<Evidence>;
  },
) {
  const {
    queried: { consumer, snapshot },
    build,
    publication,
    operand,
    context,
    frontier,
    meter,
    meaning,
  } = input;
  const { literal } = operand;
  const { cost } = meter;
  const first = frontier.state === 'missing';
  const { next, version, ordered } = resumeScorePosition(frontier.after);
  if (
    snapshot.kind !== 'pit' ||
    consumer.meaningDigest !== meaning.digest ||
    !consumer.readDefinition ||
    !input.source.readPublicFilterSubjectIdentities ||
    frontier.rawExhausted ||
    frontier.outputCount !== frontier.rawCount ||
    (first
      ? frontier.after !== undefined || frontier.rawCount !== 0
      : frontier.state !== 'building' || !frontier.literal || next < 0 || version < 1)
  )
    throw unavailable();

  // A held PIT cannot change allocations. The first turn verifies the physical
  // UUID and shard count together. Ordered checkpoints retain that count even
  // for empty turns. A signed posting checkpoint always belongs to one primary.
  const layout = first ? await openScoreLayout(input.search, input.queried) : undefined;
  const primaries = layout?.primaries ?? ordered?.primaries ?? 1;
  const planDigest = digest([
    primaries,
    'subject-catalogue-score-v2',
    build,
    publication,
    consumer.physicalTarget,
    consumer.incarnation,
    consumer.consumerGeneration,
    consumer.projectionGeneration,
    consumer.readDefinition,
    meaning.digest,
    operand,
  ]);
  // Reserve the signed dispatch, keyed evidence and one direct identity window. A failed dispatch stays paid.
  // Include the admission keys, retained row per winner and a possible local drain notification.
  const quota = Math.min(100, Math.floor((meter.inputLimit - cost.inputKeys - 32) / 4));
  if (
    quota < 1 ||
    cost.engineSearches + 2 > 4 ||
    cost.statements + (first ? 6 : 5) > 16 ||
    cost.frontierWrites ||
    cost.resultWrites + quota + 3 > 1000
  )
    throw unavailable();
  cost.inputKeys += quota;
  cost.candidates += quota;
  meter.check();
  // The first successful checkpoint selects the reader for this entire build.
  // A failed dispatch, a lost receipt or a changed capability cannot move an existing prefix.
  let native;
  if (!ordered && primaries === 1 && input.step) {
    cost.engineRequests += 2;
    cost.engineSearches++;
    cost.engineIteratorSteps += SUBJECT_LITERAL_STEP_ITERATORS;
    cost.bytes += SUBJECT_LITERAL_STEP_BYTES;
    meter.check();
    const received = await input.step(
      {
        index: consumer.physicalTarget,
        indexUuid: consumer.incarnation,
        pit: snapshot.pit,
        build,
        generation: 1,
        planDigest,
        literal,
        mode: operand.mode,
        types: operand.types,
        next,
        quota,
        expires: Math.min(input.expires, context.deadline, Date.now() + 60_000),
      },
      context,
    );
    if (received.status === 'advanced') {
      if (received.bytes > SUBJECT_LITERAL_STEP_BYTES || received.iteratorSteps > SUBJECT_LITERAL_STEP_ITERATORS)
        throw unavailable();
      cost.engineIteratorSteps -= SUBJECT_LITERAL_STEP_ITERATORS - received.iteratorSteps;
      cost.bytes -= SUBJECT_LITERAL_STEP_BYTES - received.bytes;
      native = received;
    } else if (!first || (received.status !== 'unsupported' && received.status !== 'absent')) throw unavailable();
  }
  if (!native && !ordered) {
    if (!layout) throw unavailable();
    if (!layout.ordered) return 'unsorted' as const;
  }
  const reply =
    native ??
    (await orderedSubjectNominations({
      search: input.search,
      measure: input.measure,
      meter,
      queried: input.queried,
      operand,
      quota,
      position: next,
      primaries,
      ...(ordered && { after: ordered.after }),
    }));
  const { hits: nominations, examined } = reply;
  if (
    examined > quota ||
    examined < nominations.length ||
    (!reply.eof && examined !== quota) ||
    reply.next < next + examined ||
    (examined === 0 && reply.next !== next) ||
    new Set(nominations.map((hit) => hit.id)).size !== nominations.length
  )
    throw unavailable();
  cost.inputKeys -= quota - examined;
  cost.candidates -= quota - examined;
  cost.rows += nominations.length;
  meter.check();

  const entries: PublicFilterPreparationSegmentEntry[] = [];
  if (nominations.length) {
    const subjects = nominations.map(({ id }) => id);
    cost.inputKeys += subjects.length;
    cost.candidates += subjects.length;
    const before = cost.engineIteratorSteps;
    const hits = reconcileSubjectScores(
      nominations,
      reply.driver === 'score',
      await input.evidence(subjects, primaries),
    );
    cost.rows += hits.length;
    if (cost.engineIteratorSteps - before > 256 * (subjects.length + 1)) throw unavailable();
    meter.check();
    const { rows, accepted } = await subjectScoreOwners({
      hits,
      types: operand.types,
      phase: 'prepare',
      context,
      meter,
      source: input.source,
      meaning,
    });
    for (const position of accepted) {
      const hit = hits[position]!;
      // Advance every scored posting. Keep only matching rows after reconciliation and
      // before assigning retained ordinals. Serving still checks the current count.
      if (operand.bands) {
        const evidence = scoredBookCharacterMatch(hit.matched);
        if (!evidence) throw unavailable();
        if (!evidence.eligible) continue;
        hit.matched = evidence.matched;
      }
      const ordinal = frontier.rawCount + entries.length;
      entries.push({
        rawOrdinal: ordinal,
        outputOrdinal: ordinal,
        payload: { hit, owner: rows[position]! },
      });
    }
  }
  // Include SQL, both encoded control envelopes, repeated receipt and one copy of the checked payload.
  const appendBytes = 64 * 1024 + 3 * input.workBytes + 2 * Buffer.byteLength(JSON.stringify(entries));
  if (
    cost.bytes + appendBytes > PUBLIC_FILTER_PREPARATION_BYTE_LIMIT ||
    cost.statements + 4 > 16 ||
    cost.inputKeys + 32 + entries.length > meter.inputLimit ||
    cost.resultWrites + 3 + entries.length > 1000 ||
    cost.frontierWrites
  )
    throw unavailable();
  return {
    // Bind even empty turns to the same analyzed posting or type union at the append CAS.
    plan: digest([planDigest, reply.driver]),
    receipt: reply.receiptDigest,
    entries,
    examined,
    after: advanceScorePosition(reply.next, version, 'key' in reply ? reply.key : undefined, primaries),
    rawExhausted: reply.eof,
  };
}

/** The bootstrap owns the PIT between turns. An append consumes its lease in
 * the same transaction that moves the physical prefix and enrolls any EOF. */
export async function advanceSubjectScore(
  input: ScoreRead & {
    work: string;
    registration: CustodyRegistration;
    bootstrap: Omit<PublicSourceBootstrap, 'definition'>;
    lifetime: number;
    custody: Pick<PublicFilterCustody, 'renewPit' | 'openLiteralStep' | 'appendPreparationSegment'>;
    engine: OpenSearch;
    release(use: CustodyUse): Promise<void>;
    recover(queried: PublicFilterQueriedObservation): Promise<void>;
    evidence(ids: string[], use: CustodyUse, primaries: number): Promise<Evidence>;
  },
) {
  const { queried, custody, work, registration, context, meter, lifetime } = input;
  const { id: build, coveragePublication, consumer, covered } = input.bootstrap;
  if (queried.snapshot.kind !== 'pit' || !isDeepStrictEqual(queried.consumer, consumer) || !custody.openLiteralStep)
    throw unavailable();
  if (input.expires - Date.now() <= lifetime / 2) {
    const renewed = await custody.renewPit(queried, lifetime, input.engine, context);
    meter.add(renewed.cost);
    meter.check();
    if (renewed.status !== 'retained' || !isDeepStrictEqual(renewed.queried, queried)) throw unavailable();
    return;
  }
  const key = { registration, generation: 1n, build };
  const acquired = await custody.openLiteralStep({ ...key, queried, work }, context);
  meter.add(acquired.cost);
  if (acquired.status !== 'acquired') throw unavailable();
  const { use, frontier } = acquired;
  let released = false;
  try {
    meter.check();
    if (frontier.rawExhausted) {
      const sealed = acquired.queried;
      if (
        !frontier.literal ||
        sealed?.snapshot.kind !== 'prepared' ||
        sealed.snapshot.build !== build ||
        sealed.snapshot.generation !== 1n ||
        !isDeepStrictEqual(sealed.consumer, consumer)
      )
        throw unavailable();
      await input.recover(sealed);
      return;
    }
    const prepared = await prepareSubjectLiteral({
      ...input,
      build,
      workBytes: Buffer.byteLength(work),
      publication: coveragePublication ?? null,
      frontier,
      evidence: (ids, primaries) => input.evidence(ids, use, primaries),
    });
    if (prepared === 'unsorted') return prepared;
    const { rawCount, outputCount, after } = frontier;
    const { entries, rawExhausted, examined, receipt } = prepared;
    const result = await custody.appendPreparationSegment(
      {
        ...key,
        consumer,
        entries,
        rawExhausted,
        after: prepared.after,
        expected: { rawCount, outputCount, after },
        literal: { queried, use, examined, plan: prepared.plan, receipt, work },
        ...(rawExhausted && { retain: { covered, expiresAt: Date.now() + lifetime } }),
      },
      context,
    );
    released = result.status === 'appended' || result.status === 'replayed';
    meter.add(result.cost);
    meter.check();
    if (!released) throw unavailable();
    return result.status;
  } finally {
    if (!released) await input.release(use);
  }
}
