import { createHash } from 'node:crypto';
import { readBookCharacterSearch, type BookCharacterBand } from '@rezics/filter';
import { scoredBookCharacterMatch } from './book-character-index.ts';
import { withQueryAccounting } from '../database/pool.ts';
import { treeByteLength } from './public-filter-codec.ts';
import type { PublicFilterCost, PublicFilterProjectionMeaning, PublicFilterSource } from '../semantic/index.ts';
import { SearchUnavailableError } from './opensearch.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerContext,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type { CustodyCost, CustodyPreparationFrontier } from './public-filter-custody-contract.ts';
import type { PublicFilterPreparationSegmentEntry } from './public-filter-preparation-segment.ts';
import { PUBLIC_FILTER_PREPARATION_BYTE_LIMIT } from './public-filter-budget.ts';
import type { SearchHit, SearchResult } from './query.ts';
import { hasPublicBookSearchShape } from './request.ts';
import {
  SUBJECT_LITERAL_STEP_BYTES,
  SUBJECT_LITERAL_STEP_ITERATORS,
  type SubjectLiteralStep,
} from './subject-literal-step.ts';

type SubjectScoreOperand =
  | { kind: 'type'; literal: string }
  | { kind: 'book-characters'; literal: string; bands: readonly BookCharacterBand[] };

/** A term in the admitted tree can still produce several tokens. Only the held reader can qualify it. */
export function subjectScoreOperand(plan: PublicCanonicalCaptureInput): SubjectScoreOperand | undefined {
  if ('purpose' in plan || 'representation' in plan) return;
  const { filterDocument: filter, text } = plan;
  if (
    plan.sort !== 'relevance' ||
    text?.kind !== 'term' ||
    !text.value.trim() ||
    Buffer.byteLength(text.value) > 4096 ||
    plan.boost !== text.value ||
    !plan.pageSize ||
    !plan.generation ||
    plan.after ||
    plan.rating ||
    plan.ratingPhase ||
    plan.facetPopulation !== undefined ||
    plan.typeFacet ||
    plan.catalogueCoverage ||
    plan.catalogueProperties ||
    plan.catalogueNameSort ||
    plan.bookTypeList ||
    !filter
  )
    return;
  if (plan.bookCharacterIndex) {
    if (plan.overflowProperties?.length !== 1 || plan.overflowProperties[0] !== 'rezics:characterCount') return;
    const bands = readBookCharacterSearch(filter);
    return bands ? { kind: 'book-characters', literal: text.value, bands } : undefined;
  }
  if (
    plan.overflowProperties?.length ||
    !('type' in filter) ||
    !hasPublicBookSearchShape({ filter }) ||
    filter.type.in.length !== 1 ||
    filter.type.in[0] !== 'schema:Book'
  )
    return;
  return { kind: 'type', literal: text.value };
}

type Meter = {
  cost: { -readonly [K in keyof CustodyCost]: number };
  inputLimit: number;
  add(cost: PublicFilterCost): void;
  check(): void;
};

const unavailable = () => new SearchUnavailableError('Unproved Subject literal prefix');

/** An exact-ID search supplies the same named clauses, highlights and wire score as ordinary relevance.
 * Its local order and total say nothing about progress through the native posting. */
function reconcile(scores: readonly SearchHit[], evidence: Pick<SearchResult, 'hits' | 'total'>) {
  if (
    evidence.total.relation !== 'exact' ||
    evidence.total.value !== scores.length ||
    evidence.hits.length !== scores.length
  )
    throw unavailable();
  const byId = new Map(evidence.hits.map((hit) => [hit.id, hit]));
  if (byId.size !== scores.length) throw unavailable();
  return scores.map((score) => {
    const hit = byId.get(score.id);
    if (
      !hit ||
      hit.index !== score.index ||
      hit.partition !== score.partition ||
      hit.securityRevision !== score.securityRevision ||
      hit.sort[1] !== score.id ||
      typeof hit.sort[0] !== 'number' ||
      typeof score.sort[0] !== 'number' ||
      Math.fround(hit.sort[0]) !== Math.fround(score.sort[0]) ||
      !hit.engineEvidence
    )
      throw unavailable();
    return hit;
  });
}

/** One attempt against one leased reader. The caller commits these rows and the successor in one CAS. */
export async function prepareSubjectLiteral(input: {
  queried: PublicFilterQueriedObservation;
  build: string;
  workBytes: number;
  publication: string;
  operand: SubjectScoreOperand;
  frontier: CustodyPreparationFrontier;
  expires: number;
  context: PublicFilterConsumerContext;
  meter: Meter;
  meaning: PublicFilterProjectionMeaning;
  source: PublicFilterSource;
  step: SubjectLiteralStep;
  evidence(ids: string[]): Promise<Pick<SearchResult, 'hits' | 'total'>>;
}) {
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
  const [next, version] = frontier.after ?? [-1, 0];
  if (
    snapshot.kind !== 'pit' ||
    consumer.meaningDigest !== meaning.digest ||
    !consumer.readDefinition ||
    !input.source.readPublicFilterSubjectIdentities ||
    frontier.rawExhausted ||
    frontier.outputCount !== frontier.rawCount ||
    (first
      ? frontier.after !== undefined || frontier.rawCount !== 0
      : frontier.state !== 'building' || !frontier.literal || frontier.after?.length !== 2) ||
    typeof next !== 'number' ||
    !Number.isSafeInteger(next) ||
    next < (first ? -1 : 0) ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < (first ? 0 : 1)
  )
    throw unavailable();

  const planDigest = createHash('sha256')
    .update(
      JSON.stringify([
        'subject-literal-v1',
        build,
        publication,
        consumer.physicalTarget,
        consumer.incarnation,
        consumer.consumerGeneration,
        consumer.projectionGeneration,
        consumer.readDefinition,
        meaning.digest,
        literal,
        ...(operand.kind === 'book-characters' ? ['book-characters-v1', operand.bands] : []),
      ]),
    )
    .digest('hex');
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
  cost.engineRequests += 2;
  cost.engineSearches++;
  cost.engineIteratorSteps += SUBJECT_LITERAL_STEP_ITERATORS;
  cost.bytes += SUBJECT_LITERAL_STEP_BYTES;
  meter.check();
  const reply = await input.step(
    {
      index: consumer.physicalTarget,
      indexUuid: consumer.incarnation,
      pit: snapshot.pit,
      build,
      generation: 1,
      planDigest,
      literal,
      type: 'schema:Book',
      next,
      quota,
      expires: Math.min(input.expires, context.deadline, Date.now() + 60_000),
    },
    context,
  );
  if (reply.status !== 'advanced') {
    if (!first || (reply.status !== 'unsupported' && reply.status !== 'absent')) throw unavailable();
    return undefined;
  }
  const { hits: scores, examined } = reply;
  if (
    examined > quota ||
    examined < scores.length ||
    (!reply.eof && examined !== quota) ||
    reply.next < next + examined ||
    (examined === 0 && reply.next !== next) ||
    reply.bytes > SUBJECT_LITERAL_STEP_BYTES ||
    reply.iteratorSteps > SUBJECT_LITERAL_STEP_ITERATORS ||
    new Set(scores.map((hit) => hit.id)).size !== scores.length
  )
    throw unavailable();
  cost.inputKeys -= quota - examined;
  cost.candidates -= quota - examined;
  cost.engineIteratorSteps -= SUBJECT_LITERAL_STEP_ITERATORS - reply.iteratorSteps;
  cost.bytes -= SUBJECT_LITERAL_STEP_BYTES - reply.bytes;
  cost.rows += scores.length;
  meter.check();

  const entries: PublicFilterPreparationSegmentEntry[] = [];
  if (scores.length) {
    const subjects = scores.map(({ id }) => id);
    cost.inputKeys += subjects.length;
    cost.candidates += subjects.length;
    const before = cost.engineIteratorSteps;
    const hits = reconcile(scores, await input.evidence(subjects));
    cost.rows += hits.length;
    if (cost.engineIteratorSteps - before > 256 * (subjects.length + 1)) throw unavailable();
    meter.check();
    // One statement supplies every active home, privacy head, Subject, readiness, redirect and revision.
    // The Source charges the identity and Access decision. Meter the underlying SQL and reply here.
    const read = input.source.readPublicFilterSubjectIdentities;
    const current = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, parameters, dispatch) {
          if (cost.statements + 5 > 16) throw unavailable();
          cost.statements++;
          cost.bytes += Buffer.byteLength(sql) + treeByteLength(parameters, 'value');
          // The Source charges the Subject itself. Reserve the keyed home, privacy, readiness,
          // redirect, revision and erasure probes and the constant release and Access controls.
          cost.rows += 4 + 7 * subjects.length;
          cost.dependencyPoints += 4 + 6 * subjects.length;
          meter.check();
          const result = await dispatch();
          if (!result || typeof result !== 'object' || !('rows' in result) || !Array.isArray(result.rows))
            throw unavailable();
          cost.bytes += treeByteLength(result.rows, 'value');
          meter.check();
          return result;
        },
      },
      () =>
        read({
          subjects,
          meaning,
          context,
          inputLimit: subjects.length,
          requireVisibleOriginals: true,
          directBooks: true,
        }),
    );
    meter.add(current.cost);
    meter.check();
    if (current.status !== 'observed' || current.rows.length !== hits.length) throw unavailable();
    const witnesses = new Map(current.rows.map((row) => [row.subject, row]));
    for (const hit of hits) {
      const row = witnesses.get(hit.id);
      if (
        !row ||
        row.terminal !== hit.id ||
        row.partition !== hit.partition ||
        row.currentRelease !== meaning.digest ||
        row.securityRevision !== String(hit.securityRevision)
      )
        throw unavailable();
      // Advance every scored posting. Keep only matching rows after reconciliation and
      // before assigning retained ordinals. Serving still checks the current count.
      if (operand.kind === 'book-characters') {
        const evidence = scoredBookCharacterMatch(hit.matched);
        if (!evidence) throw unavailable();
        if (!evidence.eligible) continue;
        hit.matched = evidence.matched;
      }
      const ordinal = frontier.rawCount + entries.length;
      entries.push({
        rawOrdinal: ordinal,
        outputOrdinal: ordinal,
        payload: { hit, owner: { original: hit.id, terminal: row.terminal } },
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
    plan: planDigest,
    receipt: reply.receiptDigest,
    entries,
    examined,
    after: [reply.next, version + 1],
    rawExhausted: reply.eof,
  };
}
