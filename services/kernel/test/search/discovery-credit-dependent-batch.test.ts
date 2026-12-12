import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import { newId, partitionOf } from '../../src/route/route.ts';
import { createDiscoveryProjection } from '../../src/search/account-discovery.ts';
import { discoveryDocumentId, discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { CreditDependentRun } from '../../src/search/credit-dependent-run.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { DISCOVERY_DOCUMENT_FORMAT, type DiscoveryKey } from '../../src/search/discovery.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';

const unavailable = async (): Promise<never> => {
  throw new Error('Unexpected non-search operation');
};
const registry = createDiscoveryRegistry({
  release: bundledRelease,
  semantic: {
    source: { read: unavailable, count: unavailable },
    hydrate: unavailable,
    icons: Object.fromEntries(Object.keys(bundledRelease.types).map((type) => [type, 'catalogue'])),
  },
  accounts: {
    source: { read: unavailable, count: unavailable, page: unavailable },
    hydrate: unavailable,
    labels: { en: 'Accounts' },
    icon: 'account',
  },
});
const pool = new Proxy({} as Pool, {
  get() {
    throw new Error('Unexpected database operation');
  },
});
const mapping = discoveryIndexDefinition().mappings;

type Request = {
  path: string;
  body: unknown;
  answer: (body: unknown, status?: number) => void;
  fail: (error: Error) => void;
};
function engine(checkMapping?: (attempt: number) => Promise<void>) {
  const sent: Request[] = [];
  const waiting: Request[] = [];
  let listener: ((call: Request) => void) | undefined;
  let mappingReads = 0;
  const transport: OpenSearch = {
    async request<T>(method: string, path: string, body?: unknown, options?: Parameters<OpenSearch['request']>[3]) {
      if (method === 'GET' && path.endsWith('/_mapping')) {
        mappingReads++;
        if (checkMapping) await checkMapping(mappingReads);
        return { status: 200, body: { [path.split('/')[1]!]: { mappings: mapping } } as T };
      }
      expect(method).toBe('POST');
      expect(path.endsWith('/_search')).toBe(true);
      expect(options?.query).toEqual({ allow_partial_search_results: false });
      const r = Promise.withResolvers<{ status: number; body: T }>();
      const call = {
        path,
        body,
        answer: (value: unknown, status = 200) => r.resolve({ status, body: value as T }),
        fail: r.reject,
      };
      sent.push(call);
      if (listener) {
        const receive = listener;
        listener = undefined;
        receive(call);
      } else waiting.push(call);
      return r.promise;
    },
    bulk: unavailable,
  };
  function next(): Promise<Request> {
    const call = waiting.shift();
    if (call) return Promise.resolve(call);
    if (listener) throw new Error('Only one outstanding request observer is expected');
    return new Promise((resolve) => {
      listener = resolve;
    });
  }
  function owner(generation = 3, incarnation = 'first') {
    return createDiscoveryProjection({
      pool,
      search: transport,
      registry,
      listing: { read: unavailable },
      target: { prefix: 'credits-', generation, uuid: 'index-' + generation, incarnation },
    }).creditDependents;
  }
  return {
    owner,
    next,
    sent,
    get mappingReads() {
      return mappingReads;
    },
  };
}
const zero = () => ({
  timed_out: false,
  _shards: { total: 2, successful: 2, skipped: 0, failed: 0 },
  hits: { hits: [] as unknown[] },
});
const hit = (id: string, sort = id) => ({ _source: { id, route: 19, kind: 'schema:Book' }, sort: [sort] });
const complete = (...hits: unknown[]) => ({ ...zero(), hits: { hits } });
const key = (id: string) => ({ owner: 'semantic' as const, kind: 'schema:Book', id, route: 19 });
function works(count: number, route = 19): DiscoveryKey[] {
  return Array.from({ length: count }, () => newId(route))
    .sort()
    .map((id): DiscoveryKey => ({ owner: 'semantic', kind: 'schema:Book', route, id }));
}
function nativeHit(work: DiscoveryKey) {
  const { id, kind, route } = work;
  return { _source: { id, kind, route }, sort: [discoveryDocumentId(registry, work)] };
}
const creators = (...ids: string[]) => ({ creators: ids });
const filter = (ids: string[]) => ({
  bool: {
    filter: [
      { term: { document_format: DISCOVERY_DOCUMENT_FORMAT } },
      { nested: { path: 'credited_names', query: { terms: { 'credited_names.targetId': ids } } } },
    ],
  },
});
const direct = (ids: string[], after?: string) => ({
  size: 500,
  track_total_hits: false,
  _source: ['id', 'route', 'kind'],
  query: filter(ids),
  sort: [{ identity: 'asc' }],
  ...(after === undefined ? {} : { search_after: [after] }),
});
const probe = (ids: string[]) => ({
  size: 1,
  track_total_hits: false,
  _source: false,
  sort: ['_doc'],
  query: filter(ids),
});

async function burst() {
  const e = engine(),
    lookup = e.owner();
  const first = lookup(creators('busy'));
  const initial = await e.next();
  expect(initial.body).toEqual(direct(['busy']));
  const left = lookup(creators('left', 'shared')),
    right = lookup(creators('shared', 'right'));
  const combined = await e.next();
  expect(combined.body).toEqual(probe(['left', 'shared', 'right']));
  expect(combined.path).toBe('/credits-discovery-g3/_search');
  initial.answer(zero());
  expect(await first).toEqual([]);
  return { e, lookup, left, right, combined };
}

test('one idle caller goes directly to the ordinary query and the next caller takes a fresh observation', async () => {
  const e = engine(),
    lookup = e.owner();
  for (const available of [false, true]) {
    const result = lookup(creators('a'));
    const request = await e.next();
    expect(request.body).toEqual(direct(['a']));
    request.answer(available ? complete(hit('new')) : zero());
    expect(await result).toEqual(available ? [key('new')] : []);
  }
  expect(e.sent).toHaveLength(2);
});

test('the same projection retries a failed shared mapping check and retains the successful check', async () => {
  const mapping = Promise.withResolvers<void>();
  const unavailable = new Error('Mapping request unavailable');
  const e = engine(async (attempt) => {
    if (attempt === 1) await mapping.promise;
  });
  const lookup = e.owner();
  const affected = Promise.allSettled([lookup(creators('new-book')), lookup({ staleRelease: 'old-release' })]);
  expect(e.mappingReads).toBe(1);
  mapping.reject(unavailable);
  expect(await affected).toEqual([
    { status: 'rejected', reason: unavailable },
    { status: 'rejected', reason: unavailable },
  ]);
  expect(e.sent).toHaveLength(0);

  for (const id of ['new-book', 'later-book']) {
    const result = lookup(creators(id));
    const outcome = Promise.allSettled([result]);
    expect(e.mappingReads).toBe(2);
    const request = await e.next();
    expect(request.body).toEqual(direct([id]));
    request.answer(zero());
    expect(await outcome).toEqual([{ status: 'fulfilled', value: [] }]);
  }
});

test('a complete fresh zero resolves exactly the waiting calls in its own projection instance', async () => {
  const { e, lookup, left, right, combined } = await burst();
  const late = lookup(creators('left'));
  const lateRequest = await e.next();
  expect(lateRequest.body).toEqual(direct(['left']));
  const others = [e.owner(4), e.owner(3, 'replacement')].map((owner) => owner(creators('left')));
  const nextGeneration = await e.next(),
    replacement = await e.next();
  expect(nextGeneration.path).toBe('/credits-discovery-g4/_search');
  expect(replacement.path).toBe(combined.path);
  for (const request of [nextGeneration, replacement]) expect(request.body).toEqual(direct(['left']));
  combined.answer(zero());
  expect(await Promise.all([left, right])).toEqual([[], []]);
  lateRequest.answer(complete(hit('late')));
  nextGeneration.answer(complete(hit('g4')));
  replacement.answer(complete(hit('replacement')));
  expect(await late).toEqual([key('late')]);
  expect(await Promise.all(others)).toEqual([[key('g4')], [key('replacement')]]);
  expect(e.sent).toHaveLength(5);
});

test('a positive union falls back by original operand; complete pages retain exact keys and continuation', async () => {
  const { e, left, right, combined } = await burst();
  combined.answer(complete({})); // The probe intentionally retrieves no source.
  const a = await e.next(),
    b = await e.next();
  expect(a.body).toEqual(direct(['left', 'shared']));
  expect(b.body).toEqual(direct(['shared', 'right']));
  const ordered = works(501);
  const page = ordered.slice(0, 500).map(nativeHit);
  a.answer(complete(...page));
  b.answer(complete(hit('other')));
  const continuation = await e.next();
  expect(continuation.body).toEqual(direct(['left', 'shared'], page.at(-1)!.sort[0]!));
  continuation.answer(complete(nativeHit(ordered.at(-1)!)));
  expect([...(await left)]).toEqual(ordered);
  expect(await right).toEqual([key('other')]);
});

test('one full walk preserves local precedence, old kinds, home order and native writer chunks', async () => {
  const e = engine();
  const local = works(514);
  const foreign = works(485, 33);
  const changed: DiscoveryKey = { ...local[0]!, owner: 'semantic', kind: 'schema:Person' };
  const rows = [...local, ...foreign, changed].map(nativeHit).sort((a, b) => (a.sort[0]! < b.sort[0]! ? -1 : 1));
  const pending = e.owner()(creators('one'));
  for (let offset = 0; offset < 1_000; offset += 500) {
    const request = await e.next();
    expect(request.body).toEqual(direct(['one'], offset === 0 ? undefined : rows[offset - 1]!.sort[0]));
    request.answer(complete(...rows.slice(offset, offset + 500)));
  }
  const last = await e.next();
  expect(last.body).toEqual(direct(['one'], rows.at(-1)!.sort[0]));
  last.answer(zero());
  const result = await pending;
  if (Array.isArray(result)) throw new Error('Expected one compact walk');
  const account: DiscoveryKey = { owner: 'accounts', kind: 'account', route: 19, id: newId(19) };
  const batches = [...result.batches(partitionOf(19), [account, local[513]!, local[513]!])];
  const expected = [local[513]!, ...local.slice(0, 513), changed];
  expect(batches).toEqual([
    [1, expected.slice(0, 256)],
    [1, expected.slice(256, 512)],
    [1, expected.slice(512)],
    [1, [account]],
    [2, foreign.slice(0, 256)],
    [2, foreign.slice(256)],
  ]);
  expect(result.length).toBe(1_000);
});

test('a local key excludes only the same kind and the run keeps no mutable input objects', () => {
  const run = new CreditDependentRun(registry);
  const first = works(1, 0xffff)[0]!;
  const second = { ...first, owner: 'semantic', kind: 'schema:Person' } as const;
  const mutable = { ...first };
  run.append(mutable, nativeHit(first).sort);
  run.append(second, nativeHit(second).sort);
  mutable.id = newId(0xffff);
  expect([...run]).toEqual([first, second]);
  expect([...run.batches(4095, [second, second])]).toEqual([[4095, [second, first]]]);
  expect([...run.batches(4095, [first])]).toEqual([[4095, [first, second]]]);
});

test('a failed, repeated or mismatched continuation cannot deliver an earlier full page', async () => {
  const page = works(501).map(nativeHit);
  const later = page[500]!;
  for (const response of [
    { ...zero(), timed_out: true },
    { ...zero(), _shards: { total: 0, successful: 0, skipped: 0, failed: 0 } },
    { ...zero(), _shards: { total: 2, successful: 1, skipped: 0, failed: 1 } },
    complete(page[499]!),
    complete({ ...later, sort: ['wrong'] }),
    complete({ ...later, _source: { ...later._source, route: 20 } }),
  ]) {
    const e = engine();
    const outcome = Promise.allSettled([e.owner()(creators('one'))]);
    (await e.next()).answer(complete(...page.slice(0, 500)));
    (await e.next()).answer(response);
    expect((await outcome)[0]!.status).toBe('rejected');
  }
});

test('overlapping creator chunks retain the complete cross-chunk deduplication', async () => {
  const e = engine();
  const ids = Array.from({ length: 257 }, (_, index) => String(index));
  const keys = works(501);
  const pending = e.owner()(creators(...ids));
  (await e.next()).answer(complete(...keys.slice(0, 500).map(nativeHit)));
  (await e.next()).answer(zero());
  const second = await e.next();
  expect(second.body).toEqual(direct(ids.slice(256)));
  second.answer(complete(nativeHit(keys[0]!), nativeHit(keys[500]!)));
  expect(await pending).toEqual(keys);
});

const failures: [string, (r: Request) => void][] = [
  ['timed out', (r) => r.answer({ ...zero(), timed_out: true })],
  ['partial shards', (r) => r.answer({ ...zero(), _shards: { total: 2, successful: 1, skipped: 0, failed: 1 } })],
  ['missing shards', (r) => r.answer({ timed_out: false, hits: { hits: [] } })],
  ['zero shard target', (r) => r.answer({ ...zero(), _shards: { total: 0, successful: 0, skipped: 0, failed: 0 } })],
  ['early termination', (r) => r.answer({ ...zero(), terminated_early: true })],
  ['malformed hits', (r) => r.answer({ ...zero(), hits: {} })],
  ['failed status', (r) => r.answer(zero(), 503)],
  ['transport error', (r) => r.fail(new Error('probe unavailable'))],
];
for (const [label, answer] of failures)
  test('optional ' + label + ' gives each home its own outcome and a sibling error cannot erase success', async () => {
    const { e, left, right, combined } = await burst();
    const outcomes = Promise.allSettled([left, right]);
    answer(combined);
    const a = await e.next(),
      b = await e.next();
    expect(a.body).toEqual(direct(['left', 'shared']));
    expect(b.body).toEqual(direct(['shared', 'right']));
    const error = new Error('home-specific failure');
    a.fail(error);
    b.answer(complete(hit('own')));
    expect(await outcomes).toEqual([
      { status: 'rejected', reason: error },
      { status: 'fulfilled', value: [key('own')] },
    ]);
  });

test('release invalidation remains an independent exact search while a creator union is in flight', async () => {
  const { e, lookup, left, right, combined } = await burst();
  const release = 'sha256:' + 'a'.repeat(64);
  const changed = lookup({ staleRelease: release });
  const call = await e.next();
  expect(call.body).toEqual({
    ...direct([]),
    query: {
      bool: {
        filter: [
          { term: { document_format: DISCOVERY_DOCUMENT_FORMAT } },
          {
            nested: {
              path: 'credited_names',
              query: { bool: { must_not: [{ term: { 'credited_names.release': release } }] } },
            },
          },
        ],
      },
    },
  });
  call.answer(complete(hit('old-release')));
  expect(await changed).toEqual([key('old-release')]);
  combined.answer(zero());
  expect(await Promise.all([left, right])).toEqual([[], []]);
});

test('an overflowing creator vector keeps its own original query', async () => {
  const e = engine(),
    lookup = e.owner();
  const busy = lookup(creators('busy')),
    initial = await e.next();
  const leftIds = Array.from({ length: 250 }, (_, i) => 'left-' + i);
  const rightIds = Array.from({ length: 7 }, (_, i) => 'right-' + i);
  const rest = [lookup(creators(...leftIds)), lookup(creators(...rightIds))];
  const a = await e.next(),
    b = await e.next();
  expect([a.body, b.body]).toContainEqual(direct(leftIds));
  expect([a.body, b.body]).toContainEqual(direct(rightIds));
  for (const r of [initial, a, b]) r.answer(zero());
  expect(await Promise.all([busy, ...rest])).toEqual([[], [], []]);
});
