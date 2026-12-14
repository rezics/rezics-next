import { expect, mock, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import type { Pool } from 'pg';
import type { RelayProjectionObservation, RelayScheduleObservation } from '../../src/events/relays.ts';
import type { SubjectDocument } from '../../src/search/document.ts';

const childFlag = 'REZICS_SUBJECT_SCHEDULE_OBSERVATION_CHILD';

// These scheduling exercises own no database and register no projection page.
// Keep the native composition out of the isolated process's five-second budget.
if (process.env[childFlag] === '1') {
  const unexpectedHomeRead = () => {
    throw new Error('A scheduling probe cannot open a native home');
  };
  mock.module('../../src/partition/partition.ts', () => ({
    readPartition: unexpectedHomeRead,
    readPartitions: unexpectedHomeRead,
  }));
  mock.module('../../src/events/change-page.ts', () => ({
    CHANGE_SCAN_LIMIT: 256,
    settleReadyChanges: () => {
      throw new Error('A Subject scheduling probe cannot acknowledge a native change page');
    },
  }));
}

async function until(observed: () => boolean, detail: string) {
  const deadline = performance.now() + 1_000;
  while (!observed()) {
    if (performance.now() >= deadline) throw new Error(detail);
    await Bun.sleep(2);
  }
}

async function reofferNewerHead(caughtUp: boolean) {
  const consumer = 'search_test_subjects_g1';
  const partition = 11;
  const first = { partition_no: partition, position: '9007199254740993' };
  const newer = { ...first, position: '9007199254740994' };
  const finishFirst = Promise.withResolvers<void>();
  const finishDiscovery = Promise.withResolvers<void>();
  let scans = 0;
  mock.module('../../src/events/relay-discovery.ts', () => ({
    createRelayDiscovery: () => async () => {
      const scan = ++scans;
      if (scan >= 3) await finishDiscovery.promise;
      return new Map([[consumer, scan === 1 ? [first] : scan === 2 ? [newer] : []]]);
    },
  }));
  mock.module('../../src/events/scheduled-checkpoints.ts', () => ({
    withScheduledRelay: <T>(_pool: Pool, run: () => Promise<T>) => run(),
  }));
  const { startRelays } = await import('../../src/events/relays.ts');
  const events: RelayScheduleObservation[] = [];
  let runs = 0;
  const scheduler = startRelays(
    { options: { max: 2 } } as Pool,
    [
      {
        consumer,
        async run(home) {
          expect(home).toBe(partition);
          const run = ++runs;
          if (run === 1) await finishFirst.promise;
          return {
            status: 'read',
            envelopes: 1,
            position: BigInt(run > 1 || caughtUp ? newer.position : first.position),
          };
        },
      },
    ],
    { concurrency: 1, intervalMs: 2, observeSchedule: (event) => events.push(event) },
  );
  try {
    await until(
      () => events.filter(({ kind }) => kind === 'scan').length === 2,
      'The active owner never saw the newer head',
    );
    expect(runs).toBe(1);
    finishFirst.resolve();
    if (caughtUp) {
      await until(() => scans === 3 && events.some(({ kind }) => kind === 'release'), 'The first turn did not finish');
      expect(runs).toBe(1);
    } else {
      await until(() => runs === 2, 'The known newer Book work waited for the next native scan');
      expect(events.filter(({ kind }) => kind === 'claim')).toMatchObject([
        { partition, through: first.position },
        { partition, through: newer.position },
      ]);
    }
  } finally {
    const done = scheduler.stop();
    finishFirst.resolve();
    finishDiscovery.resolve();
    await done;
  }
}

async function resumeCapturedHead(caughtUp: boolean) {
  const subject = 'search_test_subjects_g1';
  const discovery = 'search_test_discovery_g1';
  const partition = 11;
  const observedHead = 9007199254740993n;
  const firstBatch = Promise.withResolvers<void>();
  const secondScan = Promise.withResolvers<void>();
  const peerBatch = Promise.withResolvers<void>();
  let scans = 0;
  mock.module('../../src/events/relay-discovery.ts', () => ({
    createRelayDiscovery:
      () =>
      async ([consumer]: string[]) => {
        if (consumer === discovery) return new Map([[discovery, [{ partition_no: 22, position: '1' }]]]);
        if (++scans > 1) {
          await secondScan.promise;
          return new Map([[subject, []]]);
        }
        return new Map([[subject, [{ partition_no: partition, position: String(observedHead) }]]]);
      },
  }));
  mock.module('../../src/events/scheduled-checkpoints.ts', () => ({
    withScheduledRelay: <T>(_pool: Pool, run: () => Promise<T>) => run(),
  }));
  const { startRelays } = await import('../../src/events/relays.ts');
  const pool = { options: { max: 2 } } as Pool;
  const events: RelayScheduleObservation[] = [];
  const checkpoints: bigint[] = [];
  let subjectRuns = 0;
  const subjectScheduler = startRelays(
    pool,
    [
      {
        consumer: subject,
        async run(home) {
          expect(home).toBe(partition);
          const current = ++subjectRuns;
          if (current === 1) await firstBatch.promise;
          const position = current > 1 || caughtUp ? observedHead : observedHead - 1n;
          checkpoints.push(position);
          return { status: 'read', envelopes: current === 1 ? 64 : 1, position };
        },
      },
    ],
    { intervalMs: 2, observeSchedule: (event) => events.push(event) },
  );
  const discoveryScheduler = startRelays(
    pool,
    [
      {
        consumer: discovery,
        async run() {
          await peerBatch.promise;
          return { status: 'read', envelopes: 1, position: 1n };
        },
      },
    ],
    { intervalMs: 10_000, observeSchedule: (event) => events.push(event) },
  );
  const claims = () => events.filter(({ kind }) => kind === 'claim').map(({ consumer }) => consumer);
  try {
    await until(
      () => scans >= 2 && events.some(({ consumer, kind }) => consumer === discovery && kind === 'scan'),
      'Expected a waiting peer and a blocked follow-up scan',
    );
    expect(claims()).toEqual([subject]);
    firstBatch.resolve();
    await until(() => claims().length === 2, 'The waiting Discovery home did not receive the first released slot');
    expect(claims()).toEqual([subject, discovery]);
    expect(checkpoints).toEqual([caughtUp ? observedHead : observedHead - 1n]);
    peerBatch.resolve();
    if (caughtUp) {
      await until(
        () => events.some(({ consumer, kind }) => consumer === discovery && kind === 'release'),
        'The Discovery peer did not finish',
      );
      expect(claims()).toEqual([subject, discovery]);
    } else {
      await until(() => checkpoints.length === 2, 'The original tail waited for the blocked follow-up scan');
      expect(claims()).toEqual([subject, discovery, subject]);
      expect(checkpoints).toEqual([observedHead - 1n, observedHead]);
      expect(events.filter((event) => event.kind === 'claim' && event.consumer === subject)).toMatchObject([
        { partition, through: String(observedHead) },
        { partition, through: String(observedHead) },
      ]);
    }
  } finally {
    const drains = [subjectScheduler.stop(), discoveryScheduler.stop()];
    firstBatch.resolve();
    peerBatch.resolve();
    secondScan.resolve();
    await Promise.all(drains);
  }
}

async function observeSchedule() {
  const faulted = 11;
  const independent = 22;
  const queued = 33;
  const faultedHead = '9007199254740993';
  const consumer = 'search_test_subjects_g1';
  const first = { partition_no: faulted, position: faultedHead };
  const second = { partition_no: independent, position: '7' };
  const third = { partition_no: queued, position: '9' };
  let discovered = [first, second];
  mock.module('../../src/events/relay-discovery.ts', () => ({
    createRelayDiscovery: () => async () => new Map([[consumer, discovered]]),
  }));
  mock.module('../../src/events/scheduled-checkpoints.ts', () => ({
    withScheduledRelay: <T>(_pool: Pool, run: () => Promise<T>) => run(),
  }));

  const { startRelays } = await import('../../src/events/relays.ts');
  const outcomes = new Map([
    [faulted, Promise.withResolvers<void>()],
    [independent, Promise.withResolvers<void>()],
    [queued, Promise.withResolvers<void>()],
  ]);
  const heads = new Map([
    [faulted, faultedHead],
    [independent, second.position],
    [queued, third.position],
  ]);
  const events: RelayScheduleObservation[] = [];
  const projections: RelayProjectionObservation[] = [];
  const starts: number[] = [];
  const active = new Set<number>();
  let peak = 0;
  const pool = { options: { max: 3 } } as Pool;
  const scheduler = startRelays(
    pool,
    [
      {
        consumer,
        async run(partition, trace) {
          expect(active.has(partition)).toBe(false);
          active.add(partition);
          starts.push(partition);
          peak = Math.max(peak, active.size);
          trace?.({ phase: 'read' });
          try {
            await outcomes.get(partition)!.promise;
            if (partition === faulted) throw new Error('Injected Subject relay fault');
            trace?.({ phase: 'checkpoint_advanced' });
            return { status: 'read', envelopes: 1, position: BigInt(heads.get(partition)!) };
          } finally {
            active.delete(partition);
          }
        },
      },
    ],
    {
      intervalMs: 2,
      concurrency: 2,
      observeSchedule: (event) => events.push(event),
      observeProjection: (event) => projections.push(event),
    },
  );
  const released = (partition: number, outcome: 'read' | 'failed') =>
    events.some((event) => event.kind === 'release' && event.partition === partition && event.outcome === outcome);
  try {
    await until(() => starts.length === 2, 'The first two Subject homes were not admitted');
    expect(starts).toEqual([faulted, independent]);
    expect(events[0]).toMatchObject({
      kind: 'scan',
      homes: [
        { partition: faulted, through: faultedHead },
        { partition: independent, through: second.position },
      ],
    });
    expect(events[1]).toMatchObject({ kind: 'claim', partition: faulted, through: faultedHead });
    expect(events[2]).toMatchObject({ kind: 'claim', partition: independent, through: second.position });

    discovered = [first, second, third];
    await until(
      () => events.some((event) => event.kind === 'scan' && event.homes.some((home) => home.partition === queued)),
      'The scheduler did not observe the third Subject home',
    );
    expect(
      events.find((event) => event.kind === 'scan' && event.homes.some((home) => home.partition === queued)),
    ).toMatchObject({ kind: 'scan', homes: [{ partition: queued, through: third.position }] });
    expect(starts).toEqual([faulted, independent]);

    discovered = [first, third];
    outcomes.get(independent)!.resolve();
    await until(() => starts.includes(queued), 'The third Subject home did not receive the released slot');
    expect(released(independent, 'read')).toBe(true);
    const independentReleased = events.findIndex(
      (event) => event.kind === 'release' && event.partition === independent,
    );
    const queuedClaimed = events.findIndex((event) => event.kind === 'claim' && event.partition === queued);
    expect(queuedClaimed).toBeGreaterThan(independentReleased);
    expect([...active]).toEqual([faulted, queued]);

    discovered = [];
    outcomes.get(queued)!.resolve();
    await until(() => released(queued, 'read'), 'The third Subject home did not complete independently');
    expect([...active]).toEqual([faulted]);
    outcomes.get(faulted)!.resolve();
    await until(() => released(faulted, 'failed'), 'The faulted Subject home did not release its slot');
    expect(peak).toBe(2);
    expect(starts).toEqual([faulted, independent, queued]);
  } finally {
    const stopped = scheduler.stop();
    for (const outcome of outcomes.values()) outcome.resolve();
    await stopped;
  }
  expect(events.at(-1)).toMatchObject({ kind: 'reset' });
  const firstEvent = events[0]!;
  for (const [offset, event] of events.entries()) {
    expect(event).toMatchObject({ consumer, session: firstEvent.session, sequence: firstEvent.sequence + offset });
    expect(Number.isFinite(event.atMs)).toBe(true);
    if (offset) expect(event.atMs).toBeGreaterThanOrEqual(events[offset - 1]!.atMs);
  }
  expect(projections.map(({ partition, progress }) => [partition, progress.phase])).toEqual([
    [faulted, 'read'],
    [independent, 'read'],
    [independent, 'checkpoint_advanced'],
    [queued, 'read'],
    [queued, 'checkpoint_advanced'],
  ]);
  for (const [sequence, event] of projections.entries()) {
    const claim = events.find((edge) => edge.sequence === event.grantSequence);
    const release = events.find(
      (edge) => edge.kind === 'release' && edge.partition === event.partition && edge.sequence > event.grantSequence,
    );
    expect(event).toMatchObject({ consumer, session: firstEvent.session, sequence, batch: 0 });
    expect(claim).toMatchObject({ kind: 'claim', partition: event.partition });
    expect(release).toBeDefined();
    expect(event.atMs).toBeGreaterThanOrEqual(claim!.atMs);
    expect(event.atMs).toBeLessThanOrEqual(release!.atMs);
  }
}

async function yieldToQueuedHome(hasPeer: boolean) {
  const consumer = 'search_test_subjects_g1';
  const first = { partition_no: 11, position: '65' };
  const peer = { partition_no: 22, position: '1' };
  const finishTail = Promise.withResolvers<void>();
  const nextScan = Promise.withResolvers<void>();
  let scans = 0;
  mock.module('../../src/events/relay-discovery.ts', () => ({
    createRelayDiscovery: () => async () => {
      if (++scans === 1) return new Map([[consumer, hasPeer ? [first, peer] : [first]]]);
      await nextScan.promise;
      return new Map([[consumer, []]]);
    },
  }));
  mock.module('../../src/events/scheduled-checkpoints.ts', () => ({
    withScheduledRelay: <T>(_pool: Pool, run: () => Promise<T>) => run(),
  }));
  const { startRelays } = await import('../../src/events/relays.ts');
  const events: RelayScheduleObservation[] = [];
  const starts: [number, bigint][] = [];
  const checkpoints = new Map<number, bigint>();
  const scheduler = startRelays(
    { options: { max: 2 } } as Pool,
    [
      {
        consumer,
        async run(home) {
          const checkpoint = checkpoints.get(home) ?? 0n;
          starts.push([home, checkpoint]);
          if (checkpoint === 64n) await finishTail.promise;
          const position = home === peer.partition_no ? 1n : checkpoint === 0n ? 64n : 65n;
          checkpoints.set(home, position);
          return { status: 'read', envelopes: Number(position - checkpoint), position };
        },
      },
    ],
    { concurrency: 1, intervalMs: 2, observeSchedule: (event) => events.push(event) },
  );
  try {
    await until(() => starts.length >= 2, 'The scheduler did not admit the next batch');
    expect(starts[1]).toEqual(hasPeer ? [peer.partition_no, 0n] : [first.partition_no, 64n]);
    if (hasPeer) await until(() => starts.length === 3, 'The captured tail waited for a new scan');
    expect(starts.at(-1)).toEqual([first.partition_no, 64n]);
    expect(checkpoints.get(first.partition_no)).toBe(64n);
    if (hasPeer) expect(checkpoints.get(peer.partition_no)).toBe(1n);
    expect(events.flatMap((event) => (event.kind === 'claim' ? [event.partition] : []))).toEqual(
      hasPeer ? [first.partition_no, peer.partition_no, first.partition_no] : [first.partition_no],
    );
    finishTail.resolve();
    await until(() => checkpoints.get(first.partition_no) === 65n, 'The captured tail did not settle');
  } finally {
    const stopped = scheduler.stop();
    finishTail.resolve();
    nextScan.resolve();
    await stopped;
  }
}

async function observeParkedTransport(control: 'pause' | 'stop') {
  const first = { partition_no: 11, position: '7' };
  const second = { partition_no: 22, position: '8' };
  const third = { partition_no: 33, position: '9' };
  const peers = [
    { partition_no: 44, position: '10' },
    { partition_no: 55, position: '11' },
  ];
  const consumer = 'search_test_subjects_g1';
  const peerConsumer = 'search_test_subjects_g2';
  const backlogs = new Map([
    [consumer, [first, second, third]],
    [peerConsumer, [peers[0]!]],
  ]);
  mock.module('../../src/events/relay-discovery.ts', () => ({
    createRelayDiscovery: () => async (consumers: readonly string[]) =>
      new Map(consumers.map((id) => [id, backlogs.get(id) ?? []])),
  }));
  mock.module('../../src/events/scheduled-checkpoints.ts', () => ({
    withScheduledRelay: <T>(_pool: Pool, run: () => Promise<T>) => run(),
  }));

  const { startRelays } = await import('../../src/events/relays.ts');
  const { awaitRelayTransport } = await import('../../src/events/relay-transport.ts');
  const { createOpenSearch, SearchUnavailableError } = await import('../../src/search/opensearch.ts');
  const { submitSubjectRelay } = await import('../../src/search/subject-relay-recovery.ts');
  const pool = { options: { max: 2 } } as Pool;
  const admitted = Promise.withResolvers<void>();
  const pendingReplies = new Map(
    [first, second].map(({ partition_no }) => [partition_no, Promise.withResolvers<void>()]),
  );
  const peerReplies = new Map(peers.map(({ partition_no }) => [partition_no, Promise.withResolvers<void>()]));
  const events: RelayScheduleObservation[] = [];
  const projections: RelayProjectionObservation[] = [];
  const started: number[] = [];
  const sending: number[] = [];
  const replied = new Map<number, number>();
  const checkpointed: number[] = [];
  const failed: number[] = [];
  const peerStarted: number[] = [];
  const parked = (partition: number) =>
    events.some((event) => event.kind === 'release' && event.partition === partition && event.outcome === 'parked');
  const writeAlias = consumer + '-write';
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { pathname, search } = new URL(request.url);
      expect(request.method).toBe('POST');
      expect(pathname + search).toBe('/_bulk?require_alias=true&wait_for_active_shards=all&refresh=wait_for');
      const [metadata, source] = (await request.text()).split('\n');
      const { index } = JSON.parse(metadata!);
      const partition = Number(index._id);
      expect(index).toMatchObject({ _index: writeAlias, version_type: 'external' });
      expect(JSON.parse(source!)).toEqual({ id: index._id });
      expect(parked(partition)).toBe(true);
      sending.push(partition);
      await pendingReplies.get(partition)!.promise;
      if (control === 'stop' && partition === second.partition_no) {
        return Response.json(
          { error: { type: 'unavailable_shards_exception', reason: 'Injected transport failure' } },
          { status: 503 },
        );
      }
      return Response.json({
        errors: false,
        items: [
          {
            index: {
              _index: consumer,
              _id: index._id,
              _version: index.version,
              _seq_no: 0,
              _primary_term: 1,
              _shards: { total: 1, successful: 1, failed: 0 },
              result: 'created',
              status: 201,
            },
          },
        ],
      });
    },
  });
  const search = createOpenSearch(server.url.href);
  const scheduler = startRelays(
    pool,
    [
      {
        consumer,
        async run(partition, trace) {
          started.push(partition);
          trace?.({ phase: 'read' });
          if (partition === first.partition_no) await admitted.promise;
          if (pendingReplies.has(partition)) {
            const id = String(partition);
            try {
              await awaitRelayTransport(pool, async () => {
                try {
                  const result = await submitSubjectRelay(search, consumer, writeAlias, [
                    { op: 'index', id, version: 1n, document: { id } as SubjectDocument },
                  ]);
                  expect(result).toMatchObject({ kind: 'response', items: [expect.any(String)] });
                } finally {
                  replied.set(partition, performance.now());
                }
              });
            } catch (error) {
              expect(error).toBeInstanceOf(SearchUnavailableError);
              expect(error).toHaveProperty('message', 'OpenSearch is unavailable (HTTP 503)');
              expect(events.findLast((edge) => edge.kind === 'claim' && edge.partition === partition)).toMatchObject({
                resumed: true,
              });
              failed.push(partition);
              throw error;
            }
          }
          checkpointed.push(partition);
          trace?.({ phase: 'checkpoint_advanced' });
          const backlog = backlogs.get(consumer)!;
          const home = backlog.find((entry) => entry.partition_no === partition)!;
          backlogs.set(
            consumer,
            backlog.filter((entry) => entry.partition_no !== partition),
          );
          return { status: 'read', envelopes: 1, position: BigInt(home.position) };
        },
      },
    ],
    {
      intervalMs: 2,
      concurrency: 1,
      maxTransportHomes: 2,
      observeSchedule: (event) => events.push(event),
      observeProjection: (event) => projections.push(event),
    },
  );
  const peerEvents: RelayScheduleObservation[] = [];
  const peer = startRelays(
    pool,
    [
      {
        consumer: peerConsumer,
        async run(partition) {
          backlogs.set(peerConsumer, []);
          await awaitRelayTransport(pool, () => {
            const grant = peerEvents.findLast((event) => event.kind === 'claim' && event.partition === partition);
            expect(grant).toBeDefined();
            expect(grant).not.toMatchObject({ resumed: true });
            expect(
              peerEvents.some(
                (event) =>
                  event.kind === 'release' && event.partition === partition && event.sequence > grant!.sequence,
              ),
            ).toBe(false);
            peerStarted.push(partition);
            return peerReplies.get(partition)!.promise;
          });
          return { status: 'read', envelopes: 1, position: 11n };
        },
      },
    ],
    { intervalMs: 2, concurrency: 1, observeSchedule: (event) => peerEvents.push(event) },
  );
  try {
    await until(
      () => started.length === 1 && peerEvents.some((event) => event.kind === 'scan'),
      'The first home and competing shared grant did not become ready',
    );
    expect(peerStarted).toEqual([]);
    admitted.resolve();
    await until(
      () => sending.includes(first.partition_no) && peerStarted.includes(peers[0]!.partition_no),
      'The first transport did not release its shared grant',
    );
    expect(parked(first.partition_no)).toBe(true);
    expect(checkpointed).toEqual([]);

    peerReplies.get(peers[0]!.partition_no)!.resolve();
    await until(() => sending.length === 2, 'The second home did not park its transport');
    backlogs.set(peerConsumer, [peers[1]!]);
    await until(() => peerStarted.includes(peers[1]!.partition_no), 'The peer did not take the released grant');
    expect(started).toEqual([first.partition_no, second.partition_no]);
    expect(sending).toEqual(started);

    pendingReplies.get(first.partition_no)!.resolve();
    await until(() => replied.has(first.partition_no), 'The first transport reply did not arrive');
    expect(checkpointed).toEqual([]);
    let drained = false;
    const draining = scheduler[control]().then(() => {
      drained = true;
    });
    expect(drained).toBe(false);
    const releasedPeerAt = performance.now();
    peerReplies.get(peers[1]!.partition_no)!.resolve();
    await until(
      () => checkpointed.includes(first.partition_no),
      'An admitted completion could not reacquire during drain',
    );
    expect(drained).toBe(false);
    expect(started).toEqual([first.partition_no, second.partition_no]);
    pendingReplies.get(second.partition_no)!.resolve();
    await draining;
    expect(checkpointed).toEqual(
      control === 'pause' ? [first.partition_no, second.partition_no] : [first.partition_no],
    );
    expect(failed).toEqual(control === 'stop' ? [second.partition_no] : []);

    for (const home of [first, second]) {
      const claims = events.filter((event) => event.kind === 'claim' && event.partition === home.partition_no);
      expect(claims).toHaveLength(2);
      expect(claims[1]).toMatchObject({ resumed: true, parkedGrantSequence: claims[0]!.sequence });
      const resumed = claims[1]!;
      if (resumed.kind !== 'claim') throw new Error('Expected a resumed relay grant');
      const { atMs, transportSettledAtMs } = resumed;
      expect(transportSettledAtMs).toBeGreaterThanOrEqual(replied.get(home.partition_no)!);
      expect(transportSettledAtMs).toBeLessThanOrEqual(atMs);
      if (home === first) {
        expect(transportSettledAtMs).toBeLessThanOrEqual(releasedPeerAt);
        expect(atMs).toBeGreaterThanOrEqual(releasedPeerAt);
      }
      const read = projections.find(
        (event) => event.partition === home.partition_no && event.progress.phase === 'read',
      );
      const checkpoint = projections.find(
        (event) => event.partition === home.partition_no && event.progress.phase === 'checkpoint_advanced',
      );
      expect(read?.grantSequence).toBe(claims[0]!.sequence);
      if (failed.includes(home.partition_no)) expect(checkpoint).toBeUndefined();
      else expect(checkpoint?.grantSequence).toBe(claims[1]!.sequence);
    }

    scheduler.resume();
    if (control === 'pause') {
      await until(() => checkpointed.length === 3, 'Resuming did not admit the undrained home');
      expect(checkpointed[2]).toBe(third.partition_no);
    } else {
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(started).toEqual([first.partition_no, second.partition_no]);
    }
  } finally {
    const drains = [scheduler.stop(), peer.stop()];
    admitted.resolve();
    for (const reply of pendingReplies.values()) reply.resolve();
    for (const reply of peerReplies.values()) reply.resolve();
    await Promise.all(drains);
    await server.stop(true);
  }
}

function isolatedScheduleTest(name: string, exercise: () => Promise<void>) {
  test(
    name,
    async () => {
      if (process.env[childFlag] === '1') {
        await exercise();
        return;
      }
      // Bun module mocks are process-wide. Keep the real relay modules visible to the other test files.
      const env: NodeJS.ProcessEnv = { ...process.env, [childFlag]: '1' };
      delete env.DATABASE_URL;
      const child = spawnSync(
        process.execPath,
        ['--no-env-file', 'test', import.meta.path, '--test-name-pattern', name],
        {
          env,
          encoding: 'utf8',
          timeout: 5_000,
        },
      );
      if (child.status !== 0) {
        throw new Error(
          `Subject scheduler check failed: ${child.error ?? child.signal ?? child.status}\n${child.stdout}${child.stderr}`,
        );
      }
      expect(child.stderr).toContain('1 pass');
    },
    6_000,
  );
}

isolatedScheduleTest(
  'ordinary Subject schedule observations preserve independent progress and a two-slot bound',
  observeSchedule,
);
isolatedScheduleTest('ordinary Subject reoffers a newer observed head after the active grant', () =>
  reofferNewerHead(false),
);
isolatedScheduleTest('ordinary Subject does not reoffer a newer head already covered by the grant', () =>
  reofferNewerHead(true),
);
isolatedScheduleTest('ordinary Subject reoffers the captured tail after yielding its shared grant', () =>
  resumeCapturedHead(false),
);
isolatedScheduleTest('ordinary Subject does not reoffer a covered tail when yielding its shared grant', () =>
  resumeCapturedHead(true),
);
isolatedScheduleTest('queued Subject home settles before the oldest home starts its captured tail', () =>
  yieldToQueuedHome(true),
);
isolatedScheduleTest('ordinary Subject keeps one grant through a captured tail when no home is waiting', () =>
  yieldToQueuedHome(false),
);
for (const control of ['pause', 'stop'] as const) {
  isolatedScheduleTest(`ordinary Subject parked transport returns its grant and drains on ${control}`, () =>
    observeParkedTransport(control),
  );
}
