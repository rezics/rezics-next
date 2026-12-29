import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import { Admission } from '../../src/http/admission.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { PublicFilterSource } from '../../src/semantic/public-filter-source-contract.ts';
import {
  BookRankCapacityError,
  BookRankGrantChangedError,
  BookRankReaderChangedError,
  BookRankWindowError,
} from '../../src/search/book-rank-receiver.ts';
import { createBookRankWindowReader } from '../../src/search/book-rank-window-reader.ts';
import { bookRankParentDigest, newBookRankWindowCursor } from '../../src/search/book-rank-window.ts';
import { DISCOVERY_DOCUMENT_FORMAT, type DiscoveryEngineHit } from '../../src/search/discovery.ts';
import type { SubjectSnapshot } from '../../src/search/source.ts';
import { bookFilterPopulationPlan } from '../../src/search/discovery-candidate-coverage.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { SEARCH_GLOBAL_CONTEXT } from '../../src/search/global-context.ts';
import { encode } from '../../src/search/public-filter-codec.ts';

const unused = async (): Promise<never> => {
  throw new Error('Unexpected native reader');
};

function keywordIdentityRows(count: number) {
  const keyword = SEARCH_GLOBAL_CONTEXT.id;
  const home = partitionOf(routeOf(keyword)!);
  const generation = String(count);
  return [
    {
      sources: [
        {
          subject_id: keyword,
          original: keyword,
          control_partition: home,
          control_group: keyword,
          epoch: generation,
          owner_epoch: 1,
          dirty_revision: '0',
          captured_revision: '0',
          terminal: keyword,
          closure_state: 'legacy',
          current_target: null,
        },
      ],
      owners: [{ partition_no: home, epoch: 1, position: '0', write_state: 'active' }],
      groups: [
        {
          partition_no: home,
          terminal: keyword,
          requested_original: keyword,
          redirected: false,
          owner_epoch: 1,
          closure_state: 'open',
          published_epoch: generation,
        },
      ],
      direct_scope: {
        subjects: [{ id: keyword, visibility: 'visible', security_revision: '0' }],
        group: { generation, version: generation, closure_incarnation: keyword, observed_count: String(count) },
      },
    },
  ];
}

function fixture(nativeReply?: (index: string) => unknown) {
  const subjects = { read: unused, count: unused, readBookAnchorsOnSnapshot: unused };
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: subjects,
      hydrate: unused,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'book'])),
    },
    accounts: {
      source: { read: unused, count: unused, page: unused },
      hydrate: unused,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  const { populationCoverage: _populationCoverage, ...plan } = bookFilterPopulationPlan(registry, bundledRelease)!;
  const target = {
    prefix: 'refused-',
    generation: 1,
    uuid: 'physical',
    incarnation: crypto.randomUUID(),
    state: 'active',
    capability: null,
    metadataKinds: [],
  };
  const index = 'refused-discovery-g1';
  const consumer = {
    physicalTarget: index,
    incarnation: target.uuid,
    consumerGeneration: '1',
    projectionGeneration: '1',
    meaningDigest: bundledDigest,
    readDefinition: crypto.randomUUID(),
    catalogue: null,
  };
  const registration = createHash('sha256').update('fixture registration').digest('hex');
  let grantId = crypto.randomUUID();
  let reader = crypto.randomUUID();
  const boot = crypto.randomUUID();
  const calls = { grant: 0, parent: 0, rank: 0, retained: 0 };
  let checkouts = 0;
  let activeCheckouts = 0;
  let active = true;
  let adoptions = 0;
  let onDispatch: (() => Promise<void>) | undefined;
  let keywordCount = 1;
  let savedWindow = false;
  let stockWindowCurrent = true;
  let stockParentCurrent = true;
  let includeDirectOpeningScope = true;
  const stockOpenings: string[] = [];
  const shapeReuse: unknown[] = [];
  let shapeMatches = true;
  const snapshots: string[] = [];
  const custodyDeadlines: unknown[] = [];
  const stockClosures: number[] = [];
  const parent = {
    identity: 'original-parent',
    registration,
    definition: consumer.readDefinition,
    consumer: encode(consumer),
    predicate: JSON.stringify({ keywords: [SEARCH_GLOBAL_CONTEXT.id] }),
  };
  const retainedHits = [newId(0), newId(0)].map((id): DiscoveryEngineHit => ({
    key: { owner: 'semantic', kind: 'schema:Book', id, route: 0 },
    index,
    sourcePosition: '1',
    revision: '1',
    matched: [],
    sort: [1, id],
  }));
  const bookTerms = new Map<number, SubjectSnapshot>();
  const parentDigest = bookRankParentDigest('original-parent');
  const hint = () => ({ boot, id: grantId, epoch: 1, reader, expires: Date.now() + 90_000 });
  const pool = {
    async connect() {
      checkouts++;
      activeCheckouts++;
      return {
        async query(input: string | { text: string; name?: string; values?: readonly unknown[] }) {
          const query = typeof input === 'string' ? { text: input } : input;
          if (/^(BEGIN|COMMIT|ROLLBACK)\b/.test(query.text)) snapshots.push(query.text.split(' ')[0]!);
          if (query.name === 'stock_book_rank_opening_v2' || query.name === 'stock_book_rank_disclosure_v1')
            custodyDeadlines.push(query.values?.[6]);
          if (/^(BEGIN|SET LOCAL|COMMIT|ROLLBACK)\b/.test(query.text))
            return { command: query.text.split(' ')[0], rows: [] };
          if (query.text.includes('search.write_book_rank_window(')) {
            adoptions++;
            return { rows: [{ written: true }] };
          }
          if (
            query.text.includes('INSERT INTO search.public_preparation AS stored') ||
            query.text.includes('SELECT 1 FROM search.book_rank_admission') ||
            query.text.includes('g.activation_receipt IS NOT NULL AND g.erasure_revision=')
          )
            return { rowCount: 1, rows: [{}] };
          if (query.text.startsWith('SELECT pg_advisory_xact_lock_shared(')) return { rows: [{}] };
          if (query.text.includes('FROM search.book_rank_window w')) {
            if (!query.text.includes('JOIN search.book_rank_grant g')) return { rowCount: 1, rows: [{}] };
            calls.retained++;
            return {
              rows: savedWindow
                ? [
                    {
                      id: grantId,
                      registration,
                      writerRevision: '1',
                      erasureRevision: '0',
                      parentDigest,
                      requestDigest: 'request-digest',
                      attempt: 'original-attempt',
                      rawDigest: createHash('sha256').update(canonicalize(retainedHits)!).digest('hex'),
                      rawCount: retainedHits.length,
                    },
                  ]
                : [],
            };
          }
          if (query.text.includes('FROM search.public_filter_preparation_segment')) {
            return {
              rows: retainedHits.map((hit, ordinal) => ({
                raw_ordinal: ordinal,
                output_ordinal: ordinal,
                payload: { hit, owner: { original: hit.key.id, terminal: hit.key.id } },
              })),
            };
          }
          if (query.name === 'semantic_identity_subject_scope_point_v1') {
            stockOpenings.push(query.name);
            return { rows: keywordIdentityRows(keywordCount) };
          }
          if (query.name === 'stock_book_rank_opening_v2') {
            stockOpenings.push(query.name);
            shapeReuse.push(query.values?.at(-1));
            const cut = { allocation: target.incarnation, lineage: 'book-copy-cut', lanes: ['0', '0', '0', '0'] };
            return {
              rows: [
                {
                  payload: encode({ parent: null, consumed: 0, raw: retainedHits, exhausted: true }),
                  count: retainedHits.length,
                  registration,
                  expiresAt: String(Date.now() + 90_000),
                  erasureRevision: '0',
                  writerRevision: '0',
                  originalCut: cut,
                  currentCut: null,
                  binding: { ...parent, shape_matches: shapeMatches },
                  keyword: includeDirectOpeningScope ? keywordIdentityRows(keywordCount)[0] : null,
                },
              ],
            };
          }
          if (query.name === 'search_discovery_book_rank_delta_v6') {
            stockOpenings.push(query.name);
            return { rows: [] };
          }
          if (query.name === 'stock_book_rank_disclosure_v1') {
            const examined = JSON.parse(query.values?.at(-4) as string).length;
            stockClosures.push(examined);
            return {
              rows: [
                {
                  rank_current: stockWindowCurrent,
                  covered: stockParentCurrent,
                  read_only: true,
                  examined,
                  keyword: stockWindowCurrent && stockParentCurrent ? keywordIdentityRows(keywordCount)[0] : null,
                },
              ],
            };
          }
          if (query.name === 'book_rank_first_final_v2') {
            const examined = JSON.parse(query.values?.[10] as string).length;
            return { rows: [{ covered: true, read_only: true, examined }] };
          }
          if (query.name === 'book_rank_first_parent_v2') {
            calls.parent++;
            return { rows: [parent] };
          }
          if (query.text.includes("g.state='active'")) {
            calls.grant++;
            return {
              rows: active
                ? [
                    {
                      ...hint(),
                      cut: reader,
                      index,
                      erasureRevision: '0',
                      registration,
                      definition: consumer.readDefinition,
                    },
                  ]
                : [],
            };
          }
          return unused();
        },
        release() {
          activeCheckouts--;
        },
      };
    },
  } as unknown as Pool;
  const windowRefusal = new BookRankWindowError();
  let refusal: Error = windowRefusal;
  const ranked = createBookRankWindowReader(
    pool,
    new Uint8Array(32),
    {
      async rank({ index }) {
        calls.rank++;
        await onDispatch?.();
        if (nativeReply) return { body: nativeReply(index), requestDigest: 'rank-request' };
        throw refusal;
      },
    },
    { request: unused, bulk: unused },
    'lifetime',
  );
  const visit = (overrides: Partial<Parameters<typeof ranked>[0]> = {}) =>
    ranked({
      registry,
      plan,
      target,
      meaning: { digest: bundledDigest, release: bundledRelease, head: 1 },
      source: {
        readPublicFilterSubjectIdentities: async ({ subjects: ids }) => ({
          status: 'observed',
          rows: ids.map((subject) => ({
            subject,
            terminal: subject,
            partition: partitionOf(routeOf(subject)!),
            currentRelease: bundledDigest,
            securityRevision: '1',
          })),
          bookTerms,
          cost: {
            inputKeys: ids.length,
            candidates: ids.length,
            accessPoints: 0,
            dependencyPoints: 0,
            engineSearches: 0,
            engineIteratorSteps: 0,
            outputSlots: ids.length,
            resultWrites: 0,
            frontierWrites: 0,
          },
        }),
        readPublicFilterProjectionPage: unused,
        readPrivacyReductionHeads: unused,
        readPrivacyReductionPage: unused,
      } satisfies PublicFilterSource,
      subjects,
      deadline: Date.now() + 5_000,
      ...overrides,
    });
  return {
    calls,
    adoptions: () => adoptions,
    checkouts: () => checkouts,
    activeCheckouts: () => activeCheckouts,
    onDispatch(work: () => Promise<void>) {
      onDispatch = work;
    },
    hint,
    close() {
      active = false;
    },
    visit,
    addKeywordAlias() {
      keywordCount++;
    },
    retainWindow() {
      savedWindow = true;
      return newBookRankWindowCursor(consumer, 1);
    },
    stockContinuation() {
      const execution = crypto.randomUUID();
      return {
        queried: { consumer, snapshot: { kind: 'pit' as const, observation: `0:${execution}`, pit: 'stock-pit' } },
        execution,
        consumed: 1,
      };
    },
    stockOpenings,
    shapeReuse,
    setShapeMatch(matches: boolean) {
      shapeMatches = matches;
    },
    snapshots,
    custodyDeadlines,
    stockClosures,
    omitDirectOpeningScope() {
      includeDirectOpeningScope = false;
    },
    expireStockWindow() {
      stockWindowCurrent = false;
    },
    changeStockParent() {
      stockParentCurrent = false;
    },
    plan,
    target,
    consumer,
    refuse(error: Error) {
      refusal = error;
    },
    rotate() {
      grantId = crypto.randomUUID();
      reader = crypto.randomUUID();
    },
  };
}

test('a projected signed Book hit opens with its original identity and native versions', async () => {
  const id = newId(0);
  const kind = 'schema:Book';
  const identity = `discovery-v1:${encodeURIComponent(kind)}:${id}`;
  const sourcePosition = '9007199254740997';
  const sort = [1, id, kind, identity];
  const key = { owner: 'semantic' as const, kind, route: 0, id };
  const f = fixture((index) => ({
    _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
    timed_out: false,
    hits: {
      total: { relation: 'eq', value: 1 },
      hits: [
        {
          _index: index,
          _id: identity,
          _score: 1,
          sort,
          _source: {
            ...key,
            identity,
            document_format: DISCOVERY_DOCUMENT_FORMAT,
            type: kind,
            partition: 0,
            security_revision: 1,
            source_position: sourcePosition,
          },
        },
      ],
    },
  }));
  const opened = await f.visit();
  expect(opened?.hits).toEqual([
    {
      key,
      index: f.consumer.physicalTarget,
      sourcePosition,
      revision: '1',
      matched: [],
      sort,
      engineEvidence: { matched: [] },
    },
  ]);
  expect(f.activeCheckouts()).toBe(0);
});

test('opening peers share one immutable rank receipt with separate FINAL checks and cursor positions', async () => {
  const kind = 'schema:Book';
  const books = [newId(0), newId(0), newId(0)].sort();
  const f = fixture((index) => ({
    _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
    timed_out: false,
    hits: {
      total: { relation: 'eq', value: books.length },
      hits: books.map((id) => {
        const identity = `discovery-v1:${encodeURIComponent(kind)}:${id}`;
        return {
          _index: index,
          _id: identity,
          _score: 1,
          sort: [1, id, kind, identity],
          _source: {
            id,
            owner: 'semantic',
            kind,
            type: kind,
            route: 0,
            identity,
            document_format: DISCOVERY_DOCUMENT_FORMAT,
            partition: 0,
            security_revision: 1,
            source_position: '1',
          },
        };
      }),
    },
  }));
  const dispatched = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const leaderReturn = Promise.withResolvers<void>();
  f.onDispatch(async () => {
    if (f.calls.rank !== 1) return;
    dispatched.resolve();
    await release.promise;
  });
  const rankGrantHint = f.hint();
  const first = f.visit({
    rankGrantHint,
    waitForRank: async (work) => {
      const result = await work();
      await leaderReturn.promise;
      return result;
    },
  });
  const second = f.visit({ rankGrantHint });
  await dispatched.promise;
  try {
    const late = await f.visit({ rankGrantHint });
    const different = await f.visit({
      rankGrantHint,
      plan: { ...f.plan, text: { kind: 'term', value: 'other book' } },
    });
    expect(late?.hits).toHaveLength(3);
    expect(different?.hits).toHaveLength(3);
  } finally {
    release.resolve();
  }
  const b = await second.finally(leaderReturn.resolve);
  const a = await first;
  if (!a || !b) throw new Error('Missing signed Book rank window');
  expect(a.hits).toEqual(b.hits);
  expect(f.calls).toEqual({ grant: 4, parent: 4, rank: 3, retained: 0 });
  const cursorA = a.retain(1);
  const cursorB = b.retain(2);
  expect(cursorA.queried).toEqual(cursorB.queried);
  expect(cursorA.execution).toBe(cursorB.execution);
  expect([cursorA.consumed, cursorB.consumed]).toEqual([1, 2]);
  const checked: string[] = [];
  await Promise.all([
    a.finish(async (_client, confirm) => {
      confirm!(a.bookTerms, books);
      checked.push('a');
    }),
    b.finish(async (_client, confirm) => {
      confirm!(b.bookTerms, books);
      checked.push('b');
    }),
  ]);
  expect(checked.sort()).toEqual(['a', 'b']);
  expect(f.adoptions()).toBe(1);
});

test('a repeated first-page window refusal skips parent and rank until the request or exact grant changes', async () => {
  const f = fixture();
  expect(await f.visit()).toBeUndefined();
  expect(await f.visit()).toBeUndefined();
  expect(f.calls).toEqual({ grant: 2, parent: 1, rank: 1, retained: 0 });
  expect(await f.visit({ plan: { ...f.plan, text: { kind: 'term', value: 'other book' } } })).toBeUndefined();
  f.rotate();
  expect(await f.visit()).toBeUndefined();
  expect(f.calls).toEqual({ grant: 4, parent: 3, rank: 3, retained: 0 });
  const execution = crypto.randomUUID();
  expect(
    await f.visit({
      resume: {
        queried: {
          consumer: f.consumer,
          snapshot: { kind: 'prepared', observation: `0:${execution}`, build: execution, generation: 1n },
        },
        execution,
        consumed: 1,
      },
    }),
  ).toBeUndefined();
  expect(f.calls).toEqual({ grant: 4, parent: 3, rank: 3, retained: 1 });
});

test('a new keyword alias sends a fresh request to the wide reader and restarts an existing rank cursor', async () => {
  const f = fixture();
  const resume = f.retainWindow();
  expect(await f.visit({ resume })).toBeDefined();
  f.addKeywordAlias();
  await expect(f.visit({ resume })).rejects.toMatchObject({ code: 'search_restart_required' });
  // A known second original settles the direct point. Only incomplete evidence warrants reopening.
  const before = f.stockOpenings.length;
  await expect(f.visit({ resume: f.stockContinuation() })).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(f.stockOpenings.slice(before)).toEqual(['stock_book_rank_opening_v2']);
  expect(await f.visit()).toBeUndefined();
  expect(f.calls.rank).toBe(0);
});

test('a keyword alias published after a retained Book rank opens prevents FINAL disclosure', async () => {
  const f = fixture();
  const resume = f.retainWindow();
  const unchanged = (await f.visit({ resume }))!;
  await unchanged.finish(async (_tx, confirm) => {
    confirm!(
      unchanged.bookTerms!,
      unchanged.hits.map(({ key }) => key.id),
    );
  });

  const changed = (await f.visit({ resume }))!;
  f.addKeywordAlias();
  await expect(
    changed.finish(async (_tx, confirm) => {
      confirm!(
        changed.bookTerms!,
        changed.hits.map(({ key }) => key.id),
      );
    }),
  ).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('a page-one borrower still needs current membership when the same retained rank can resume', async () => {
  const f = fixture();
  const resume = f.stockContinuation();
  const deadline = Date.now() + 5_000;
  const member = { id: crypto.randomUUID(), deadline };
  expect(await f.visit({ resume, deadline })).toBeDefined();
  await expect(
    f.visit({
      deadline,
      stockFirst: { rank: { queried: resume.queried, execution: resume.execution }, member, group: [member] },
    }),
  ).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(f.stockOpenings).toEqual([
    'stock_book_rank_opening_v2',
    'stock_book_rank_opening_v2',
    'search_discovery_book_rank_delta_v6',
  ]);
});

test('only an identical Book capture with both native shape values confirmed can skip decoding', async () => {
  const f = fixture();
  const resume = f.stockContinuation();
  f.setShapeMatch(false);
  expect(await f.visit({ resume })).toBeDefined();
  f.setShapeMatch(true);
  expect(await f.visit({ resume })).toBeDefined();
  expect(await f.visit({ resume })).toBeDefined();
  const plan = { ...f.plan, text: { kind: 'term' as const, value: 'another title' } };
  await f.visit({ resume, plan });
  expect(f.shapeReuse).toEqual([false, false, true, false]);
});

test.each([
  ['addKeywordAlias', 'book_rank_keyword_changed'],
  ['expireStockWindow', 'book_rank_window_unproved'],
  ['changeStockParent', 'book_rank_parent_unproved'],
] as const)('a stock Book FINAL after %s withholds disclosure and reports %s', async (change, reason) => {
  const f = fixture();
  const resume = f.stockContinuation();
  const refused: string[] = [];
  const observeRefusal = (refusal: string) => refused.push(refusal);
  const milestones: string[] = [];
  const observeRank = (stage: string) => milestones.push(stage);
  const stockUntil = Date.now() + 10_000;
  const opened = (await f.visit({ resume, observeRefusal, observeRank, stockUntil }))!;
  expect(f.snapshots).toEqual([]);
  const disclose: Parameters<typeof opened.finish>[0] = async (tx, confirm, _activation, keyword) => {
    expect(keyword?.keyword).toBe(SEARCH_GLOBAL_CONTEXT.id);
    if (!keyword || !('current' in keyword)) throw new Error('Missing current stock keyword proof');
    expect(keyword.current(tx)).toEqual(expect.any(String));
    expect(keyword.current({ query: tx.query })).toBeUndefined();
    confirm!(
      opened.bookTerms,
      opened.hits.map(({ key }) => key.id),
    );
  };
  await opened.finish(disclose);
  expect(milestones).toEqual(['opening_ready', 'disclosure_ready']);
  expect(refused).toEqual([]);
  expect(f.stockClosures).toEqual([2]);
  expect(f.stockOpenings).toEqual(['stock_book_rank_opening_v2']);
  expect(f.snapshots).toEqual(['BEGIN', 'COMMIT']);
  expect(f.custodyDeadlines).toEqual([stockUntil, stockUntil]);

  f.omitDirectOpeningScope();
  const pending = (await f.visit({ resume, observeRefusal, observeRank }))!;
  // The direct row did not settle identity. Reopen the parent, retained rank
  // and general identity proof together on a single repeatable-read snapshot.
  expect(f.stockOpenings.slice(1)).toEqual([
    'stock_book_rank_opening_v2',
    'stock_book_rank_opening_v2',
    'semantic_identity_subject_scope_point_v1',
  ]);
  expect(f.shapeReuse).toEqual([false, true, true]);
  expect(f.snapshots).toEqual(['BEGIN', 'COMMIT', 'BEGIN', 'COMMIT']);
  f[change]();
  await expect(pending.finish(unused)).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(refused).toEqual([reason]);
  expect(milestones.slice(2)).toEqual(['opening_ready', reason.replace('book_rank_', 'disclosure_')]);
  expect(f.stockClosures).toEqual([2, 2]);
  expect(f.activeCheckouts()).toBe(0);
});

test.each([
  ['a replaced reader', new BookRankReaderChangedError()],
  ['a closed grant', new BookRankGrantChangedError()],
])('%s skips fresh ranks for different queries until its exact allocation or grant changes', async (_name, refusal) => {
  const f = fixture();
  f.refuse(refusal);
  const anotherTitle = { ...f.plan, text: { kind: 'term' as const, value: 'other book' } };
  expect(await f.visit()).toBeUndefined();
  expect(await f.visit({ plan: anotherTitle })).toBeUndefined();
  expect(f.calls).toEqual({ grant: 2, parent: 1, rank: 1, retained: 0 });

  const execution = crypto.randomUUID();
  expect(
    await f.visit({
      resume: {
        queried: {
          consumer: f.consumer,
          snapshot: { kind: 'prepared', observation: `0:${execution}`, build: execution, generation: 1n },
        },
        execution,
        consumed: 1,
      },
    }),
  ).toBeUndefined();
  expect(f.calls.retained).toBe(1);
  expect(await f.visit({ target: { ...f.target, incarnation: crypto.randomUUID() } })).toBeUndefined();
  f.rotate();
  expect(await f.visit({ plan: anotherTitle })).toBeUndefined();
  expect(f.calls).toEqual({ grant: 4, parent: 3, rank: 3, retained: 1 });
});

test('the allocation hint skips only new openings and cannot grant authority', async () => {
  const f = fixture();
  expect(await f.visit({ rankGrantHint: null })).toBeUndefined();
  expect(await f.visit({ rankGrantHint: { ...f.hint(), expires: Date.now() } })).toBeUndefined();
  expect(f.checkouts()).toBe(0);
  const oldHint = f.hint();
  f.close();
  expect(await f.visit({ rankGrantHint: oldHint })).toBeUndefined();
  expect(f.calls).toEqual({ grant: 1, parent: 0, rank: 0, retained: 0 });
  const execution = crypto.randomUUID();
  expect(
    await f.visit({
      rankGrantHint: null,
      resume: {
        queried: {
          consumer: f.consumer,
          snapshot: { kind: 'prepared', observation: `0:${execution}`, build: execution, generation: 1n },
        },
        execution,
        consumed: 1,
      },
    }),
  ).toBeUndefined();
  expect(f.calls).toEqual({ grant: 1, parent: 0, rank: 0, retained: 1 });
  expect(f.checkouts()).toBe(2);
});

test('an authenticated reader refusal skips repeat native proofs for the exact hinted grant', async () => {
  const f = fixture();
  f.refuse(new BookRankReaderChangedError());
  const firstGrant = f.hint();
  expect(await f.visit({ rankGrantHint: firstGrant })).toBeUndefined();
  expect(
    await f.visit({ rankGrantHint: firstGrant, plan: { ...f.plan, text: { kind: 'term', value: 'other book' } } }),
  ).toBeUndefined();
  expect(f.checkouts()).toBe(1);
  expect(f.calls).toEqual({ grant: 1, parent: 1, rank: 1, retained: 0 });
  f.rotate();
  expect(await f.visit({ rankGrantHint: f.hint() })).toBeUndefined();
  expect(f.checkouts()).toBe(2);
  expect(f.calls).toEqual({ grant: 2, parent: 2, rank: 2, retained: 0 });
});

test('capacity and unverified native responses never seed a reusable Book refusal', async () => {
  const f = fixture();
  f.refuse(new BookRankCapacityError());
  expect(await f.visit()).toBeUndefined();
  expect(await f.visit()).toBeUndefined();
  expect(f.calls.rank).toBe(2);
  const failure = new Error('Native response was not authenticated');
  f.refuse(failure);
  await expect(f.visit()).rejects.toBe(failure);
  await expect(f.visit()).rejects.toBe(failure);
  expect(f.calls).toEqual({ grant: 4, parent: 4, rank: 4, retained: 0 });
});

test('a parked signed refusal cannot start the independent PIT after the original request aborts', async () => {
  const f = fixture();
  const admission = new Admission({ permits: 1, reserved: 1, queue: 1 });
  const controller = new AbortController();
  const context = { deadline: Date.now() + 5_000, signal: controller.signal };
  const started = Promise.withResolvers<void>();
  const settle = Promise.withResolvers<void>();
  const occupied = Promise.withResolvers<void>();
  const blocker = Promise.withResolvers<void>();
  const abort = new Error('original request aborted');
  f.refuse(new BookRankCapacityError());
  f.onDispatch(async () => {
    expect(f.activeCheckouts()).toBe(0);
    expect(admission.running.normal).toBe(0);
    started.resolve();
    await settle.promise;
  });
  const visit = admission.run('normal', context, (waitForRank) =>
    f.visit({ deadline: context.deadline, signal: context.signal, waitForRank }),
  );
  void visit.catch(() => {});
  await started.promise;
  const other = admission.run('normal', { deadline: context.deadline }, async () => {
    occupied.resolve();
    await blocker.promise;
  });
  await occupied.promise;
  await expect(admission.run('normal', { deadline: context.deadline }, async () => {})).rejects.toMatchObject({
    code: 'overloaded',
  });
  controller.abort(abort);
  settle.resolve();
  await expect(visit).rejects.toBe(abort);
  expect(f.calls).toEqual({ grant: 1, parent: 1, rank: 1, retained: 0 });
  blocker.resolve();
  await other;
  expect(admission.running.normal).toBe(0);
});

test('an authenticated signed refusal can fall back only after the reserved return enters the normal lane', async () => {
  const f = fixture();
  const admission = new Admission({ permits: 1, reserved: 1, queue: 1 });
  const context = { deadline: Date.now() + 5_000 };
  const started = Promise.withResolvers<void>();
  const settle = Promise.withResolvers<void>();
  const blocker = Promise.withResolvers<void>();
  const occupied = Promise.withResolvers<void>();
  let fellBack = false;
  f.refuse(new BookRankCapacityError());
  f.onDispatch(async () => {
    started.resolve();
    await settle.promise;
  });
  const visit = admission.run('normal', context, async (waitForRank) => {
    expect(await f.visit({ deadline: context.deadline, waitForRank })).toBeUndefined();
    expect(admission.running.normal).toBe(1);
    fellBack = true;
  });
  await started.promise;
  const other = admission.run('normal', context, async () => {
    occupied.resolve();
    await blocker.promise;
  });
  await occupied.promise;
  settle.resolve();
  await Bun.sleep(0);
  expect(fellBack).toBe(false);
  blocker.resolve();
  await Promise.all([visit, other]);
  expect(fellBack).toBe(true);
  expect(f.calls.rank).toBe(1);
  expect(admission.running.normal).toBe(0);
});
