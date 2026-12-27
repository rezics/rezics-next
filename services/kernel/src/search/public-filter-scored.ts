import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { jsonArrayParameter, jsonObjectParameter } from '../database/json.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decode, encode, requireValue, tree } from './public-filter-codec.ts';
import type { PublicFilterCustody } from './public-filter-custody-contract.ts';
import type { PublicFilterPreparationSegmentEntry } from './public-filter-preparation-segment.ts';
import type { SearchHit } from './query.ts';

type Open = Parameters<NonNullable<PublicFilterCustody['openLiteralStep']>>[0];
type Append = Parameters<PublicFilterCustody['appendPreparationSegment']>[0];
type Window = Parameters<PublicFilterCustody['readPreparedWindow']>[0];
const hash = (value: unknown) => createHash('sha256').update(encode(value)).digest('hex');
const digest = /^[0-9a-f]{64}$/;

// The producer qualifies the recovered Source capture and verifies the signed
// receiver reply. Custody accepts only the exact work saved before dispatch.
export function literalBinding({ registration, build, generation, queried, work }: Open) {
  const { consumer, snapshot } = queried;
  const state = decode<{
    registration: Open['registration'];
    bootstrap: {
      id: string;
      consumer: unknown;
      snapshot: string;
      covered: { observation: string };
      coveragePublication?: string;
    };
    materializing: unknown;
    queried: unknown;
    scoredLiteral?: true;
    adopted: boolean;
  }>(work);
  const { bootstrap } = state;
  const prefix = /^([a-z0-9][a-z0-9-]{0,47})subjects-g[1-9][0-9]*$/.exec(consumer.physicalTarget)?.[1];
  requireValue(
    prefix &&
      registration.partition === 0 &&
      generation === 1n &&
      /^0:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(build) &&
      snapshot.kind === 'pit' &&
      state.scoredLiteral === true &&
      state.adopted === false &&
      state.queried === null &&
      isDeepStrictEqual(state.registration, registration) &&
      isDeepStrictEqual(state.materializing, queried) &&
      bootstrap.id === build &&
      bootstrap.snapshot === 'prepared' &&
      bootstrap.covered.observation === build &&
      bootstrap.coveragePublication &&
      isDeepStrictEqual(bootstrap.consumer, consumer),
  );
  return {
    target: consumer.physicalTarget,
    incarnation: consumer.incarnation,
    proof: jsonObjectParameter({
      prefix,
      bootstrap: build.slice(2),
      build,
      registration: registration.id,
      work,
      consumer: encode(consumer),
      source: JSON.stringify(tree(consumer, 'value')),
      publication: bootstrap.coveragePublication,
      covered: encode(bootstrap.covered),
      observation: snapshot.observation,
      queried: encode(queried),
      pit: hash(snapshot.pit),
      reader: hash(queried),
    }),
  };
}

// The single primary's absolute doc ID is independent of the retained hit
// count. Even a zero-hit terminal receipt advances its own version.
export function literalPosition(cursor: string) {
  const [position, sequence, plan, receipt, lease, extra] = cursor.split(':');
  const doc = Number(position);
  const version = Number(sequence);
  requireValue(
    Number.isInteger(doc) &&
      doc >= -1 &&
      doc < 2 ** 31 &&
      Number.isSafeInteger(version) &&
      version > 0 &&
      plan &&
      digest.test(plan) &&
      receipt &&
      digest.test(receipt) &&
      lease &&
      digest.test(lease) &&
      extra === undefined,
  );
  return [doc, version];
}

function scoreKey(tuple: Window['literalAfter']) {
  const [score, subject] = tuple ?? [];
  requireValue(
    tuple?.length === 2 &&
      typeof score === 'number' &&
      Number.isFinite(score) &&
      score > 0 &&
      typeof subject === 'string' &&
      routeOf(subject) !== null,
  );
  return { score: -score, subject };
}

function witness(payload: PublicFilterPreparationSegmentEntry['payload'], target: string) {
  const hit = payload.hit as SearchHit;
  const key = scoreKey(hit.sort);
  const route = routeOf(key.subject);
  requireValue(
    route !== null &&
      partitionOf(route) === hit.partition &&
      hit.index === target &&
      hit.id === key.subject &&
      payload.owner.original === hit.id &&
      payload.owner.terminal === hit.id &&
      Number.isSafeInteger(hit.securityRevision) &&
      hit.securityRevision >= 0,
  );
  return key;
}

export function literalAdvance(input: Append) {
  const {
    registration,
    consumer,
    generation,
    build,
    literal,
    entries,
    expected,
    after,
    rawExhausted: eof,
    retain,
  } = input;
  requireValue(literal && input.populationJob === undefined && after?.length === 2);
  const { queried, work, use, plan, receipt, examined } = literal;
  const binding = literalBinding({ registration, generation, build, queried, work });
  const first = expected.after === undefined;
  const [doc, version] = expected.after ?? [-1, 0];
  const base = expected.rawCount;
  const total = base + entries.length;
  requireValue(
    use.observation === queried.snapshot.observation &&
      isDeepStrictEqual(consumer, queried.consumer) &&
      digest.test(plan) &&
      digest.test(receipt) &&
      typeof eof === 'boolean' &&
      eof === !!retain &&
      (first || expected.after?.length === 2) &&
      typeof doc === 'number' &&
      Number.isInteger(doc) &&
      doc >= (first ? -1 : 0) &&
      typeof version === 'number' &&
      Number.isSafeInteger(version) &&
      version >= (first ? 0 : 1) &&
      version <= doc + 1 &&
      expected.outputCount === base &&
      base >= 0 &&
      base <= doc + 1 &&
      total < 2 ** 31 &&
      Number.isInteger(examined) &&
      examined >= entries.length &&
      examined <= 100 &&
      typeof after[0] === 'number' &&
      Number.isInteger(after[0]) &&
      after[0] < 2 ** 31 &&
      (examined ? after[0] >= doc + examined : eof && after[0] === doc) &&
      after[1] === version + 1,
  );
  if (retain)
    requireValue(
      retain.covered.observation === build &&
        Number.isSafeInteger(retain.expiresAt) &&
        retain.expiresAt > Date.now() &&
        retain.expiresAt <= Date.now() + 300_000,
    );
  for (const entry of entries) {
    requireValue(entry.outputOrdinal === entry.rawOrdinal);
    witness(entry.payload, consumer.physicalTarget);
  }
  // The stable step excludes the attempt, use and expiry. A replay receives
  // the first committed observation, never a new locator or a longer lifetime.
  const seal = hash({ expected, after, examined, eof, plan, receipt, entries });
  const step = [...after, plan, seal, ''].join(':');
  const observation = '0:' + randomUUID();
  return {
    ...binding,
    token: use.token,
    base,
    total,
    first,
    eof,
    predecessor: [doc, version, plan, ''].join(':'),
    step,
    successor: step + hash(use),
    entries: jsonArrayParameter(entries.map((entry) => entry.payload)),
    observation,
    expires: String(retain?.expiresAt ?? 0),
    queried: encode({ consumer, snapshot: { kind: 'prepared', observation, build, generation } }),
    marker: encode({
      storage: 'literal-v1',
      build,
      generation,
      rawCount: total,
      outputCount: total,
      materializing: queried.snapshot.observation,
      reader: hash(queried),
    }),
  };
}

export function literalSeek({ queried, use, literalAfter, afterOutputOrdinal, size }: Window) {
  const { snapshot } = queried;
  const first = literalAfter === null;
  requireValue(snapshot.kind === 'prepared' && snapshot.generation === 1n && first === (afterOutputOrdinal === 0));
  return {
    observation: snapshot.observation,
    queried: encode(queried),
    build: snapshot.build,
    token: use.token,
    first,
    ...(first ? { score: -Number.MAX_VALUE, subject: '00000000-0000-0000-0000-000000000000' } : scoreKey(literalAfter)),
    amount: size,
  };
}

export function literalHits(
  rows: readonly {
    payload: PublicFilterPreparationSegmentEntry['payload'] | null;
    literal_subject: string | null;
    literal_score_key: number | null;
  }[],
  target: string,
) {
  return rows.flatMap(({ payload, literal_subject, literal_score_key }) => {
    if (!payload) return [];
    const key = witness(payload, target);
    requireValue(key.subject === literal_subject && key.score === literal_score_key);
    return [payload.hit];
  });
}
