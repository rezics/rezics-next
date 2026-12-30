import { createHash, randomUUID } from 'node:crypto';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { BookRankReceiverContext } from './book-rank-receiver.ts';
import { OpenSearchError, SearchUnavailableError, type OpenSearch, type SearchRequestWork } from './opensearch.ts';
import type { SubjectHit } from './query.ts';
import type { SubjectScoreOperand } from './subject-score-plan.ts';

/** Reserve before dispatch. A refused or uncertain turn keeps the whole reservation. */
export const SUBJECT_LITERAL_STEP_BYTES = 128 * 1024;
export const SUBJECT_LITERAL_STEP_ITERATORS = 4096;
const maxDoc = 2_147_483_646;
const operation = 'subject_literal_step';

export type SubjectLiteralStepInput = Readonly<{
  index: string;
  indexUuid: string;
  pit: string;
  build: string;
  generation: number;
  planDigest: string;
  literal: string;
  mode: SubjectScoreOperand['mode'];
  types: readonly string[];
  /** Last consumed absolute Lucene doc ID. The first step starts at -1. */
  next: number;
  quota: number;
  expires: number;
}>;
export type SubjectNomination = SubjectHit & { score?: number };
type Charge = Readonly<{ bytes: number; iteratorSteps: number }>;
export type SubjectLiteralStepResult = Charge &
  (
    | { status: 'absent' | 'unsupported' }
    | {
        status: 'advanced';
        examined: number;
        next: number;
        eof: boolean;
        driver: string;
        hits: SubjectNomination[];
        receiptDigest: string;
      }
  );
export type SubjectLiteralStep = (
  input: SubjectLiteralStepInput,
  context: BookRankReceiverContext,
) => Promise<SubjectLiteralStepResult>;

type Protocol = {
  path: string;
  receiverBoot(context: BookRankReceiverContext, path: string, work: SearchRequestWork): Promise<string | undefined>;
  sign(purpose: typeof operation, value: object): { claims: string; mac: string };
  verifyEnvelope(
    body: unknown,
    purpose: 'subject_literal_receipt' | 'subject_literal_unsupported',
  ): { parsed: unknown } | undefined;
  timeLeft(context: BookRankReceiverContext): number;
};

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function receive(
  value: unknown,
  request: string,
  binding: string,
  input: SubjectLiteralStepInput,
  bytes: number,
): SubjectLiteralStepResult {
  if (
    !exact(value, ['request', 'driver', 'examined', 'next', 'eof', 'hits', 'leaves', 'steps']) ||
    value.request !== request
  )
    throw new SearchUnavailableError();
  const { driver, examined, next, eof, hits, leaves, steps } = value;
  const scored = driver === 'score';
  if (
    typeof driver !== 'string' ||
    (scored
      ? input.mode !== 'score' || input.types.length !== 1
      : driver !== 'types' && (input.mode === 'types' || !/^term:[A-Za-z0-9_-]{1,16384}$/.test(driver))) ||
    !integer(examined, 0, input.quota) ||
    !integer(next, input.next + examined, maxDoc) ||
    typeof eof !== 'boolean' ||
    eof !== examined < input.quota ||
    (examined === 0 && next !== input.next) ||
    !integer(leaves, examined ? 1 : 0, 64) ||
    !integer(steps, examined, SUBJECT_LITERAL_STEP_ITERATORS) ||
    steps !== 64 + 24 * leaves + 24 * examined ||
    !Array.isArray(hits) ||
    hits.length > examined
  )
    throw new SearchUnavailableError();

  let previous = input.next;
  const seen = new Set<string>();
  const rows: SubjectNomination[] = [];
  const positions: number[] = [];
  for (const entry of hits) {
    if (!exact(entry, ['doc', 'id', 'partition', 'securityRevision', ...(scored ? ['score'] : [])]))
      throw new SearchUnavailableError();
    const { doc, id, partition, securityRevision, score } = entry;
    const route = typeof id === 'string' ? routeOf(id) : null;
    if (
      !integer(doc, previous + 1, next) ||
      typeof id !== 'string' ||
      seen.has(id) ||
      route === null ||
      !integer(partition, 0, 4095) ||
      partition !== partitionOf(route) ||
      !integer(securityRevision, 0) ||
      (scored && (typeof score !== 'number' || !Number.isFinite(Math.fround(score)) || Math.fround(score) <= 0))
    )
      throw new SearchUnavailableError();
    previous = doc;
    seen.add(id);
    positions.push(doc);
    rows.push({ id, index: input.index, partition, securityRevision, ...(typeof score === 'number' && { score }) });
  }
  if (rows.length === examined && previous !== next) throw new SearchUnavailableError();
  // Only the attempt envelope changes on retry. Bind even an empty advance to this
  // exact physical prefix. The producer adds evidence from its own keyed PIT read.
  const receiptDigest = digest(JSON.stringify([binding, driver, examined, next, eof, positions, rows, leaves, steps]));
  return { status: 'advanced', driver, examined, next, eof, hits: rows, receiptDigest, bytes, iteratorSteps: steps };
}

/** This operation borrows the producer's exact PIT lease. It cannot open, renew or
 * replace it, or advance custody on the strength of a transport success alone. */
export function createSubjectLiteralStep(engine: Pick<OpenSearch, 'request'>, protocol: Protocol): SubjectLiteralStep {
  return async (submitted, context) => {
    const input = { ...submitted, types: [...submitted.types] };
    const { index, indexUuid, pit, build, generation, planDigest, literal, mode, types, next, quota } = input;
    const physical = /^[a-z0-9][a-z0-9-]{0,47}subjects-g([1-9][0-9]{0,15})$/.exec(index);
    if (
      !physical ||
      !integer(Number(physical[1]), 1) ||
      !/^[A-Za-z0-9_-]{22}$/.test(indexUuid) ||
      pit.length > 4096 ||
      !/^[A-Za-z0-9_-]+={0,2}$/.test(pit) ||
      !build ||
      build.length > 160 ||
      !integer(generation, 1) ||
      !/^[0-9a-f]{64}$/.test(planDigest) ||
      !literal.trim() ||
      !literal.isWellFormed() ||
      Buffer.byteLength(literal) > 4096 ||
      !['score', 'term', 'types'].includes(mode) ||
      !types.length ||
      types.length > BOOK_CATALOGUE_TYPES.length ||
      types.some((type) => !BOOK_CATALOGUE_TYPES.some((t) => t === type)) ||
      new Set(types).size !== types.length ||
      !integer(next, -1, maxDoc) ||
      !integer(quota, 1, 100) ||
      !integer(input.expires, 1) ||
      !integer(context.deadline, 1)
    )
      throw new SearchUnavailableError();

    const expires = Math.min(input.expires, context.deadline, Date.now() + 60_000);
    const attempt = { ...context, deadline: expires };
    let bytes = 0;
    const work = (): SearchRequestWork => ({
      deadline: expires,
      bytes: SUBJECT_LITERAL_STEP_BYTES - bytes,
      settle(used) {
        if (!integer(used, 0, SUBJECT_LITERAL_STEP_BYTES - bytes)) throw new SearchUnavailableError();
        bytes += used;
      },
    });
    const reserved = { bytes: SUBJECT_LITERAL_STEP_BYTES, iteratorSteps: SUBJECT_LITERAL_STEP_ITERATORS };
    try {
      const boot = await protocol.receiverBoot(attempt, protocol.path, work()).catch((error: unknown) => {
        if (error instanceof OpenSearchError && [400, 404, 405].includes(error.status)) return null;
        throw error;
      });
      protocol.timeLeft(attempt);
      if (boot === null) return { status: 'absent', ...reserved };
      if (!boot) throw new SearchUnavailableError();
      const binding = digest(
        JSON.stringify([
          operation,
          boot,
          index,
          indexUuid,
          pit,
          build,
          generation,
          planDigest,
          literal,
          mode,
          types,
          next,
          quota,
        ]),
      );
      const envelope = protocol.sign(operation, {
        boot,
        index,
        index_uuid: indexUuid,
        pit_id: pit,
        binding,
        literal,
        mode,
        types,
        after: next,
        limit: quota,
        attempt: randomUUID(),
        expires,
      });
      const request = digest(envelope.claims);
      const reply = await engine
        .request('POST', protocol.path, envelope, {
          work: work(),
          timeoutMs: protocol.timeLeft(attempt),
          ...(attempt.signal && { signal: attempt.signal }),
          maxResponseBytes: 32 * 1024,
        })
        .catch((error: unknown) => {
          if (error instanceof OpenSearchError && error.status === 409) return error;
          throw error;
        });
      protocol.timeLeft(attempt);
      if (reply.status === 409) {
        const refusal = protocol.verifyEnvelope(reply.body, 'subject_literal_unsupported')?.parsed;
        if (exact(refusal, ['request']) && refusal.request === request) return { status: 'unsupported', ...reserved };
      }
      if (reply.status !== 200 || bytes === 0) throw new SearchUnavailableError();
      const signed = protocol.verifyEnvelope(reply.body, 'subject_literal_receipt');
      const result = receive(signed?.parsed, request, binding, input, bytes);
      protocol.timeLeft(attempt);
      return result;
    } catch {
      // Never propagate native response details or turn lost work into an unsupported notice.
      throw new SearchUnavailableError();
    }
  };
}
