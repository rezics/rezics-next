import { expect, test } from 'bun:test';
import { collectRetainedUsefulPage } from '../../src/search/useful-page.ts';
import { readPublicSearchPage } from '../../src/search/public-runtime.ts';
import { decodeSearchCursor, encodeRetainedSearchCursor, retainedSearchContinuation } from '../../src/search/cursor.ts';
import { installPublicFilterCoveragePage } from '../../src/search/public-filter-coverage-page.ts';
import type {
  PublicFilterConsumerOperations,
  PublicFilterConsumerQuery,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import type { SearchHit } from '../../src/search/query.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';

const hit = (id: string, ordinal: number): SearchHit => ({
  id,
  index: 'unit',
  partition: 0,
  securityRevision: 1,
  matched: [],
  sort: [ordinal],
});
const check = async (hits: readonly SearchHit[]) => new Map(hits.map((h) => [h, h.id]));
const consumer = {
  physicalTarget: 'unit',
  incarnation: 'native-test-incarnation',
  consumerGeneration: '1',
  projectionGeneration: '1',
  meaningDigest: 'meaning',
  readDefinition: 'definition',
};
const queried: PublicFilterQueriedObservation = {
  consumer,
  snapshot: { kind: 'prepared', observation: 'observation', build: 'build', generation: 1n },
};
const repair = { consumer, job: 'retained-job' };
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
};
const context = () => ({ deadline: Date.now() + 10_000 });
const plan = { filterDocument: undefined, text: undefined, sort: 'name' as const, pageSize: 1, size: 3 };

function operations(overrides: Partial<PublicFilterConsumerOperations> = {}): PublicFilterConsumerOperations {
  const native: PublicFilterConsumerOperations = {
    capture: async () => ({ status: 'captured', queried, repair, cost }),
    captureDiscovery: async () => {
      throw new Error('unexpected mixed capture');
    },
    queryDiscovery: async () => {
      throw new Error('unexpected mixed query');
    },
    query: async () => ({
      status: 'queried',
      queried,
      execution: 'execution',
      start: { observation: 'start' },
      result: { hits: [], total: { value: 9999, relation: 'lower_bound' } },
      window: { positions: [], examined: 0, exhausted: true },
      cost,
    }),
    repairStep: async () => ({ status: 'settled', job: repair, cost }),
    readStatus: async () => ({
      status: 'observed',
      queried,
      covered: { observation: 'covered' },
      pending: [],
      changed: [],
      blocking: [],
      cost,
    }),
    closeObservation: async () => {},
    close: async () => {},
    ...overrides,
  };
  installPublicFilterCoveragePage(native, (context, capture) => {
    let execution: Extract<PublicFilterConsumerQuery, { status: 'queried' }> | undefined;
    let consumed = false;
    let failure: PublicFilterConsumerUnavailable | undefined;
    const refused = new Error('Current Source refused the selected execution');
    return {
      capture: (plan, snapshot) => native.capture({ plan, snapshot }, context),
      async query(queried, refill) {
        if (capture) expect(queried).toEqual(capture.queried);
        const result = await native.query(queried, context, refill);
        if (result.status === 'queried') {
          execution = result;
          consumed = false;
        }
        return result;
      },
      queryDiscovery: async () => {
        throw new Error('unexpected mixed query');
      },
      async consume(id) {
        if (!execution) throw new Error('Expected a native execution before consuming it');
        expect(id).toBe(execution.execution);
        consumed = true;
      },
      async finish() {
        if (!execution || !consumed) throw new Error('Expected one consumed native execution');
        const status = await native.readStatus({ queried: execution.queried, execution: execution.execution }, context);
        if (status.status !== 'observed') {
          failure = status;
          throw refused;
        }
        expect(status.queried).toEqual(execution.queried);
        expect(status.blocking).toEqual([]);
      },
      dispose: async () => {},
      failure(error) {
        if (error === refused && failure) return failure;
        throw error;
      },
    };
  });
  return native;
}

test('host-bound capture is used without recapture or a second root reservation', async () => {
  const native = operations({
    capture: async () => {
      throw new Error('unexpected recapture');
    },
  });
  const read = await readPublicSearchPage({
    operations: native,
    plan,
    context: context(),
    check,
    canonicalId: (id) => id,
    capture: { status: 'captured', queried, repair, cost },
  });
  expect(read.page.status).toBe('exhausted');
  await read.finalize();
});

test('an exhausted response requires final disclosure and successful ownership of the exact close', async () => {
  const native = operations();
  const ctx = context();
  const attempts: PublicFilterQueriedObservation[] = [];
  const read = await readPublicSearchPage({
    operations: native,
    plan,
    context: ctx,
    check,
    canonicalId: (id) => id,
    async releaseExhausted(owner, located, frame, dispose) {
      expect(owner).toBe(native);
      expect(frame).toBe(ctx);
      attempts.push(located);
      await dispose();
      throw new Error('Close receipt unavailable');
    },
  });
  await expect(read.release()).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(attempts).toEqual([]);
  await read.finalize();
  await expect(read.release()).rejects.toThrow('Close receipt unavailable');
  expect(attempts).toEqual([queried]);
});

test('preparing host capture delivers only its actual durable locator without a foreground repair', async () => {
  const delivered: unknown[] = [];
  const native = operations({
    capture: async () => {
      throw new Error('unexpected recapture');
    },
    repairStep: async () => {
      throw new Error('unexpected competing repair');
    },
    query: async () => {
      throw new Error('preparing is not ready');
    },
  });
  await expect(
    readPublicSearchPage({
      operations: native,
      plan,
      context: context(),
      check,
      canonicalId: (id) => id,
      capture: { status: 'preparing', repair, cost },
      prepare: async (job) => {
        delivered.push(job);
      },
    }),
  ).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(delivered).toEqual([repair]);
});

test('retained windows consume raw ordinals and preserve filtered suffix and lookahead', async () => {
  const a = hit('canonical-a', 10);
  const duplicate = hit('canonical-a', 12);
  const b = hit('b', 15);
  const c = hit('c', 18);
  const calls: unknown[] = [];
  const first = await collectRetainedUsefulPage({
    limit: 2,
    check,
    canonicalId: (id) => id,
    read: async (size, refill) => {
      calls.push({ size, refill });
      return {
        execution: 'first',
        hits: [a, duplicate, b, c],
        window: { positions: [0, 1, 3, 4], examined: 5, exhausted: true },
      };
    },
  });
  expect(first.values).toEqual(['canonical-a', 'b']);
  expect(first.status).toBe('filled');
  expect(first.continuation).toEqual({ execution: 'first', consumed: 4 });
  expect(first.candidates).toBe(5);
  const last = await collectRetainedUsefulPage({
    limit: 2,
    continuation: first.continuation,
    check,
    canonicalId: (id) => id,
    read: async (size, refill) => {
      expect(refill).toEqual({ execution: 'first', consumed: 4, size });
      return { execution: 'last', hits: [c], window: { positions: [0], examined: 1, exhausted: true } };
    },
  });
  expect(last.values).toEqual(['c']);
  expect(last.status).toBe('exhausted');
  expect(calls).toEqual([{ size: 5, refill: undefined }]);
});

test('retained windows consume trailing rejects after a filled page and leave unused useful lookahead', async () => {
  const a = hit('a', 1);
  const hidden = hit('hidden', 2);
  const b = hit('b', 3);
  const alias = hit('alias-a', 4);
  const c = hit('c', 5);
  const result = await collectRetainedUsefulPage({
    limit: 2,
    check: async () =>
      new Map([
        [a, 'a'],
        [b, 'b'],
        [alias, 'a'],
        [c, 'c'],
      ]),
    canonicalId: (id) => id,
    read: async () => ({
      execution: 'filled',
      hits: [a, hidden, b, alias, c],
      window: { positions: [0, 1, 2, 3, 4], examined: 5, exhausted: false },
    }),
  });
  expect(result.values).toEqual(['a', 'b']);
  expect(result.status).toBe('filled');
  expect(result.continuation).toEqual({ execution: 'filled', consumed: 4 });
  expect(result.frontier).toEqual({ after: [4] });
});

test('a sparse ID page can reach the fourth remaining match without consuming the next one', async () => {
  const pit: PublicFilterQueriedObservation = {
    consumer,
    snapshot: { kind: 'pit', observation: 'sparse', pit: 'original' },
  };
  const widths: number[] = [];
  const checked: number[] = [];
  let closed = false;
  const native = operations({
    query: async (observed, _context, refill) => {
      expect(observed).toEqual(pit);
      const round = widths.length;
      const start = widths.reduce((sum, n) => sum + n, 0);
      const examined = refill?.size ?? 41;
      if (round) {
        expect(refill?.execution).toBe('window-' + round);
        expect(refill?.consumed).toBe(widths[round - 1]!);
      }
      widths.push(examined);
      // Rejected raw ordinals are invisible to the page but still consume its budget.
      const positions = (
        round === 0 ? Array.from({ length: 12 }, (_, i) => i * 3) : round === 1 ? [2, 5, 9, 14] : [1, 6, 11, 16, 22]
      ).filter((i) => i < examined);
      return {
        status: 'queried',
        queried: pit,
        execution: 'window-' + widths.length,
        start: { observation: 'sparse' },
        result: {
          hits: positions.map((i) => hit('subject-' + (start + i), start + i)),
          total: { value: 1000, relation: 'lower_bound' },
        },
        window: { positions, examined, exhausted: false },
        cost,
      };
    },
    readStatus: async () => {
      closed = true;
      return {
        status: 'observed',
        queried: pit,
        covered: { observation: 'covered' },
        pending: [],
        changed: [],
        blocking: [],
        cost,
      };
    },
  });
  const answer = await readPublicSearchPage({
    operations: native,
    plan: { ...plan, sort: 'id', size: 41, pageSize: 20 },
    context: context(),
    capture: { status: 'captured', queried: pit, repair, cost },
    check: async (hits) => {
      checked.push(hits.length);
      return check(hits);
    },
    canonicalId: (id) => id,
  });
  expect(widths).toEqual([41, 17, 25]);
  expect(checked).toEqual([12, 4, 5]);
  expect(answer.page.status).toBe('filled');
  expect(answer.page.values).toHaveLength(20);
  expect(answer.page.values.slice(-4)).toEqual(['subject-59', 'subject-64', 'subject-69', 'subject-74']);
  expect(answer.continuation.window).toEqual({ execution: 'window-3', consumed: 17 });
  expect(answer.continuation.work).toEqual({ rounds: 3, candidates: 83 });
  expect(closed).toBe(false);
  await answer.finalize();
  expect(closed).toBe(true);
});

test('empty filtered windows charge hidden raw prefixes and never certify EOF', async () => {
  let round = 0;
  const result = await collectRetainedUsefulPage({
    limit: 1,
    check,
    canonicalId: (id) => id,
    read: async (size, refill) => {
      expect(size).toBe(3);
      if (round) expect(refill).toEqual({ execution: `round-${round}`, consumed: 3, size: 3 });
      return { execution: `round-${++round}`, hits: [], window: { positions: [], examined: 3, exhausted: false } };
    },
  });
  expect(result.status).toBe('preparing');
  expect(result.candidates).toBe(9);
  expect(result.rounds).toBe(3);
  expect(result.continuation).toEqual({ execution: 'round-3', consumed: 3 });
});

test('individual Collection checks leave the closing pass its share of the same allowance', async () => {
  const page = await collectRetainedUsefulPage({
    limit: 10,
    singleWindow: true,
    carried: ['earlier'],
    continuation: { execution: 'previous', consumed: 21 },
    check,
    canonicalId: (id) => id,
    async read(size, refill) {
      expect(refill).toEqual({ execution: 'previous', consumed: 21, size: 19 });
      return { execution: 'next', hits: [], window: { positions: [], examined: size, exhausted: false } };
    },
  });
  expect(page).toMatchObject({
    status: 'preparing',
    rounds: 1,
    candidates: 19,
    continuation: { execution: 'next', consumed: 19 },
    values: ['earlier'],
  });
});

test('a scored refill persists rejects first and seals only the consumed prefix or proved empty end', async () => {
  for (const empty of [false, true]) {
    const prefixes: unknown[] = [];
    const page = await collectRetainedUsefulPage({
      limit: 2,
      prepared: true,
      check,
      canonicalId: (id) => id,
      async read(_size, refill) {
        if (!refill)
          return {
            execution: 'hidden',
            hits: [],
            window: { scoredLiteral: true as const, positions: [], examined: 3, exhausted: false },
          };
        expect(prefixes).toEqual([{ execution: 'hidden', consumed: 3, final: false }]);
        const hits = empty ? [] : [hit('a', 4), hit('b', 5), hit('c', 6)];
        return {
          execution: 'end',
          hits,
          window: {
            scoredLiteral: true as const,
            positions: hits.map((_, i) => i),
            examined: hits.length,
            exhausted: true,
          },
        };
      },
      async consume(prefix, final) {
        prefixes.push({ ...prefix, final });
      },
    });
    expect(page.status).toBe(empty ? 'exhausted' : 'filled');
    expect(prefixes.at(-1)).toEqual({ execution: 'end', consumed: empty ? 0 : 2, final: true });
  }
});

test('only consumed native end evidence exhausts and malformed raw ordinals fail', async () => {
  const result = await collectRetainedUsefulPage({
    limit: 1,
    check,
    canonicalId: (id) => id,
    read: async () => ({ execution: 'empty', hits: [], window: { positions: [], examined: 2, exhausted: true } }),
  });
  expect(result.status).toBe('exhausted');
  expect(result.continuation.consumed).toBe(2);
  await expect(
    collectRetainedUsefulPage({
      limit: 1,
      check,
      canonicalId: (id) => id,
      read: async () => ({
        execution: 'bad',
        hits: [hit('a', 0)],
        window: { positions: [3], examined: 3, exhausted: true },
      }),
    }),
  ).rejects.toThrow('Invalid retained Search window');
});

test('preparation advances the actual retained job; settlement alone never publishes', async () => {
  let ready = false;
  const jobs: unknown[] = [];
  const native = operations({
    capture: async () =>
      ready ? { status: 'captured', queried, repair, cost } : { status: 'preparing', repair, cost },
    repairStep: async (job) => {
      jobs.push(job);
      ready = true;
      return { status: 'settled', job, cost };
    },
  });
  await expect(
    readPublicSearchPage({ operations: native, plan, context: context(), check, canonicalId: (id) => id }),
  ).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(jobs).toEqual([repair]);
  const read = await readPublicSearchPage({
    operations: native,
    plan,
    context: context(),
    check,
    canonicalId: (id) => id,
  });
  expect(read.page.status).toBe('exhausted');
  await read.finalize();
});

test('final status is required for the exact zero-hit execution after completion work', async () => {
  const order: string[] = [];
  const native = operations({
    readStatus: async ({ execution }) => {
      order.push(execution!);
      return { status: 'unavailable', reason: 'dependency_unavailable', cost };
    },
  });
  const read = await readPublicSearchPage({
    operations: native,
    plan,
    context: context(),
    check,
    canonicalId: (id) => id,
  });
  order.push('summaries');
  await expect(read.finalize()).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(order).toEqual(['summaries', 'execution']);
});

test('interrupted continuation authenticates its retained locator and retries the same raw prefix', async () => {
  const keys: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(1)]]) };
  const binding = { operation: 'subjects.search', principal: 'anonymous', request: { sort: 'name', limit: 1 } };
  const continuation = {
    queried,
    repair,
    window: { execution: 'previous', consumed: 2 },
    work: { candidates: 3, rounds: 1 },
    frontier: { after: [2] },
  };
  const token = await encodeRetainedSearchCursor(keys, binding, 1, continuation);
  expect(token).not.toContain('retained-job');
  const decoded = await decodeSearchCursor(keys, binding, token);
  if (!decoded.ok) throw new Error('Cursor failed to authenticate');
  expect(retainedSearchContinuation(decoded.after)).toEqual(continuation);
  expect(await decodeSearchCursor(keys, { ...binding, request: { sort: 'name', limit: 2 } }, token)).toMatchObject({
    ok: false,
  });
  const locators: unknown[] = [];
  let interrupted = true;
  const successful = operations().query;
  const native = operations({
    query: async (observation, ctx, refill): Promise<PublicFilterConsumerQuery> => {
      locators.push(refill);
      if (interrupted) {
        interrupted = false;
        throw new Error('transport interrupted');
      }
      return successful(observation, ctx, refill);
    },
  });
  const read = () =>
    readPublicSearchPage({
      operations: native,
      plan,
      continuation,
      context: context(),
      check,
      canonicalId: (id) => id,
    });
  await expect(read()).rejects.toThrow('transport interrupted');
  const resumed = await read();
  await resumed.finalize();
  expect(locators).toEqual([
    { execution: 'previous', consumed: 2, size: 1 },
    { execution: 'previous', consumed: 2, size: 1 },
  ]);
});

test('a continuation spends the remaining root allowance without resetting rounds', async () => {
  const page = await collectRetainedUsefulPage({
    limit: 1,
    prepared: true,
    continuation: { execution: 'previous', consumed: 1 },
    spent: { candidates: 3, rounds: 1 },
    check,
    canonicalId: (id) => id,
    read: async (size, refill) => {
      expect(size).toBe(1);
      expect(refill).toEqual({ execution: 'previous', consumed: 1, size: 1 });
      return {
        execution: 'remaining',
        hits: [hit('last', 5)],
        window: { positions: [0], examined: 1, exhausted: true },
      };
    },
  });
  expect(page.status).toBe('exhausted');
  expect(page.candidates).toBe(4);
  expect(page.rounds).toBe(2);
});

test.each([
  { pageSize: 1, candidates: 4, rounds: 2 },
  { pageSize: 2, candidates: 5, rounds: 1 },
])(
  'a prepared continuation with no full page budget uses a bound replacement (%o)',
  async ({ pageSize, candidates, rounds }) => {
    const replacement: PublicFilterQueriedObservation = {
      consumer: { ...consumer, readDefinition: 'successor-definition', projectionGeneration: 'successor-definition' },
      snapshot: { kind: 'prepared', observation: 'replacement', build: 'replacement-build', generation: 2n },
    };
    const requests: unknown[] = [];
    const base = operations();
    const native = operations({
      capture: async ({ plan: captured, snapshot, predecessor }) => {
        expect(snapshot).toBe('prepared');
        expect(captured.after).toEqual([4]);
        expect(predecessor).toEqual(consumer);
        return { status: 'captured', queried: replacement, predecessor: predecessor!, repair, cost };
      },
      query: async (observation, ctx, refill) => {
        requests.push({ observation, refill });
        const result = await base.query(observation, ctx, refill);
        if (result.status !== 'queried') throw new Error('Test query was unavailable');
        return { ...result, queried: replacement };
      },
      readStatus: async () => ({
        status: 'observed',
        queried: replacement,
        covered: { observation: 'replacement-cut' },
        pending: [],
        changed: [],
        blocking: [],
        cost,
      }),
    });
    const read = await readPublicSearchPage({
      operations: native,
      plan: { ...plan, after: [4], pageSize, size: 2 * pageSize + 1 },
      context: context(),
      check,
      canonicalId: (id) => id,
      continuation: {
        queried,
        repair,
        window: { execution: 'spent', consumed: pageSize },
        work: { candidates, rounds },
        frontier: { after: [4] },
      },
    });
    expect(read.page.status).toBe('exhausted');
    expect(requests).toEqual([{ observation: replacement, refill: undefined }]);
    await read.finalize();
  },
);

test('a spent root rejects a changed frontier before capture and an unbound successor before query', async () => {
  const continuation = {
    queried,
    repair,
    window: { execution: 'spent', consumed: 1 },
    work: { candidates: 4, rounds: 2 },
    frontier: { after: [4] },
  };
  let captures = 0;
  const native = operations({
    capture: async ({ predecessor }) => {
      captures++;
      expect(predecessor).toEqual(consumer);
      return {
        status: 'captured',
        queried: {
          consumer: { ...consumer, readDefinition: 'unrelated-definition' },
          snapshot: { kind: 'prepared', observation: 'successor', build: 'next-build', generation: 2n },
        },
        repair,
        cost,
      };
    },
    query: async () => {
      throw new Error('An unbound successor must not execute');
    },
  });
  const resume = (after: number[]) =>
    readPublicSearchPage({
      operations: native,
      plan: { ...plan, after },
      context: context(),
      check,
      canonicalId: (id) => id,
      continuation,
    });
  await expect(resume([5])).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(captures).toBe(0);
  await expect(resume([4])).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(captures).toBe(1);
});
