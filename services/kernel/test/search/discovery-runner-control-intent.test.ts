import { expect, mock, spyOn, test } from 'bun:test';
import * as accountDiscovery from '../../src/search/account-discovery.ts';
import * as generations from '../../src/search/generations.ts';
import * as indexer from '../../src/search/indexer.ts';
import * as reviewDiscovery from '../../src/search/review-discovery-receiving.ts';
import { CALENDAR_INDEX_FORMAT } from '../../src/search/release-search-calendar.ts';
import { initialClaimDrain } from '../../src/search/initial-discovery-population.ts';

const INTERVAL = 60_000;
const generation = {
  prefix: 'intent-',
  generation: 1,
  uuid: '00000000-0000-4000-8000-000000000001',
  incarnation: '1',
  state: 'active',
  kinds: [] as string[],
};
const secondGeneration = { ...generation, generation: 2, uuid: 'g2', incarnation: '2' };
type RelayOptions = NonNullable<Parameters<typeof import('../../src/events/relays.ts').startRelays>[2]>;
type RelayControl = {
  paused: boolean;
  stopped: boolean;
  hold: boolean;
  concurrency: number | undefined;
  options: RelayOptions;
  consumers: string[];
  reached: PromiseWithResolvers<void>;
  release: PromiseWithResolvers<void>;
};
const created: RelayControl[] = [];
let availableGenerations = [generation];
let failProjectionGeneration: number | undefined;
let holdMaintenance = false;
let maintenanceReached = Promise.withResolvers<void>();
let maintenanceRelease = Promise.withResolvers<void>();

mock.module('../../src/search/account-discovery.ts', () => ({
  ...accountDiscovery,
  nativeDiscoveryRegistry: async () => {
    if (holdMaintenance) {
      holdMaintenance = false;
      maintenanceReached.resolve();
      await maintenanceRelease.promise;
    }
    return { ownerAdapters: { review: { readiness: 'ready' } } };
  },
  createDiscoveryProjection: ({ target }: { target: { generation: number } }) => {
    if (failProjectionGeneration === target.generation) throw new Error('Controlled projection failure');
    return {};
  },
  registerRetiredErasure: async () => {},
  copyLocator: () => ({}),
}));
mock.module('../../src/search/generations.ts', () => ({
  ...generations,
  discoveryConsumer: (prefix: string, n: number) => `search_${prefix.replaceAll('-', '_')}discovery_g${n}`,
  advanceDiscovery: async () => {},
  discoveryGenerations: async () => availableGenerations,
}));
mock.module('../../src/search/indexer.ts', () => ({
  ...indexer,
  createDiscoveryIndexer: (_pool: unknown, _projection: unknown, consumer: string) => ({
    consumer,
    run: async () => ({ status: 'busy' }),
  }),
  createSubjectIndexer: () => ({ consumer: 'search_intent_subjects_g1', run: async () => ({ status: 'busy' }) }),
}));
mock.module('../../src/search/review-discovery-receiving.ts', () => ({
  ...reviewDiscovery,
  createReviewDiscoveryReceiving: ({ source }: { source: { next(): Promise<void> } }) => source,
}));
mock.module('../../src/events/relays.ts', () => ({
  relayConcurrencyForPool: (pool: { options?: { max?: number } }) =>
    Math.min(4, Math.max(1, (pool.options?.max ?? 10) - 1)),
  startRelays(_pool: unknown, relays: { consumer: string }[], options: RelayOptions = {}) {
    const relay: RelayControl = {
      paused: options.paused ?? false,
      stopped: false,
      hold: false,
      concurrency: options.concurrency,
      options,
      consumers: relays.map(({ consumer }) => consumer),
      reached: Promise.withResolvers(),
      release: Promise.withResolvers(),
    };
    created.push(relay);
    return {
      async pause() {
        relay.paused = true;
        relay.reached.resolve();
        if (relay.hold) await relay.release.promise;
      },
      resume() {
        if (!relay.stopped && relay.paused) relay.paused = false;
      },
      async stop() {
        relay.stopped = true;
        relay.paused = true;
        relay.release.resolve();
      },
    };
  },
}));

const { startDiscoveryIndexing } = await import('../../src/search/runner.ts');
type RunnerOptions = Parameters<typeof startDiscoveryIndexing>[0];
const search = {
  async request(method: string, path: string) {
    const [, name, suffix] = /^\/([^/]+)(\/_settings\/index\.refresh_interval)?$/.exec(path) ?? [];
    if (method !== 'GET' || !name) throw new Error(`Unexpected Search request ${method} ${path}`);
    const target = availableGenerations.find(({ prefix, generation }) => name === `${prefix}discovery-g${generation}`);
    if (!target) throw new Error(`Unexpected Search request ${path}`);
    return {
      status: 200,
      body: {
        [name]: {
          settings: { index: suffix ? { refresh_interval: '100ms' } : { uuid: target.uuid } },
          mappings: { _meta: { incarnation: target.incarnation, calendar_range_format: CALENDAR_INDEX_FORMAT } },
        },
      },
    };
  },
} as RunnerOptions['search'];

function runner(
  poolMax: number,
  concurrency?: number,
  publicPreparation?: RunnerOptions['publicPreparation'],
  nextReview?: () => Promise<void>,
) {
  return startDiscoveryIndexing({
    pool: {
      options: { max: poolMax },
      ...(nextReview && {
        connect: async () => ({ query: async () => ({ rows: [{}], rowCount: 1 }), release() {} }),
      }),
    } as never,
    search,
    source: {} as never,
    listing: {} as never,
    prefix: 'intent-',
    routeKey: new Uint8Array(32),
    intervalMs: INTERVAL,
    ...(concurrency === undefined ? {} : { concurrency }),
    ...(publicPreparation === undefined ? {} : { publicPreparation }),
    ...(nextReview && {
      reviewSource: { next: nextReview } as unknown as NonNullable<RunnerOptions['reviewSource']>,
    }),
  });
}

async function bounded<T>(promise: Promise<T>, name: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Fixture did not finish: ${name}`)), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test('resume during an unresolved discovery pause wins after drains settle; stop stays terminal', async () => {
  const scheduled = new Set<ReturnType<typeof setTimeout>>();
  const originalSet = globalThis.setTimeout;
  const originalClear = globalThis.clearTimeout;
  globalThis.setTimeout = new Proxy(originalSet, {
    apply(target, receiver, args: unknown[]) {
      const delay = args[1];
      if (delay !== 0 && delay !== INTERVAL)
        return Reflect.apply(target, receiver, args) as ReturnType<typeof setTimeout>;
      const callback = args[0] as (...cb: unknown[]) => unknown;
      let timer: ReturnType<typeof setTimeout>;
      timer = Reflect.apply(target, receiver, [
        (...cb: unknown[]) => {
          scheduled.delete(timer);
          return callback(...cb);
        },
        delay,
        ...args.slice(2),
      ]) as ReturnType<typeof setTimeout>;
      scheduled.add(timer);
      return timer;
    },
  });
  globalThis.clearTimeout = new Proxy(originalClear, {
    apply(target, receiver, args: unknown[]) {
      scheduled.delete(args[0] as ReturnType<typeof setTimeout>);
      return Reflect.apply(target, receiver, args);
    },
  });
  holdMaintenance = true;
  const runner = startDiscoveryIndexing({
    pool: {} as never,
    search,
    source: {} as never,
    listing: {} as never,
    prefix: 'intent-',
    routeKey: new Uint8Array(32),
    intervalMs: INTERVAL,
    concurrency: 2,
  });
  try {
    await bounded(maintenanceReached.promise, 'maintenance admitted');
    const pausing = runner.pause();
    let pauseSettled = false;
    void pausing.then(() => {
      pauseSettled = true;
    });
    runner.resume();
    runner.resume();
    await Promise.resolve();
    expect(pauseSettled).toBe(false);
    expect(scheduled.size).toBe(0);
    maintenanceRelease.resolve();
    await bounded(pausing, 'pause drain');
    await new Promise<void>((resolve) => originalSet(resolve, 0));
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ paused: false, stopped: false });
    expect(scheduled.size).toBe(1);

    const relay = created[0]!;
    relay.hold = true;
    relay.reached = Promise.withResolvers();
    relay.release = Promise.withResolvers();
    const draining = runner.pause();
    await bounded(relay.reached.promise, 'relay pause admitted');
    runner.resume();
    runner.resume();
    const closing = runner.stop();
    expect(runner.stop()).toBe(closing);
    runner.resume();
    expect(scheduled.size).toBe(0);
    await bounded(Promise.all([draining, closing]), 'terminal drain');
    expect(created).toHaveLength(1);
    expect(relay).toMatchObject({ paused: true, stopped: true });
    runner.resume();
    await runner.refresh();
    expect(created).toHaveLength(1);
    expect(relay.stopped).toBe(true);
    expect(scheduled.size).toBe(0);
  } finally {
    await runner.stop();
    globalThis.setTimeout = originalSet;
    globalThis.clearTimeout = originalClear;
  }
});

test('initial mixed enrollment waits for claim delivery only once and never renews a busy queue', async () => {
  let at = 0;
  let busy = true;
  const pending = mock(async () => busy);
  const first = initialClaimDrain(() => at);
  expect(await first(pending)).toBe(true);
  at = 999;
  expect(await first(pending)).toBe(true);
  expect(pending).toHaveBeenCalledTimes(1);
  busy = false;
  at = 1000;
  expect(await first(pending)).toBe(false);
  busy = true;
  at = 2000;
  expect(await first(pending)).toBe(false);
  expect(pending).toHaveBeenCalledTimes(2);
  const stalled = initialClaimDrain(() => at);
  expect(await stalled(pending)).toBe(true);
  at = 61_999;
  expect(await stalled(pending)).toBe(true);
  at = 62_000;
  expect(await stalled(pending)).toBe(false);
  expect(pending).toHaveBeenCalledTimes(4);
});

test('only first installation schedules the complete Book population before Home', async () => {
  const first = { ...generation, state: 'reconciling' };
  availableGenerations = [first];
  const prepareDefaultHome = mock(
    async (_target: accountDiscovery.DiscoveryTarget, _deadline: number, _population: string) => true,
  );
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation']);
  try {
    await active.refresh();
    await active.refresh();
    expect(prepareDefaultHome.mock.calls).toEqual([
      [first, expect.any(Number), 'book-filters'],
      [first, expect.any(Number), 'home'],
      [first, expect.any(Number), 'mixed-home'],
    ]);
  } finally {
    await active.stop();
  }
});

test('both Home scopes and Book filters reconcile the current generation once per maintenance interval', async () => {
  availableGenerations = [generation, { ...secondGeneration, state: 'replaying' }];
  const prepareDefaultHome = mock(
    async (_target: accountDiscovery.DiscoveryTarget, _deadline: number, _population: string) => true,
  );
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation']);
  try {
    await active.refresh();
    await active.refresh();
    expect(prepareDefaultHome.mock.calls).toEqual([
      [generation, expect.any(Number), 'home'],
      [generation, expect.any(Number), 'book-filters'],
      [generation, expect.any(Number), 'mixed-home'],
    ]);
    availableGenerations = [secondGeneration];
    await active.refresh();
    expect(prepareDefaultHome.mock.calls).toEqual([
      [generation, expect.any(Number), 'home'],
      [generation, expect.any(Number), 'book-filters'],
      [generation, expect.any(Number), 'mixed-home'],
      [secondGeneration, expect.any(Number), 'home'],
      [secondGeneration, expect.any(Number), 'book-filters'],
      [secondGeneration, expect.any(Number), 'mixed-home'],
    ]);
  } finally {
    await active.stop();
  }
});

test('the Discovery runner installs a separate Book visibility budget and its relay observers', async () => {
  created.length = 0;
  availableGenerations = [generation];
  const relayObservers = { observeSchedule: mock(), observeProjection: mock() };
  const active = startDiscoveryIndexing({
    pool: { options: { max: 5 } } as never,
    search,
    source: {} as never,
    listing: {} as never,
    prefix: 'intent-',
    routeKey: new Uint8Array(32),
    intervalMs: INTERVAL,
    relayObservers,
  });
  try {
    await active.refresh();
    expect(created).toHaveLength(1);
    expect(created[0]!.options).toMatchObject({
      concurrency: 4,
      maxTransportHomes: 4,
      maxParkedVisibilityHomes: 4,
    });
    expect(created[0]!.options.observeSchedule).toBe(relayObservers.observeSchedule);
    expect(created[0]!.options.observeProjection).toBe(relayObservers.observeProjection);
  } finally {
    await active.stop();
  }
});

test('Discovery retains retiring Book maintenance and adds numeric assets only after activation', async () => {
  created.length = 0;
  const assets = { ...secondGeneration, kinds: ['rezics:CreativeAsset', 'rezics:AssetVersion'] };
  availableGenerations = [generation, { ...assets, state: 'ready' }];
  const prepareDefaultHome = mock(
    async (_target: accountDiscovery.DiscoveryTarget, _deadline: number, _population: string) => true,
  );
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation']);
  try {
    await active.refresh();
    const original = created[0]!;
    expect(original.consumers).toEqual(['search_intent_discovery_g1', 'search_intent_discovery_g2']);
    expect(prepareDefaultHome.mock.calls.some((call) => call[2] === 'asset-numbers')).toBe(false);
    prepareDefaultHome.mockClear();

    const book = { ...generation, state: 'retiring', bookRetained: true };
    availableGenerations = [book, assets];
    await active.refresh();
    await active.refresh();
    expect(created).toEqual([original]);
    expect(original.stopped).toBe(false);
    expect(prepareDefaultHome.mock.calls).toEqual([
      [assets, expect.any(Number), 'home'],
      [assets, expect.any(Number), 'book-filters'],
      [assets, expect.any(Number), 'mixed-home'],
      [assets, expect.any(Number), 'asset-numbers'],
      [book, expect.any(Number), 'book-filters'],
    ]);
  } finally {
    await active.stop();
  }
});

test('an interrupted Home attempt leaves Book filters due on the same physical generation', async () => {
  availableGenerations = [generation];
  const attempts: string[] = [];
  const prepareDefaultHome = mock(
    async (_target: accountDiscovery.DiscoveryTarget, _deadline: number, population = 'home') => {
      attempts.push(population);
      if (attempts.length === 1) throw new Error('interrupted preparation');
      return true;
    },
  );
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation']);
  try {
    await expect(active.refresh()).rejects.toThrow('interrupted preparation');
    await active.refresh();
    await active.refresh();
    expect(attempts).toEqual(['home', 'book-filters', 'mixed-home']);
  } finally {
    await active.stop();
  }
});

test('untried Book filters run first after a Home preparation used the turn deadline', async () => {
  availableGenerations = [generation];
  const attempts: string[] = [];
  const realNow = Date.now;
  let offset = 0;
  const clock = spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
  const prepareDefaultHome = async (
    _target: accountDiscovery.DiscoveryTarget,
    deadline: number,
    population: string,
  ) => {
    attempts.push(population);
    if (attempts.length === 1) offset = deadline - realNow() + 1;
    return true;
  };
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation']);
  try {
    await expect(active.refresh()).rejects.toThrow();
    expect(attempts).toEqual(['home']);
    // The next turn arrives after Home is due again. The previously untried family still goes first.
    offset += 30_001;
    await active.refresh();
    expect(attempts).toEqual(['home', 'book-filters', 'mixed-home', 'home']);
  } finally {
    clock.mockRestore();
    await active.stop();
  }
});

test('repeated Review failures leave Home and Book preparation eligible on the same physical copy', async () => {
  availableGenerations = [generation];
  const review = mock(async () => {
    throw new Error('Review receiver unavailable');
  });
  const prepareDefaultHome = mock(
    async (_target: accountDiscovery.DiscoveryTarget, _deadline: number, _population: string) => true,
  );
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation'], review);
  try {
    await expect(active.refresh()).rejects.toThrow('Review receiver unavailable');
    await expect(active.refresh()).rejects.toThrow('Review receiver unavailable');
    expect(review).toHaveBeenCalledTimes(2);
    expect(prepareDefaultHome.mock.calls).toEqual([
      [generation, expect.any(Number), 'home'],
      [generation, expect.any(Number), 'book-filters'],
      [generation, expect.any(Number), 'mixed-home'],
    ]);
  } finally {
    await active.stop();
  }
});

test('Review may consume a whole turn without again preceding untried Book preparation', async () => {
  availableGenerations = [generation];
  const realNow = Date.now;
  let offset = 0;
  const clock = spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
  const review = mock(async () => {
    offset += 30_001;
  });
  const prepareDefaultHome = mock(
    async (_target: accountDiscovery.DiscoveryTarget, _deadline: number, _population: string) => true,
  );
  const active = runner(5, undefined, { prepareDefaultHome } as unknown as RunnerOptions['publicPreparation'], review);
  try {
    await expect(active.refresh()).rejects.toThrow('Search maintenance deadline expired');
    expect(prepareDefaultHome).not.toHaveBeenCalled();
    await expect(active.refresh()).rejects.toThrow('Search maintenance deadline expired');
    expect(prepareDefaultHome.mock.calls).toEqual([
      [generation, expect.any(Number), 'home'],
      [generation, expect.any(Number), 'book-filters'],
      [generation, expect.any(Number), 'mixed-home'],
    ]);
    expect(review).toHaveBeenCalledTimes(2);
  } finally {
    clock.mockRestore();
    await active.stop();
  }
});

test('discovery relay ownership follows the supplied Pool across failure and generation retirement', async () => {
  created.length = 0;
  availableGenerations = [generation];
  const smallPool = runner(2);
  try {
    await smallPool.refresh();
    const installed = created[0]!;
    expect(installed).toMatchObject({ concurrency: 1, consumers: ['search_intent_discovery_g1'] });

    availableGenerations = [generation, secondGeneration];
    failProjectionGeneration = 2;
    await expect(smallPool.refresh()).rejects.toThrow('Controlled projection failure');
    expect(created).toHaveLength(1);
    expect(installed.stopped).toBe(false);

    failProjectionGeneration = undefined;
    await smallPool.refresh();
    expect(installed.stopped).toBe(true);
    expect(created[1]).toMatchObject({
      concurrency: 1,
      consumers: ['search_intent_discovery_g1', 'search_intent_discovery_g2'],
    });
    availableGenerations = [secondGeneration];
    await smallPool.refresh();
    expect(created[1]?.stopped).toBe(true);
    expect(created[2]).toMatchObject({ concurrency: 1, consumers: ['search_intent_discovery_g2'] });
  } finally {
    await smallPool.stop();
  }

  created.length = 0;
  availableGenerations = [generation];
  const configuredPool = runner(5, 2);
  try {
    await configuredPool.refresh();
    expect(created[0]).toMatchObject({
      concurrency: 2,
      options: { maxTransportHomes: 2, maxParkedVisibilityHomes: 2 },
    });
  } finally {
    await configuredPool.stop();
  }
});
