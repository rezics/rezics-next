import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { FilterDocument, FilterRelease } from '@rezics/filter';
import type {
  PublicFilterQueriedObservation,
  PublicFilterConsumerQuery,
} from '../../src/search/public-filter-consumer-contract.ts';
import { executeScopedSuggestions } from '../../src/search/scoped-suggestion.ts';
import type { SuggestionResource } from '../../src/search/suggestion-resource.ts';
import { ScopeWork, scopeAllowance, zeroScopeWork } from '../../src/search/scope-execution.ts';
import type { PreparedSearchScope, SearchScopeEvaluation } from '../../src/search/scope-source.ts';
import type { IndexedSubject, SubjectSource } from '../../src/search/source.ts';
import type { PublicFilterCoveragePage } from '../../src/search/public-filter-coverage-page.ts';

const route = (partition: number) => (partition * 16).toString(16).padStart(4, '0');
const subject = (n: number, home = 10): IndexedSubject => ({
  id: `018f0000-0000-7000-8000-${route(home)}${String(n).padStart(8, '0')}`,
  type: 'schema:Book',
  visibility: 'visible',
  redirect: null,
  securityRevision: 1,
  labels: [{ language: 'en', value: `Book ${n}` }],
  aliases: [],
  descriptions: [],
  statements: [],
});

function fixture(
  changeDuringHydration = false,
  changeDisplayedFields = false,
  terminal = false,
  admitDuringHydration = false,
) {
  const [deniedA, deniedB, allowed] = [subject(1), subject(2), subject(3)];
  const values = new Map([deniedA, deniedB, allowed].map((value) => [value.id, value]));
  const source: SubjectSource = {
    async read(partition, ids) {
      return { partition, position: 1n, subjects: ids.flatMap((id) => (values.has(id) ? [values.get(id)!] : [])) };
    },
    async count() {
      return { position: 1n, count: values.size };
    },
  };
  const allowance = scopeAllowance(700, 'scoped-suggestion');
  const work = new ScopeWork(allowance);
  let permitted = new Set([allowed.id]);
  const scope = {
    async evaluate(_prepared: PreparedSearchScope, ids: readonly string[]): Promise<SearchScopeEvaluation> {
      return {
        basis: { canonical: 'current-scope' } as SearchScopeEvaluation['basis'],
        values: ids.map((id) => permitted.has(id)),
        usage: { keys: ids.length, native: {} as SearchScopeEvaluation['usage']['native'] },
        evidence: [],
        progress: null,
      };
    },
    work: () => ({ reservationId: allowance.reservationId, used: zeroScopeWork() }),
  };
  const queried = { consumer: {} } as PublicFilterQueriedObservation;
  const calls: { refill?: { execution: string; consumed: number; size: number }; result: string[] }[] = [];
  const consumed: [string, number][] = [];
  const phases: string[] = [];
  const coverage = {
    async query(_q: PublicFilterQueriedObservation, refill?: { execution: string; consumed: number; size: number }) {
      const hits = refill ? [allowed] : [deniedA, deniedB];
      calls.push({ ...(refill ? { refill } : {}), result: hits.map((hit) => hit.id) });
      const query = {
        status: 'queried',
        queried,
        execution: refill ? 'execution-2' : 'execution-1',
        start: {},
        result: {
          hits: hits.map((hit, index) => ({
            id: hit.id,
            index: 'subjects-g1',
            partition: 10,
            securityRevision: 1,
            matched: [],
            sort: [1, hit.id],
          })),
          total: { value: 3, relation: 'lower_bound' },
        },
        window: {
          positions: hits.map((_, index) => index),
          examined: hits.length,
          exhausted: Boolean(refill),
        },
        cost: {},
      };
      return query as unknown as PublicFilterConsumerQuery;
    },
    async consume(execution: string, count: number) {
      consumed.push([execution, count]);
    },
    async finish() {
      phases.push('final');
    },
  } satisfies Pick<PublicFilterCoveragePage, 'query' | 'consume' | 'finish'>;
  const run = (complete?: () => void, resource?: SuggestionResource) =>
    executeScopedSuggestions({
      ...(resource && { resource }),
      ...(terminal
        ? {
            async readTerminal(receive) {
              const batch = async (subjects: IndexedSubject[], end: boolean) =>
                receive(
                  subjects.map((hit) => ({
                    id: hit.id,
                    index: 'subjects-g1',
                    partition: 10,
                    securityRevision: 1,
                    matched: [],
                    sort: [1, hit.id],
                  })),
                  end,
                );
              expect(await batch([deniedA, deniedB], false)).toBe(1);
              expect(await batch([allowed], true)).toBe(0);
              return {
                async finish() {
                  phases.push('final');
                  return true;
                },
              };
            },
          }
        : {}),
      readRetained: (read) => {
        if (terminal) throw new Error('Qualified prefix must use its original observation');
        return read({ coverage, queried, prepare: async () => {} });
      },
      deadline: Date.now() + 10_000,
      limit: 1,
      generation: 1,
      filter: {} as FilterDocument,
      release: {} as FilterRelease,
      source,
      currentText: async () => true,
      scope: scope as never,
      preparedScope: { readiness: 'ready', basis: { canonical: 'current-scope' } } as PreparedSearchScope,
      scopeWork: work,
      readSource: (operation) => operation(),
      project: (value) => ({
        id: value.id,
        type: value.type,
        labels: Object.fromEntries(value.labels.map(({ language, value: label }) => [language, label])),
      }),
      asOf: async () => '2026-11-03T00:00:00.000Z',
      freshGeneration: async () => 1,
      releaseIsCurrent: async () => true,
      complete: async () => {
        phases.push('summaries');
        if (changeDuringHydration) permitted = new Set();
        if (admitDuringHydration) permitted.add(deniedA.id);
        if (changeDisplayedFields) allowed.labels[0]!.value = 'Changed during hydration';
        complete?.();
      },
    });
  return { allowed, calls, consumed, phases, run };
}

test('scoped prefix consumes denied candidates and refills to a current permitted match', async () => {
  const { allowed, calls, consumed, phases, run } = fixture();
  const page = await run();
  expect(page.subjects.map(({ id }) => id)).toEqual([allowed.id]);
  expect(calls).toHaveLength(2);
  expect(consumed).toEqual([
    ['execution-1', 2],
    ['execution-2', 1],
  ]);
  expect(phases).toEqual(['summaries', 'final']);
  expect(calls[1]?.refill).toEqual({ execution: 'execution-1', consumed: 2, size: 3 });
  expect(calls.reduce((total, call) => total + call.result.length, 0)).toBeLessThanOrEqual(9);
});

test('membership withdrawn while summaries are hydrated restarts without returning the stale subject', async () => {
  const { run } = fixture(true);
  await expect(run()).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('a complete Collection observation must still agree after summaries and before FINAL', async () => {
  const { run, phases } = fixture();
  const moved = new Error('Collection changed');
  await expect(
    run(undefined, {
      basis: 'shelf',
      async evaluate(ids) {
        return ids.map(() => true);
      },
      async revalidate() {
        phases.push('collection');
        throw moved;
      },
    }),
  ).rejects.toBe(moved);
  expect(phases).toEqual(['summaries', 'collection']);
});

test('a displayed label changed while summaries are hydrated restarts before disclosure', async () => {
  const { run } = fixture(false, true);
  await expect(run()).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('the published prefix checks the original candidates after hydration before closing the complete source read', async () => {
  const { allowed, run, phases } = fixture(false, false, true);
  expect((await run()).subjects.map((subject) => subject.id)).toEqual([allowed.id]);
  expect(phases).toEqual(['summaries', 'final']);
  for (const changed of [fixture(true, false, true), fixture(false, true, true), fixture(false, false, true, true)]) {
    await expect(changed.run()).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(changed.phases).toEqual(['summaries']);
  }
});

test('filtered prefix checks the whole native Book window twice without opening a rated Subject per home', async () => {
  const tag = subject(99).id;
  const deadline = Date.now() + 10_000;
  const books = Array.from({ length: 17 }, (_, index) => {
    const row = subject(index, 10 + index);
    if (index === 0) row.visibility = 'hidden';
    row.statements.push({
      property: 'schema:wordCount',
      value: '+100000',
      facet: { kind: 'quantity', amount: '100000', indexedAmount: 100000, unit: '1' },
    });
    return row;
  });
  const ids = books.map(({ id }) => id);
  const hits = books.map(({ id }, index) => ({
    id,
    index: 'subjects-g1',
    partition: 10 + index,
    securityRevision: 1,
    matched: [],
    sort: [1, id],
  }));
  const run = async (change?: 'tag' | 'unknown' | 'anchor' | 'epoch' | 'withdrawal' | 'scalar') => {
    let closing = false;
    let finished = false;
    const calls: string[] = [];
    const snapshots = () =>
      new Map(
        books.map((row, index) => [
          10 + index,
          {
            partition: 10 + index,
            epoch: 1,
            position: 3n,
            subjects: [closing && change === 'scalar' && index === 16 ? { ...row, statements: [] } : row],
          },
        ]),
      );
    const source: SubjectSource = {
      async read() {
        throw new Error('Unexpected per-home hydration');
      },
      async count() {
        throw new Error('Unexpected population count');
      },
      async readBookFilterCandidates(keys, end) {
        expect(keys).toEqual(ids);
        expect(end).toBe(deadline);
        calls.push('terms');
        return snapshots();
      },
      async prepareBookKeywords(keys, values, end) {
        expect(new Set(keys)).toEqual(new Set(ids.slice(1)));
        expect(values).toEqual([tag]);
        expect(end).toBe(deadline);
        calls.push('keywords');
        return {
          matches: keys.map((id) => {
            if (closing && id === ids[16]) {
              if (change === 'tag') return false;
              if (change === 'unknown') return 'not_proven';
            }
            return true;
          }),
          async revalidate() {
            calls.push('revalidate');
            return !closing || change !== 'withdrawal';
          },
        };
      },
      async readAnchors(keys, end) {
        expect(keys).toEqual(ids);
        expect(end).toBe(deadline);
        calls.push('anchors');
        const current = snapshots();
        if (closing && change === 'anchor') current.get(26)!.position++;
        if (closing && change === 'epoch') current.get(26)!.epoch++;
        return current;
      },
    };
    const page = await executeScopedSuggestions({
      async readTerminal(receive) {
        expect(await receive(hits, true)).toBe(0);
        return {
          async finish() {
            finished = true;
            return true;
          },
        };
      },
      async readRetained() {
        throw new Error('Must not retry after examining a prefix');
      },
      deadline,
      limit: 8,
      generation: 1,
      source,
      release: bundledRelease,
      filter: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: [tag] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
        ],
      },
      currentText: async () => true,
      readSource: (operation) => operation(),
      project: ({ id, type, labels }) => ({ id, type, labels: { en: labels[0]!.value } }),
      asOf: async () => '2026-11-03T00:00:00.000Z',
      freshGeneration: async () => 1,
      releaseIsCurrent: async () => true,
      complete: async () => {
        closing = true;
      },
    });
    expect(finished).toBe(true);
    const pass = ['terms', 'keywords', 'anchors', 'revalidate'];
    expect(calls).toEqual([...pass, ...pass]);
    return page.subjects.map(({ id }) => id);
  };
  expect(await run()).toEqual(ids.slice(1, 9));
  for (const change of ['tag', 'unknown', 'anchor', 'epoch', 'withdrawal', 'scalar'] as const)
    await expect(run(change)).rejects.toMatchObject({ code: 'index_not_ready' });
});
