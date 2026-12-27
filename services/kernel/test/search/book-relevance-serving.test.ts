import { expect, test } from 'bun:test';
import {
  bookRelevanceBound,
  confirmBookRelevance,
  offerBookRelevance,
  withinBookRelevance,
  type PostingBound,
} from '../../src/search/book-relevance-bound.ts';
import { prepareTerminalSubjectWindow } from '../../src/search/terminal-subject-window.ts';
import type { PublicFilterConsumerCaptureInput } from '../../src/search/public-filter-consumer-contract.ts';
import { bookBindingStep } from '../../src/request/book-binding-steps.ts';
import { createBookCaptureReads, createBookRelevanceReads } from '../../src/search/book-relevance-reads.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import type { PublicSearchPage, SearchPrincipal } from '../../src/search/service-contract.ts';

test('direct relevance requires one complete small shard including deleted documents and its write history', async () => {
  const shard = {
    routing: { primary: true, state: 'STARTED', relocating_node: null, node: 'native-node' },
    seq_no: { max_seq_no: 6, local_checkpoint: 6 },
    refresh: { external_total: 3 },
    retention_leases: { primary_term: 2 },
    docs: { count: 4, deleted: 6 },
  };
  const stats = {
    _shards: { total: 1, successful: 1, failed: 0 },
    indices: { books: { uuid: 'incarnation', shards: { '0': [shard] } } },
  };
  const search = { request: async () => ({ status: 200, body: stats }) } as unknown as OpenSearch;
  const bound = () => bookRelevanceBound(search, 'books', 5);
  expect(await bound()).toEqual({ uuid: 'incarnation', node: 'native-node', term: 2, sequence: 6, refresh: 3 });
  shard.docs.count = 6;
  expect(await bound()).toBeNull();
  shard.docs.count = 1;
  shard.docs.deleted = 33;
  expect(await bound()).toBeNull();
  shard.docs.deleted = 0;
  shard.seq_no = { max_seq_no: 4000, local_checkpoint: 4000 };
  expect(await bound()).toBeNull();
  shard.seq_no = { max_seq_no: 6, local_checkpoint: 5 };
  expect(await bound()).toBeNull();
  shard.seq_no.local_checkpoint = 6;
  stats._shards.total = 2;
  expect(await bound()).toBeNull();
});

test('43 title matches bypass terminal scoring only with complete posting and PIT evidence', async () => {
  const shard = {
    routing: { primary: true, state: 'STARTED', relocating_node: null, node: 'node' },
    commit: { user_data: { history_uuid: 'history' } },
    seq_no: { max_seq_no: 5000, local_checkpoint: 5000, global_checkpoint: 5000 },
    refresh: { external_total: 3 },
    retention_leases: { primary_term: 2 },
    docs: { count: 5000, deleted: 0 },
  };
  const shards = { total: 1, successful: 1, failed: 0, skipped: 0 };
  const stats = { _shards: shards, indices: { books: { uuid: 'physical', shards: { '0': [shard] } } } };
  const breakdown = { next_doc_count: 44, advance_count: 0 };
  const proof = {
    _shards: shards,
    timed_out: false,
    terminated_early: false,
    hits: { total: { relation: 'eq', value: 43 }, hits: [] },
    profile: { shards: [{ id: 'node', searches: [{ query: [{ breakdown }] }] }] },
  };
  for (const [type, value, words] of [
    ['schema:Book', 'almanac', ['almanac']],
    ['bf:Instance', '北海渡口', ['北海', '海渡', '渡口']],
    ['schema:BookSeries', '渡口', ['渡口']],
  ] as const) {
    const plan: PublicFilterConsumerCaptureInput = {
      text: { kind: 'term', value },
      filterDocument: { type: { in: [type] } },
      sort: 'relevance',
      size: 41,
      pageSize: 20,
    };
    const terms = Object.fromEntries(words.map((word, position) => [word, { doc_freq: 43, tokens: [{ position }] }]));
    const probes: unknown[] = [];
    const search = {
      async request(_method: string, path: string, body: unknown) {
        if (path === '/books/_stats/docs,refresh') return { status: 200, body: stats };
        if (path === '/books/_mapping/field/search_text') {
          const mapping = { search_text: { type: 'text', analyzer: 'cjk_bigram_v2' } };
          return { status: 200, body: { books: { mappings: { search_text: { mapping } } } } };
        }
        if (path === '/books/_mtermvectors') {
          const doc = { _index: 'books', found: true, term_vectors: { search_text: { terms } } };
          return { status: 200, body: { docs: [doc] } };
        }
        if (path !== '/books/_search') throw new Error(path);
        probes.push(body);
        return { status: 200, body: proof };
      },
    } as unknown as OpenSearch;
    async function choose(input = plan) {
      const bounds: PostingBound[] = [];
      offerBookRelevance(search, 'books', input, (bound) => bounds.push(bound));
      const terminal = await prepareTerminalSubjectWindow(search, '', 'books', input, Date.now() + 5_000);
      return { terminal, bound: bounds[0] };
    }
    const { terminal, bound } = await choose();
    expect(terminal).toBeUndefined();
    expect(probes).toEqual([
      expect.objectContaining({ size: 0, query: { match: { search_text: { query: value, operator: 'or' } } } }),
    ]);
    if (!bound) throw new Error('Missing posting proof');
    expect(await confirmBookRelevance(search, bound, 'physical')).toBe(true);
    expect(await confirmBookRelevance(search, bound, 'replacement')).toBe(false);
    shard.refresh.external_total++;
    expect(await confirmBookRelevance(search, bound, 'physical')).toBe(false);
    shard.refresh.external_total--;
    shard.seq_no.max_seq_no++;
    expect(await confirmBookRelevance(search, bound, 'physical')).toBe(false);
    shard.seq_no.max_seq_no--;
    const actual = {
      result: { total: { relation: 'exact' as const, value: 43 } },
      window: { examined: 41 },
      cost: { engineSearches: 1, engineIteratorSteps: 91 },
    };
    expect(withinBookRelevance(actual, bound.count, 20)).toBe(true);
    actual.cost.engineIteratorSteps = 100_000;
    expect(withinBookRelevance(actual, bound.count, 20)).toBe(false);
    actual.cost.engineIteratorSteps = 91;
    actual.result.total.value++;
    expect(withinBookRelevance(actual, bound.count, 20)).toBe(false);
    proof.hits.total.relation = 'gte';
    expect((await choose()).terminal).toBeDefined();
    proof.hits.total.relation = 'eq';
    proof.terminated_early = true;
    expect((await choose()).bound).toBeUndefined();
    proof.terminated_early = false;
    proof.hits.total.value = 61;
    expect((await choose()).bound).toBeUndefined();
    proof.hits.total.value = 43;
    expect((await choose({ ...plan, text: { kind: 'phrase', value } })).bound).toBeUndefined();
    const pair = { type: { in: ['schema:Book', 'bf:Instance'] } };
    expect((await choose({ ...plan, filterDocument: pair })).bound).toBeUndefined();
    expect(probes).toHaveLength(4);
  }
});

const page = (): PublicSearchPage => ({
  subjects: [],
  kinds: { values: [], next: 'original-kind-cursor' },
  next: null,
  as_of: new Date().toISOString(),
});

test('only readers waiting before capture share a ranking and each completes before the common final', async () => {
  const read = createBookRelevanceReads();
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const events: string[] = [];
  type Execute = Parameters<typeof read>[2];
  const reader = (id: string, execute: Execute, denied = false) =>
    read(
      'same Book plan',
      {
        principal: `account:${id}`,
        now: Date.now(),
        deadline: Date.now() + 5000,
        async complete(own) {
          events.push('viewer ' + id);
          if (denied) throw new Error('withdrawn');
          expect(own.kinds?.next).toBe('account:' + id);
        },
      },
      execute,
    );
  const first = reader('first', async (captured) => {
    await entered.promise;
    captured!();
    await finish.promise;
    return page();
  });
  const shared =
    (principal: SearchPrincipal): Execute =>
    async (captured, complete) => {
      events.push('rank');
      captured!();
      const result = page();
      result.kinds!.next = principal;
      await complete!(result, async (member) => member.principal);
      events.push('final');
      return result;
    };
  const allowed = reader('allowed', shared('account:allowed'));
  const denied = reader('denied', shared('account:denied'), true);
  const replies = Promise.allSettled([allowed, denied]);
  entered.resolve();
  const [a, b] = await replies;
  expect(a.status).toBe('fulfilled');
  expect(b.status).toBe('rejected');
  expect(b.status === 'rejected' && b.reason.message).toBe('withdrawn');
  expect(events[0]).toBe('rank');
  expect(events.slice(1, -1).sort()).toEqual(['viewer allowed', 'viewer denied']);
  expect(events.at(-1)).toBe('final');
  finish.resolve();
  await first;
});

test('a failed final withholds every reader and a fresh search can use the registration', async () => {
  const read = createBookRelevanceReads();
  const gate = Promise.withResolvers<void>();
  const reader = { principal: 'anonymous' as const, now: 0, deadline: Date.now() + 5000, complete: async () => {} };
  const first = read('book', reader, async () => {
    await gate.promise;
    return page();
  });
  const execute: Parameters<typeof read>[2] = async (_captured, complete) => {
    await complete!(page(), async () => null);
    throw new Error('privacy cut changed');
  };
  const denied = Promise.allSettled([read('book', reader, execute), read('book', reader, execute)]);
  gate.resolve();
  await first;
  expect((await denied).map((reply) => reply.status)).toEqual(['rejected', 'rejected']);
  expect((await read('book', reader, async () => page())).next).toBeNull();
});

test('a page with more hits gives each waiting reader its own observation and cursor', async () => {
  const read = createBookRelevanceReads();
  const gate = Promise.withResolvers<void>();
  const reader = { principal: 'anonymous' as const, now: 0, deadline: Date.now() + 5000, complete: async () => {} };
  const first = read('book', reader, async () => {
    await gate.promise;
    return page();
  });
  const open = (next: string) =>
    read('book', reader, async (_captured, complete) => {
      const own = { ...page(), next };
      await complete?.(own, async () => null);
      return own;
    });
  const replies = Promise.all([open('cursor-a'), open('cursor-b')]);
  gate.resolve();
  await first;
  expect((await replies).map((result) => result.next)).toEqual(['cursor-a', 'cursor-b']);
});

test('PIT retention batches distinct waiting registrations under their earliest remaining deadline', async () => {
  const capture = createBookCaptureReads();
  const owner = {};
  const gate = Promise.withResolvers<void>();
  const now = Date.now();
  const batches: { keys: readonly string[]; deadline: number }[] = [];
  const retain = (key: string, deadline: number) =>
    capture(async () =>
      bookBindingStep('retain', owner, 'one target', key, deadline, key, async (keys, until) => {
        batches.push({ keys, deadline: until });
        if (key === 'first') await gate.promise;
        return keys.map((id) => 'observation:' + id);
      }),
    );
  const first = retain('first', now + 3000);
  const second = retain('a', now + 2400);
  const third = retain('b', now + 2100);
  const expired = Promise.allSettled([retain('lost', now - 1)]);
  const repeat = retain('b', now + 2500);
  gate.resolve();
  expect(await Promise.all([first, second, third, repeat])).toEqual([
    'observation:first',
    'observation:a',
    'observation:b',
    'observation:b',
  ]);
  expect((await expired)[0]).toMatchObject({ status: 'rejected', reason: { code: 'deadline_exceeded' } });
  expect(batches).toEqual([
    { keys: ['first'], deadline: now + 3000 },
    { keys: ['a', 'b'], deadline: now + 2100 },
    { keys: ['b'], deadline: now + 2500 },
  ]);
});
