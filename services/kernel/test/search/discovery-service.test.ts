import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Access } from '../../src/request/access.ts';
import type { PublicFilterSource } from '../../src/semantic/public-filter-source-contract.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { createDiscoverySearch, createRetainedDiscoverySearch } from '../../src/search/discovery-service.ts';
import type { DiscoveryKey, DiscoveryReadContext } from '../../src/search/discovery.ts';
import type {
  PublicDiscoveryConsumerOperations,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import { installPublicFilterCoveragePage } from '../../src/search/public-filter-coverage-page.ts';
import { admitDiscoveryPage, discoveryHttpPage } from '../../src/search/discovery-http.ts';
import type { MixedDiscoveryRequest } from '../../src/search/discovery-request.ts';
import type { SubjectSource } from '../../src/search/source.ts';

// Lifecycle regressions, authored without running the deferred native campaign. The
// installed opener is an explicit unit double; it is not Source population evidence.
const id = '018f0000-0000-7000-8000-00a000000001';
const key: DiscoveryKey = { owner: 'accounts', kind: 'account', route: 160, id };
const missing = '018f0000-0000-7000-8000-00a000000002';
const unused = async (): Promise<never> => {
  throw new Error('Unexpected producer operation');
};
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

function fixture(
  withCandidate = false,
  bookPit = false,
  readBooks: SubjectSource['read'] = unused,
  assetPit?: 'owned' | 'foreign' | 'refused',
) {
  const calls: string[] = [];
  const finalDispositions: ('close-exhausted' | 'keep-cursor' | undefined)[] = [];
  const readActors: Array<DiscoveryReadContext['actor']> = [];
  const consumer = {
    physicalTarget: 'discovery-unit',
    incarnation: 'incarnation',
    consumerGeneration: '1',
    projectionGeneration: '1',
    meaningDigest: 'meaning',
    readDefinition: 'definition',
    catalogue: null,
  };
  const queried = {
    consumer,
    snapshot:
      bookPit || assetPit
        ? { kind: 'pit' as const, observation: 'observation', pit: assetPit ? 'asset-pit' : 'book-pit' }
        : { kind: 'prepared' as const, observation: 'observation', build: 'build', generation: 1n },
  };
  const operations: PublicDiscoveryConsumerOperations = {
    capture: unused,
    captureDiscovery: unused,
    query: unused,
    queryDiscovery: unused,
    repairStep: unused,
    readStatus: unused,
    close: unused,
    async closeObservation() {
      calls.push('close-observation');
    },
  };
  let refuseFinal = false;
  let refuseOwner = false;
  let holdOwner: Promise<void> | undefined;
  let mayContinue = false;
  let refuseContinuation = false;
  installPublicFilterCoveragePage(operations, () => {
    calls.push('open');
    let disposed = false;
    return {
      async capture() {
        calls.push('capture');
        return { status: 'captured', queried, repair: { consumer, job: 'job' }, cost };
      },
      query: unused,
      async queryDiscovery(_queried, refill) {
        calls.push('query');
        if (refill && refuseContinuation) return { status: 'unavailable', reason: 'observation_lost', cost };
        return {
          status: 'queried',
          queried,
          execution: 'execution',
          start: { observation: 'start' },
          result: {
            hits: withCandidate
              ? [
                  {
                    key,
                    index: 'unit',
                    sourcePosition: '7',
                    revision: '3',
                    matched: [],
                    sort: [id, key.kind, 'accounts:' + id],
                  },
                ]
              : [],
          },
          window: { positions: withCandidate ? [0] : [], examined: withCandidate ? 1 : 0, exhausted: !mayContinue },
          cost,
        };
      },
      async consume() {
        calls.push('consume');
      },
      async finish(_check, bookDisposition) {
        finalDispositions.push(bookDisposition);
        calls.push('final');
        if (refuseFinal) throw new Error('Changed original cut');
      },
      ...(assetPit && { ownsAssetPit: (q: PublicFilterQueriedObservation) => assetPit !== 'foreign' && q === queried }),
      ...((bookPit || assetPit) && {
        async closeExhausted() {
          calls.push('close-exhausted');
          disposed = true;
          if (assetPit === 'refused') throw new Error('Unconfirmed physical close');
        },
      }),
      async dispose() {
        if (!disposed) {
          calls.push('dispose');
          disposed = true;
        }
      },
      mayCloseObservationOnFailure: () => !refuseContinuation,
      failure() {
        return { status: 'unavailable', reason: 'observation_lost', cost };
      },
    };
  });
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: { read: readBooks, count: unused },
      hydrate: unused,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: {
        count: unused,
        page: unused,
        async read(partition) {
          calls.push('owner-start');
          await holdOwner;
          if (refuseOwner) throw new Error('Owner unavailable');
          calls.push('owner-end');
          return {
            partition,
            position: 7n,
            accounts: [{ id, accountKind: 'actor', handle: null, displayName: 'Reader', revision: 3n }],
          };
        },
      },
      async hydrate(ids, readContext) {
        calls.push('hydrate');
        readActors.push(readContext.actor);
        if (readContext.textQuery !== undefined)
          calls.push(readContext.currentTextMatches ? 'text-check-bound' : 'text-check-missing');
        return new Map(
          ids
            .filter((value) => value === id)
            .map((id) => [
              id,
              {
                id,
                accountKind: 'actor' as const,
                handle: null,
                displayName: 'Reader',
                automated: false,
                operatorId: null,
                avatar: null,
                verifiedAgent: null,
              },
            ]),
        );
      },
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  // These dependencies are unreachable in the empty native-window/unit owner path.
  // Any future accidental use must fail, rather than granting permissive authority.
  const source = new Proxy({} as PublicFilterSource, {
    get() {
      throw new Error('Unexpected Source read');
    },
  });
  const access = new Proxy({} as Access, {
    get() {
      throw new Error('Unexpected Access read');
    },
  });
  const context: DiscoveryReadContext = { access, actor: { kind: 'anonymous' }, deadline: Date.now() + 30_000 };
  const config = {
    consumer: operations,
    source,
    keys: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(7)]]) },
    resolve: async () => ({ registry, release: bundledRelease, digest: 'release' }),
    now: Date.now,
    asOf: async () => {
      calls.push('as-of');
      return '2026-11-02T00:00:00.000Z';
    },
  };
  const request: MixedDiscoveryRequest = bookPit
    ? {
        representation: 'discovery-v1',
        text: 'book',
        filter: {
          and: [
            { type: { in: ['schema:Book'] } },
            { statement: { property: 'schema:keywords', in: [id] } },
            { statement: { property: 'schema:wordCount', range: { gte: 100, unit: '1' } } },
          ],
        },
        limit: 1,
      }
    : { representation: 'discovery-v1', sort: 'id', limit: 1 };
  return {
    calls,
    finalDispositions,
    consumer,
    readActors,
    context,
    config,
    request,
    refuseFinal() {
      refuseFinal = true;
    },
    refuseOwner() {
      refuseOwner = true;
    },
    keepContinuation() {
      mayContinue = true;
    },
    refuseUnclaimedContinuation() {
      refuseContinuation = true;
    },
    holdOwner(value: Promise<void>) {
      holdOwner = value;
    },
  };
}

test('retained Search passes the immutable authenticated actor through both owner stages', async () => {
  const f = fixture(true);
  const actor = Object.freeze({
    kind: 'account' as const,
    accountId: id,
    clientId: 'home',
    authnEpoch: 0,
    requestedBy: null,
    scopes: Object.freeze(['subject:search']),
  });
  const read = await createRetainedDiscoverySearch(f.config)(`account:${id}`, f.request, { ...f.context, actor });
  try {
    await read.search();
    await read.currentSelectedCandidates([key]);
    expect(f.readActors).toHaveLength(2);
    expect(f.readActors.every((observed) => observed === actor)).toBe(true);
    await read.finish();
  } finally {
    await read.close();
  }
});

test('retained projection and positional primary batch precede the same native final and close', async () => {
  const f = fixture();
  const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, f.context);
  expect(f.calls).toEqual(['open', 'capture', 'query', 'consume', 'as-of']);
  const page = await read.search();
  expect(page.hits).toEqual([]);
  page.kinds.values.length = 0;
  await expect(read.search()).rejects.toThrow('one search');
  expect(await read.currentPrimaryCandidates([key, { ...key, id: missing }, key])).toEqual([true, false, true]);
  expect(f.calls.filter((value) => value === 'owner-start' || value === 'hydrate')).toEqual([
    'owner-start',
    'hydrate',
    'owner-start',
  ]);
  await read.finish();
  await read.close();
  expect(f.calls.slice(-3)).toEqual(['final', 'dispose', 'close-observation']);
  await expect(read.search()).rejects.toThrow('no longer open');
  expect(() => read.currentPrimaryCandidates([])).toThrow('no longer open');
});

test('finish waits for the in-flight original primary batch and forbids another batch', async () => {
  const f = fixture();
  let release!: () => void;
  f.holdOwner(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, f.context);
  const batch = read.currentPrimaryCandidates([key]);
  const final = read.finish();
  expect(() => read.currentPrimaryCandidates([])).toThrow('no longer open');
  expect(f.calls).not.toContain('final');
  release();
  expect(await batch).toEqual([true]);
  await final;
  await read.close();
  expect(f.calls.indexOf('final')).toBeGreaterThan(f.calls.indexOf('hydrate'));
});

test('retained Home rechecks only its original selected keys before the same final', async () => {
  const f = fixture(true);
  const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, f.context);
  try {
    expect((await read.search()).hits.map((hit) => hit.key)).toEqual([key]);
    const [original, foreign, repeated] = await read.currentSelectedCandidates([key, { ...key, id: missing }, key]);
    expect(original?.key).toEqual(key);
    expect(foreign).toBeUndefined();
    expect(repeated).toEqual(original);
    expect(f.calls.filter((call) => call === 'query')).toHaveLength(1);
    expect(f.calls).not.toContain('final');
    f.refuseFinal();
    await expect(read.finish()).rejects.toThrow();
  } finally {
    await read.close();
  }
  expect(f.calls.slice(-3)).toEqual(['final', 'dispose', 'close-observation']);
});

test('abandonment disposes without a final or publication and close is idempotent', async () => {
  const f = fixture();
  const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, f.context);
  await read.close();
  await read.close();
  expect(f.calls).not.toContain('final');
  expect(f.calls.filter((value) => value === 'dispose')).toHaveLength(1);
  expect(f.calls.filter((value) => value === 'close-observation')).toHaveLength(1);
  expect(() => read.finish()).toThrow('no longer open');
});

test('terminal refusal and dependent-owner refusal both dispose the original', async () => {
  for (const failure of ['terminal', 'owner'] as const) {
    const f = fixture();
    const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, f.context);
    if (failure === 'terminal') f.refuseFinal();
    else {
      f.refuseOwner();
      await expect(read.currentPrimaryCandidates([key])).rejects.toThrow('Owner unavailable');
    }
    await expect(read.finish()).rejects.toThrow();
    await read.close();
    expect(f.calls.slice(-2)).toEqual(['dispose', 'close-observation']);
    expect(f.calls.filter((value) => value === 'final')).toHaveLength(failure === 'terminal' ? 1 : 0);
  }
});

test('completed public search composes the retained native operation', async () => {
  const f = fixture();
  expect((await createDiscoverySearch(f.config)('anonymous', f.request, f.context)).next).toBeNull();
  expect(f.calls).toEqual(['open', 'capture', 'query', 'consume', 'as-of', 'final', 'dispose', 'close-observation']);
  expect(f.finalDispositions).toEqual([undefined]);
});

test('an exhausted asset PIT needs both a successful FINAL and the original page use', async () => {
  const px = 'https://rezics.com/vocab/pixel';
  const exact = (property: string, value: string, unit = '1') =>
    ({ statement: { property, range: { type: 'quantity', unit, gte: value, lte: value } } }) as const;
  const sheet: MixedDiscoveryRequest = {
    representation: 'discovery-v1',
    sort: 'name',
    filter: {
      and: [
        { type: { in: ['rezics:CreativeAsset', 'rezics:AssetVersion'] } },
        { statement: { property: 'rezics:assetKind', in: ['sprite'] } },
        exact('rezics:pixelWidth', '192', px),
        exact('rezics:pixelHeight', '96', px),
        exact('rezics:spriteColumns', '4'),
        exact('rezics:spriteRows', '2'),
      ],
    },
    limit: 10,
  };
  for (const path of ['owned', 'foreign', 'final', 'refused'] as const) {
    const f = fixture(false, false, unused, path === 'final' ? 'owned' : path);
    if (path === 'final') f.refuseFinal();
    const result = createDiscoverySearch(f.config)('anonymous', sheet, f.context);
    if (path === 'final' || path === 'refused') await expect(result).rejects.toMatchObject({ code: 'index_not_ready' });
    else expect((await result).next).toBeNull();
    expect(f.calls.slice(f.calls.indexOf('final'))).toEqual(
      path === 'foreign' || path === 'final' ? ['final', 'dispose', 'close-observation'] : ['final', 'close-exhausted'],
    );
    expect(f.finalDispositions).toEqual([undefined]);
  }
});

test('an outgoing cursor retains the asset PIT even if the page offers a combined close', async () => {
  // Use the unit owner to produce a real signed continuation. The page double supplies the capability.
  const f = fixture(true, false, unused, 'owned');
  f.keepContinuation();
  const page = await createDiscoverySearch(f.config)('anonymous', f.request, f.context);
  expect(page.next).toBeString();
  expect(f.calls.slice(f.calls.indexOf('final'))).toEqual(['final', 'dispose']);
});

test('an exhausted Book releases its page reference while it closes the exact PIT', async () => {
  const f = fixture(false, true);
  expect((await createDiscoverySearch(f.config)('anonymous', f.request, f.context)).next).toBeNull();
  expect(f.calls).toEqual(['open', 'capture', 'query', 'as-of', 'consume', 'final', 'close-exhausted']);
  expect(f.finalDispositions).toEqual(['close-exhausted']);
});

test('an early Book freshness failure withholds the page and drains the original observation', async () => {
  const f = fixture(false, true);
  const search = createDiscoverySearch({
    ...f.config,
    async asOf() {
      f.calls.push('as-of');
      throw new Error('Freshness observation unavailable');
    },
  });
  await expect(search('anonymous', f.request, f.context)).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(f.calls).toEqual(['open', 'capture', 'query', 'as-of', 'consume', 'dispose', 'close-observation']);
  expect(f.finalDispositions).toEqual([]);
});

test.each(['current', 'unavailable', 'replaced'] as const)(
  'a ranked Book starts the pinned freshness read before owner selection when it is %s',
  async (outcome) => {
    const ownerStarted = Promise.withResolvers<void>();
    const releaseOwner = Promise.withResolvers<void>();
    const observation = Promise.withResolvers<string>();
    const f = fixture(false, true, async (partition) => {
      f.calls.push('book-owner-start');
      ownerStarted.resolve();
      await releaseOwner.promise;
      f.calls.push('book-owner-end');
      return { partition, position: 7n, subjects: [] };
    });
    const { physicalTarget, incarnation } = f.consumer;
    let replaceIncarnation = () => {};
    const search = createDiscoverySearch({
      ...f.config,
      currentTextMatches: async () => true,
      async readBookRankWindow() {
        f.calls.push('book-ranked');
        const window = {
          hits: [
            {
              key: { ...key, owner: 'semantic' as const, kind: 'schema:Book' },
              index: physicalTarget,
              sourcePosition: '7',
              revision: '3',
              matched: [],
              sort: [],
            },
          ],
          bookTerms: new Map(),
          consumer: f.consumer,
          physicalTarget,
          incarnation,
          retain() {
            throw new Error('Unexpected continuation for an exhausted window');
          },
          async finishBook() {
            f.calls.push('book-final');
          },
        };
        replaceIncarnation = () => {
          window.incarnation = 'replacement';
        };
        return window;
      },
      async terminalAsOf(target) {
        expect(target).toMatchObject({ physicalTarget, incarnation });
        f.calls.push('as-of');
        return observation.promise;
      },
    });
    const pending = search('anonymous', f.request, f.context);
    try {
      await Promise.race([ownerStarted.promise, pending]);
      expect(f.calls.slice(0, 4)).toEqual(['open', 'book-ranked', 'as-of', 'book-owner-start']);
      releaseOwner.resolve();
      if (outcome === 'replaced') replaceIncarnation();
      if (outcome === 'unavailable') {
        observation.reject(new Error('Freshness observation unavailable'));
        await expect(pending).rejects.toMatchObject({ code: 'index_not_ready' });
        expect(f.calls).not.toContain('book-final');
      } else if (outcome === 'current') {
        observation.resolve('2026-11-02T00:00:00.000Z');
        expect((await pending).as_of).toBe('2026-11-02T00:00:00.000Z');
        expect(f.calls.indexOf('book-final')).toBeGreaterThan(f.calls.indexOf('book-owner-end'));
      } else {
        observation.resolve('2026-11-02T00:00:00.000Z');
        await expect(pending).rejects.toMatchObject({ code: 'search_restart_required' });
        expect(f.calls).not.toContain('book-final');
      }
      expect(f.calls.filter((call) => call === 'as-of')).toHaveLength(1);
      expect(f.calls.at(-1)).toBe('dispose');
    } finally {
      releaseOwner.resolve();
      observation.resolve('2026-11-02T00:00:00.000Z');
      await Promise.allSettled([pending]);
    }
  },
);

test('rank transport can release the normal lane only after outside-view owner reads finish', async () => {
  const f = fixture(false, true);
  const owner = Promise.withResolvers<void>();
  const reachedRank = Promise.withResolvers<void>();
  const search = createDiscoverySearch({
    ...f.config,
    async resolve() {
      const scope = await f.config.resolve();
      return {
        ...scope,
        async observeOmittedKinds() {
          await owner.promise;
          return [];
        },
      };
    },
    async terminalAsOf() {
      throw new Error('This test uses the ordinary PIT result');
    },
    async readBookRankWindow(_plan, resume, ownerReadsFinished) {
      expect(resume).toBeUndefined();
      expect(ownerReadsFinished?.()).toBe(false);
      reachedRank.resolve();
      await owner.promise;
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(ownerReadsFinished?.()).toBe(true);
      return undefined;
    },
  });
  const pending = search('anonymous', f.request, f.context);
  try {
    await Promise.race([reachedRank.promise, pending]);
    expect(f.calls).toEqual(['open']);
    owner.resolve();
    expect((await pending).next).toBeNull();
    expect(f.calls).toContain('close-exhausted');
  } finally {
    owner.resolve();
    await Promise.allSettled([pending]);
  }
});

test('a refused Book FINAL uses ordinary failed-page cleanup', async () => {
  const f = fixture(false, true);
  f.refuseFinal();
  await expect(createDiscoverySearch(f.config)('anonymous', f.request, f.context)).rejects.toMatchObject({
    code: 'index_not_ready',
  });
  expect(f.calls.slice(-3)).toEqual(['final', 'dispose', 'close-observation']);
});

test('an unclaimed signed cursor disposes its request without closing the shared observation', async () => {
  const f = fixture(true);
  f.keepContinuation();
  const search = createDiscoverySearch(f.config);
  const first = await search('anonymous', f.request, f.context);
  expect(first.next).toBeString();
  f.refuseUnclaimedContinuation();
  const before = f.calls.length;
  await expect(search('anonymous', { ...f.request, cursor: first.next! }, f.context)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
  expect(f.calls.slice(before)).toEqual(['open', 'query', 'dispose']);
});

test('invalid full keys fail before owner I/O and late operations cannot reuse a retained page', async () => {
  const f = fixture();
  const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, f.context);
  await expect(read.currentPrimaryCandidates([{ ...key, route: 161 }])).rejects.toThrow();
  expect(f.calls).not.toContain('owner-start');
  await expect(read.finish()).rejects.toThrow();
  await read.close();
});

test('projection failure closes the original before open rejects', async () => {
  const f = fixture();
  const config = {
    ...f.config,
    asOf: async () => {
      throw new Error('Metadata unavailable');
    },
  };
  await expect(createRetainedDiscoverySearch(config)('anonymous', f.request, f.context)).rejects.toMatchObject({
    code: 'index_not_ready',
  });
  expect(f.calls.slice(-2)).toEqual(['dispose', 'close-observation']);
  expect(f.calls).not.toContain('final');
});

test('expired retained execution cannot dispatch an owner batch or publish', async () => {
  const f = fixture();
  const context = { ...f.context, deadline: Date.now() - 1 };
  const read = await createRetainedDiscoverySearch(f.config)('anonymous', f.request, context);
  expect(() => read.currentPrimaryCandidates([key])).toThrow();
  await expect(read.search()).rejects.toMatchObject({ code: 'index_not_ready' });
  await read.close();
  expect(f.calls).not.toContain('owner-start');
  expect(f.calls).not.toContain('final');
  expect(f.calls.slice(-2)).toEqual(['dispose', 'close-observation']);
});

test('malformed metadata on an empty final page refuses publication before cursor signing', async () => {
  const f = fixture();
  const keys = new Proxy(f.config.keys, {
    get(target, property, receiver) {
      f.calls.push('sign');
      return Reflect.get(target, property, receiver);
    },
  });
  await expect(
    createDiscoverySearch({ ...f.config, keys, asOf: async () => 'invalid-date' })('anonymous', f.request, f.context),
  ).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(f.calls).not.toContain('sign');
  expect(f.calls).not.toContain('final');
  expect(f.calls.slice(-2)).toEqual(['dispose', 'close-observation']);
});

test('a current native result crosses the same closed transport admission before and after final', async () => {
  const f = fixture(true);
  const page = await createDiscoverySearch(f.config)('anonymous', f.request, f.context);
  expect(page.hits).toHaveLength(1);
  expect(discoveryHttpPage(page).hits[0]!.summary.value.id).toBe(id);
  for (const invalid of [
    { ...page, hits: Array(101).fill(page.hits[0]) },
    { ...page, hits: [page.hits[0], page.hits[0]] },
    { ...page, hits: [{ ...page.hits[0], key: { ...key, route: 161 } }] },
    {
      ...page,
      kinds: { ...page.kinds, values: [{ ...page.kinds.values[0], count: { kind: 'other', value: 1, exact: false } }] },
    },
    { ...page, next: '' },
    { ...page, unexpected: 'private' },
  ])
    expect(() => admitDiscoveryPage(invalid)).toThrow('incomplete or malformed');
  expect(f.calls.indexOf('final')).toBeGreaterThan(f.calls.indexOf('hydrate'));
});

test('mixed Discovery carries its generation-bound current text checker into current owner reads', async () => {
  const f = fixture(true);
  const config = {
    ...f.config,
    currentTextMatches: async () => true,
  };

  const page = await createDiscoverySearch(config)('anonymous', { ...f.request, text: 'reader' }, f.context);

  expect(page.hits).toHaveLength(1);
  expect(f.calls).toContain('text-check-bound');
  expect(f.calls).not.toContain('text-check-missing');
});

for (const recent of [true, false])
  test(
    recent
      ? 'recent Home objects pass ordinary owner disclosure and consume only the bounded Discovery window'
      : 'a Subject-only Home advances past stale non-Subject candidates without sending them to Content',
    async () => {
      const f = fixture(true);
      f.keepContinuation();
      const read = await createRetainedDiscoverySearch(f.config)(`account:${id}`, f.request, {
        ...f.context,
        actor: {
          kind: 'account',
          accountId: id,
          clientId: 'home',
          authnEpoch: 0,
          requestedBy: null,
          scopes: ['subject:search'],
        },
        feedWindow: { candidateLimit: 3, ...(recent && { recentObjects: new Set(['accounts:' + id]) }) },
        ...(!recent && { feedIntroductions: { scope: 'subjects' as const, select: unused } }),
      });
      try {
        const page = await read.search();
        expect(page.hits).toEqual([]);
        expect(page.next).toBeTruthy();
        expect(f.calls.filter((call) => call === 'query')).toHaveLength(3);
        expect(f.calls).toContain('hydrate');
        await read.finish();
      } finally {
        await read.close();
      }
      expect(f.calls.slice(-3)).toEqual(['final', 'dispose', 'close-observation']);
    },
  );
