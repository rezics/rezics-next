import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { PublicFilterConsumerCaptureInput } from '../../src/search/public-filter-consumer-contract.ts';
import type { CustodyPreparationFrontier } from '../../src/search/public-filter-custody-contract.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import { literalAdvance } from '../../src/search/public-filter-scored.ts';
import { SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { admitText } from '../../src/search/text.ts';
import { advanceSubjectScore } from '../../src/search/subject-literal-build.ts';
import { literalPosition, scoreCheckpoint } from '../../src/search/subject-score-checkpoint.ts';
import { subjectScoreOwners } from '../../src/search/subject-score-disclosure.ts';
import { requireScoreReader } from '../../src/search/subject-score-ordered.ts';
import { subjectScoreOperand } from '../../src/search/subject-score-plan.ts';

const types = ['schema:BookSeries', 'bf:Instance'];
const plan: PublicFilterConsumerCaptureInput = {
  text: admitText('— North Star'),
  boost: '— North Star',
  sort: 'relevance',
  filterDocument: { type: { in: types } },
  generation: 1,
  pageSize: 20,
  size: 41,
};

test('a neutral separator or an optional branch cannot drive a complete posting visit', () => {
  expect(subjectScoreOperand(plan)).toMatchObject({ mode: 'term', literal: 'North', types });
  const branches = {
    ...plan,
    text: admitText({
      kind: 'or',
      children: [
        { kind: 'term', value: 'North' },
        { kind: 'term', value: 'Star' },
      ],
    }),
    boost: 'North Star',
  };
  expect(subjectScoreOperand(branches)).toMatchObject({ mode: 'types', types });
  expect(subjectScoreOperand({ ...branches, boost: 'North' })).toBeUndefined();
  expect(subjectScoreOperand({ ...plan, filterDocument: { type: { in: ['schema:Person'] } } })).toBeUndefined();
});

const cost = {
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
  statements: 0,
  rows: 0,
  bytes: 0,
  engineRequests: 0,
};
const meter = () => ({ cost: { ...cost }, inputLimit: 1000, check() {}, add() {} });
const meaning = { digest: bundledDigest, release: bundledRelease };
const target = 'books-subjects-g1';
const id = (n: number) => '018f0000-0000-7000-8000-' + String(n).padStart(12, '0');
const hit = (n: number) => ({
  id: id(n),
  index: target,
  partition: 0,
  securityRevision: 5,
  sort: [3, id(n)],
  matched: ['t0'],
  engineEvidence: { matched: ['t0'] },
});

test.each([1, 2])(
  'stock scoring on %i primaries resumes after a denial, authority change and retry',
  async (primaries) => {
    type Turn = Parameters<typeof advanceSubjectScore>[0];
    const consumer = {
      physicalTarget: target,
      incarnation: 'index-uuid',
      consumerGeneration: 'one',
      projectionGeneration: 'one',
      meaningDigest: bundledDigest,
      readDefinition: 'original',
    };
    const registration = { partition: 0, id: 'catalogue' };
    const build = '0:' + randomUUID();
    const bootstrap = { id: build, snapshot: 'prepared' as const, consumer, covered: { observation: build } };
    const snapshot = { kind: 'pit' as const, observation: '0:' + randomUUID(), pit: 'original-pit' };
    const queried = { consumer, snapshot };
    const work = encode({
      registration,
      bootstrap,
      materializing: queried,
      scoredLiteral: true,
      adopted: false,
      queried: null,
    });
    const operand = subjectScoreOperand(plan)!;
    let frontier: CustodyPreparationFrontier = {
      state: 'missing',
      rawCount: 0,
      outputCount: 0,
      rawExhausted: false,
      after: undefined,
    };
    let attempts = 0;
    let releases = 0;
    let previous: string | undefined;
    let phase: 'denied' | 'changed' | 'retry' = 'denied';
    const seek = ['Atlas.世界:北', id(100)];
    const engine: OpenSearch = {
      async bulk() {
        throw new Error('unexpected write');
      },
      async request<T>(method: string, path: string, request?: unknown) {
        if (method === 'GET') {
          expect(path).toBe('/' + target + '/_settings');
          expect(previous).toBeUndefined();
          const sort = { field: ['name_sort', 'id'], order: ['asc', 'asc'], missing: ['_last', '_last'] };
          return {
            status: 200,
            body: {
              [target]: {
                settings: { index: { uuid: consumer.incarnation, sort, number_of_shards: String(primaries) } },
              },
            } as T,
          };
        }
        expect(path).toBe('/_search');
        expect(request).toMatchObject({
          pit: { id: snapshot.pit },
          size: 100,
          track_total_hits: false,
          query: { match: { search_text: { query: 'North', operator: 'or' } } },
          sort: [{ name_sort: 'asc' }, { id: 'asc' }],
        });
        const after = (request as { search_after?: unknown }).search_after;
        expect(after).toEqual(previous ? seek : undefined);
        const hits = Array.from({ length: previous ? 1 : 100 }, (_, index) => {
          const key = id(previous ? 101 : index + 1);
          return {
            _id: key,
            _index: target,
            _source: { partition: 0, security_revision: 5 },
            sort: [previous ? null : seek[0], key],
          };
        });
        return {
          status: 200,
          body: {
            hits: { hits },
            pit_id: snapshot.pit,
            timed_out: false,
            _shards: { total: primaries, successful: primaries, skipped: 0, failed: 0 },
          } as T,
        };
      },
    };
    const source: Turn['source'] = {
      async readPublicFilterSubjectIdentities({ subjects, directCatalogue }) {
        expect(directCatalogue?.types).toEqual(types);
        return {
          status: 'observed',
          cost,
          rows: subjects.map((subject) => ({
            subject,
            terminal: subject,
            partition: 0,
            currentRelease: bundledDigest,
            securityRevision: phase === 'changed' ? '6' : '5',
            catalogueVisible: phase !== 'denied',
          })),
        };
      },
    };
    const custody: Turn['custody'] = {
      async renewPit() {
        throw new Error('unexpected renewal');
      },
      async openLiteralStep() {
        return { status: 'acquired', frontier, use: { observation: snapshot.observation, token: randomUUID() }, cost };
      },
      async appendPreparationSegment(batch) {
        const next = literalAdvance(batch);
        expect(next.base).toBe(0);
        if (!previous) {
          expect(batch.entries).toHaveLength(0);
          expect(batch.rawExhausted).toBe(false);
          expect(literalPosition(next.successor)).toEqual([99, 1, ...seek, primaries]);
        } else {
          expect(previous.startsWith(next.predecessor)).toBe(true);
          expect(batch.entries.map((row) => row.payload.owner.original)).toEqual([id(101)]);
          expect(batch.rawExhausted).toBe(true);
          expect(literalPosition(next.successor)).toEqual([100, 2, null, id(101), primaries]);
        }
        previous = next.successor;
        frontier = {
          state: 'building',
          literal: true,
          after: literalPosition(next.successor),
          rawExhausted: next.eof,
          rawCount: next.total,
          outputCount: next.total,
        };
        return { status: 'appended', cost };
      },
    };
    const context = { deadline: Date.now() + 30000 };
    const run = () =>
      advanceSubjectScore({
        registration,
        bootstrap,
        work,
        queried,
        operand,
        custody,
        context,
        source,
        meaning,
        meter: meter(),
        lifetime: 300000,
        expires: Date.now() + 300000,
        search: engine,
        engine,
        measure: () => 1,
        async step() {
          if (++attempts > 1) throw new Error('Cannot switch a checkpointed reader');
          return { status: 'absent', bytes: 128, iteratorSteps: 0 };
        },
        async evidence(ids, _use, count) {
          expect(count).toBe(primaries);
          // The full tree matches only one key in the first hundred. Access denies that key.
          const hits = [hit(ids.length === 100 ? 7 : 101)];
          return { hits, total: { value: 1, relation: 'exact' } };
        },
        async release() {
          releases++;
        },
        async recover() {
          throw new Error('unexpected recovery');
        },
      });
    await run();
    await expect(
      subjectScoreOwners({ hits: [hit(7)], types, phase: 'disclose', context, meter: meter(), source, meaning }),
    ).rejects.toThrow(SearchUnavailableError);
    phase = 'changed';
    await expect(run()).rejects.toThrow(SearchUnavailableError);
    expect(frontier.after).toEqual([99, 1, ...seek, primaries]);
    expect(releases).toBe(1);
    phase = 'retry';
    await run();
    expect(attempts).toBe(primaries === 1 ? 1 : 0);
    expect(frontier).toMatchObject({ rawExhausted: true, outputCount: 1 });
    const digest = 'e'.repeat(64);
    expect(() => scoreCheckpoint([99, 1, ...seek, primaries], [100, 2, ...seek, primaries], 1, true, digest)).toThrow();
    expect(() => scoreCheckpoint([99, 1, ...seek, primaries], [100, 2], 1, true, digest)).toThrow();
    expect(() =>
      scoreCheckpoint([99, 1, ...seek, primaries], [100, 2, null, id(101), primaries + 1], 1, true, digest),
    ).toThrow();
    const empty = scoreCheckpoint(undefined, [-1, 1, null, null, primaries], 0, true, digest);
    expect(literalPosition(empty.successor + digest + ':' + digest)).toEqual([-1, 1, null, null, primaries]);
  },
);

test('a locally complete response cannot substitute a different reader or omit a primary', () => {
  const exact = { pit_id: 'held', _shards: { total: 2, skipped: 0 } };
  expect(() => requireScoreReader(exact, 'held', 2)).not.toThrow();
  expect(() => requireScoreReader(exact, 'held', 1)).toThrow(SearchUnavailableError);
  expect(() => requireScoreReader(exact, 'other', 2)).toThrow(SearchUnavailableError);
  expect(() => requireScoreReader({ ...exact, _shards: { total: 1, skipped: 0 } }, 'held', 2)).toThrow(
    SearchUnavailableError,
  );
  expect(() => requireScoreReader({ ...exact, _shards: { total: 2, skipped: 1 } }, 'held', 2)).toThrow(
    SearchUnavailableError,
  );
});
